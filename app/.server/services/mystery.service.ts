import type { PriceTier } from '~/lib/mystery';
import type { MysteryPack, MysteryPackCard, MysteryRarity } from '~/models';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, asc, count, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';
import {
  autoRates,
  computeRates,
  findTier,
  FULL_BPS,
  isCardDrawable,
  normalizeTiers,
  packsToDeactivate,
  splitPrice,
  validateTiers,
} from '~/lib/mystery';
import {
  DELIVERY_REQUEST_STATUSES,
  deliveryRequestItems,
  deliveryRequests,
  MYSTERY_RARITIES,
  mysteryPackCards,
  mysteryPacks,
  mysteryPulls,
  notifications,
  settings,
  userMysteryCards,
  users,
} from '~/models';
import { batchGuard } from '../batch-guard';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { ensureUniqueSlug, makeSlug } from './_helpers';
import { recordAuditLog, recordAuditLogs } from './audit-log.service';
import { buildLedgerOps, getWalletBalance, mapWalletDbError } from './wallet.service';

type Db = DrizzleD1Database<any>;
type DeliveryStatus = (typeof DELIVERY_REQUEST_STATUSES)[number];

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;

// ═══════════════════════════════════════════════════════════════════════════════
// Odds
//
// `weight` is the ONLY input to the draw. The public rate is weight / Σ(weight) over
// the cards that are drawable right now — exactly the same set and numbers the draw uses.
// ═══════════════════════════════════════════════════════════════════════════════

export function isDrawable(c: Pick<MysteryPackCard, 'status' | 'deletedAt' | 'weight' | 'remainingQuantity'>) {
  return isCardDrawable(c);
}

/** Adds drawable / rateBps (10000 = 100%) / ratePct. Same function as the admin preview (~/lib/mystery). */
export function withRates<T extends MysteryPackCard>(cards: T[]) {
  return computeRates(cards).cards;
}

/** Tiers of a pack (stored, or derived for legacy packs). */
export function packTiers(p: Pick<MysteryPack, 'priceTiers' | 'price' | 'maxPerOpen'>): PriceTier[] {
  return normalizeTiers(p.priceTiers, p.price, p.maxPerOpen);
}

/** Uniform integer in [0, max) from a CSPRNG, using rejection sampling (no modulo bias). */
export function secureRandomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) throw new Error('secureRandomInt: invalid range');
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

/** Weighted pick; returns the chosen index. */
export function weightedPick(weights: number[]): number {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) throw new ValidationError('Túi mù đã hết thẻ có thể mở', 'VALIDATION_FAILED');
  let r = secureRandomInt(total);
  for (let i = 0; i < weights.length; i++) {
    if (r < weights[i]) return i;
    r -= weights[i];
  }
  return weights.length - 1;
}

function mapMysteryDbError(err: unknown): never {
  const msg = String((err as any)?.message ?? err ?? '') + String((err as any)?.cause?.message ?? '');
  if (msg.includes('PACK_OUT_OF_STOCK')) throw new ConflictError('Túi mù không còn đủ lượt mở.');
  if (msg.includes('CARD_OUT_OF_STOCK')) throw new ConflictError('Một thẻ vừa hết hàng do có người mở cùng lúc. Vui lòng thử lại.');
  if (msg.includes('PACK_NOT_OPENABLE')) throw new ValidationError('Túi mù hiện không mở được.', 'VALIDATION_FAILED');
  if (msg.includes('CARD_NOT_DELIVERABLE')) throw new ConflictError('Có thẻ không còn ở trạng thái sở hữu để giao.');
  mapWalletDbError(err);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Public
// ═══════════════════════════════════════════════════════════════════════════════

const activePackWhere = and(isNull(mysteryPacks.deletedAt), eq(mysteryPacks.status, 'ACTIVE'));

function isWithinWindow(p: Pick<MysteryPack, 'startsAt' | 'endsAt'>, now = new Date()) {
  if (p.startsAt && new Date(p.startsAt) > now) return false;
  if (p.endsAt && new Date(p.endsAt) < now) return false;
  return true;
}

async function loadCards(db: Db, packId: string) {
  return db
    .select()
    .from(mysteryPackCards)
    .where(and(eq(mysteryPackCards.packId, packId), isNull(mysteryPackCards.deletedAt)))
    .orderBy(asc(mysteryPackCards.sortOrder), asc(mysteryPackCards.createdAt));
}

/** Public shape: never exposes admin-only fields beyond what customers need. */
function toPublicPack(pack: MysteryPack, cards: MysteryPackCard[]) {
  const rated = withRates(cards.filter((c) => c.status === 'ACTIVE'));
  const priceTiers = packTiers(pack);
  return {
    id: pack.id,
    slug: pack.slug,
    name: pack.name,
    description: pack.description,
    label: pack.label,
    coverImageUrl: pack.coverImageUrl,
    price: pack.price,
    /** One "Mở N lượt" button per tier; the tier price is what gets charged. */
    priceTiers,
    totalStock: pack.totalStock,
    remainingStock: pack.remainingStock,
    openedCount: pack.openedCount,
    maxPerOpen: priceTiers[priceTiers.length - 1].pulls,
    status: pack.status,
    startsAt: pack.startsAt,
    endsAt: pack.endsAt,
    openable: pack.status === 'ACTIVE' && pack.remainingStock > 0 && isWithinWindow(pack) && rated.some((c) => c.drawable),
    cards: rated.map((c) => ({
      id: c.id,
      name: c.name,
      rarity: c.rarity,
      imageUrl: c.imageUrl,
      description: c.description,
      estimatedValue: c.estimatedValue,
      remainingQuantity: c.remainingQuantity,
      quantity: c.quantity,
      drawable: c.drawable,
      rateBps: c.rateBps,
      ratePct: c.ratePct,
    })),
  };
}

export type PublicMysteryPack = ReturnType<typeof toPublicPack>;

/** Homepage pack: the featured active pack, else the first active one by sort order. */
export async function getHomepagePack(db: Db) {
  const [pack] = await db
    .select()
    .from(mysteryPacks)
    .where(activePackWhere)
    .orderBy(desc(mysteryPacks.isFeatured), asc(mysteryPacks.sortOrder), desc(mysteryPacks.createdAt))
    .limit(1);
  if (!pack) return null;
  return toPublicPack(pack, await loadCards(db, pack.id));
}

export async function listPublicPacks(db: Db) {
  const packs = await db
    .select()
    .from(mysteryPacks)
    .where(activePackWhere)
    .orderBy(desc(mysteryPacks.isFeatured), asc(mysteryPacks.sortOrder), desc(mysteryPacks.createdAt));
  if (packs.length === 0) return [];
  const cards = await db
    .select()
    .from(mysteryPackCards)
    .where(
      and(
        inArray(
          mysteryPackCards.packId,
          packs.map((p) => p.id),
        ),
        isNull(mysteryPackCards.deletedAt),
      ),
    )
    .orderBy(asc(mysteryPackCards.sortOrder), asc(mysteryPackCards.createdAt));
  return packs.map((p) =>
    toPublicPack(
      p,
      cards.filter((c) => c.packId === p.id),
    ),
  );
}

export async function getPublicPack(db: Db, idOrSlug: string) {
  const [pack] = await db
    .select()
    .from(mysteryPacks)
    .where(and(activePackWhere, or(eq(mysteryPacks.id, idOrSlug), eq(mysteryPacks.slug, idOrSlug))))
    .limit(1);
  if (!pack) throw new NotFoundError('Không tìm thấy túi mù');
  return toPublicPack(pack, await loadCards(db, pack.id));
}

// ═══════════════════════════════════════════════════════════════════════════════
// Open packs
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Open one price tier ("gói N lượt") atomically in ONE db.batch:
 *   ONE wallet debit of the tier price + ledger row → pack stock/opened → per-card quantity → pulls → collection.
 * `quantity` must equal the pull count of one of the pack's tiers.
 * DB triggers abort everything on: insufficient balance, pack out of stock, card out of stock,
 * pack not ACTIVE. Draws use crypto.getRandomValues with the same weights shown publicly.
 */
export async function openPack(db: Db, userId: string, packId: string, quantity: number, ip?: string | null) {
  const n = Math.floor(Number(quantity));
  const [pack] = await db
    .select()
    .from(mysteryPacks)
    .where(and(eq(mysteryPacks.id, packId), isNull(mysteryPacks.deletedAt)))
    .limit(1);
  if (!pack) throw new NotFoundError('Không tìm thấy túi mù');
  if (pack.status !== 'ACTIVE' || !isWithinWindow(pack)) throw new ValidationError('Túi mù hiện chưa mở bán', 'VALIDATION_FAILED');
  const tiers = packTiers(pack);
  const tier = Number.isInteger(n) ? findTier(tiers, n) : undefined;
  if (!tier) {
    throw new ValidationError(
      `Không có gói ${n} lượt. Các gói đang bán: ${tiers.map((t) => `${t.pulls} lượt`).join(', ')}`,
      'VALIDATION_FAILED',
    );
  }
  if (pack.remainingStock < n) throw new ConflictError(`Túi mù chỉ còn ${pack.remainingStock} lượt`);

  const cards = (await loadCards(db, pack.id)).map((c) => ({ ...c }));
  const total = tier.price;
  const perPull = splitPrice(total, n);
  const balance = await getWalletBalance(db, userId);
  if (balance < total) throw new ValidationError(`Số dư ví không đủ (cần ${vnd(total)})`, 'VALIDATION_FAILED');

  // Draw sequentially; limited-quantity cards become undrawable as they run out within this batch.
  const results: { card: (typeof cards)[number]; rateBps: number }[] = [];
  for (let i = 0; i < n; i++) {
    const pool = cards.filter(isDrawable);
    if (pool.length === 0) {
      if (i === 0) throw new ValidationError('Túi mù đã hết thẻ có thể mở', 'VALIDATION_FAILED');
      throw new ConflictError(`Túi mù chỉ còn đủ thẻ cho ${i} lượt`);
    }
    const poolTotal = pool.reduce((s, c) => s + c.weight, 0);
    const picked = pool[weightedPick(pool.map((c) => c.weight))];
    results.push({ card: { ...picked }, rateBps: Math.round((picked.weight / poolTotal) * 10000) });
    if (picked.remainingQuantity != null) picked.remainingQuantity -= 1;
  }

  const now = new Date();
  const batchId = createId();
  const txId = createId();
  const qtyUsed = new Map<string, number>();
  for (const r of results) {
    if (r.card.quantity != null || r.card.remainingQuantity != null) {
      qtyUsed.set(r.card.id, (qtyUsed.get(r.card.id) ?? 0) + 1);
    }
  }

  const pullRows = results.map((r, i) => ({
    id: createId(),
    batchId,
    userId,
    packId: pack.id,
    packCardId: r.card.id,
    // Tier price spread over its pulls; Σ pricePaid of the batch == the amount debited.
    pricePaid: perPull[i],
    cardName: r.card.name,
    cardRarity: r.card.rarity,
    cardImageUrl: r.card.imageUrl,
    rateBps: r.rateBps,
    walletTransactionId: txId,
    createdAt: now,
  }));
  const ownedRows = pullRows.map((p) => ({
    id: createId(),
    userId,
    pullId: p.id,
    packId: pack.id,
    packCardId: p.packCardId,
    cardName: p.cardName,
    cardRarity: p.cardRarity,
    cardImageUrl: p.cardImageUrl,
    status: 'OWNED' as const,
    createdAt: now,
  }));

  const ops: any[] = [
    ...buildLedgerOps(db, {
      userId,
      type: 'PACK_OPEN',
      amount: total,
      credit: false,
      refType: 'mystery_pull_batch',
      refId: batchId,
      description: n === 1 ? `Mở 1 lượt "${pack.name}"` : `Mở gói ${n} lượt "${pack.name}"`,
      actorId: userId,
      txId,
      now,
    }),
    db
      .update(mysteryPacks)
      .set({
        remainingStock: sql`${mysteryPacks.remainingStock} - ${n}`,
        openedCount: sql`${mysteryPacks.openedCount} + ${n}`,
        updatedAt: now,
      })
      .where(eq(mysteryPacks.id, pack.id)),
    ...[...qtyUsed.entries()].map(([cardId, used]) =>
      db
        .update(mysteryPackCards)
        .set({ remainingQuantity: sql`${mysteryPackCards.remainingQuantity} - ${used}`, updatedAt: now })
        .where(eq(mysteryPackCards.id, cardId)),
    ),
    // One row per statement: D1 caps bound parameters per query at 100.
    ...pullRows.map((row) => db.insert(mysteryPulls).values(row)),
    ...ownedRows.map((row) => db.insert(userMysteryCards).values(row)),
  ];

  try {
    await db.batch(ops as any);
  } catch (err) {
    mapMysteryDbError(err);
  }

  return {
    batchId,
    quantity: n,
    totalPaid: total,
    balance: await getWalletBalance(db, userId),
    results: pullRows.map((p, i) => ({
      pullId: p.id,
      userCardId: ownedRows[i].id,
      cardId: p.packCardId,
      name: p.cardName,
      rarity: p.cardRarity,
      imageUrl: p.cardImageUrl,
      rateBps: p.rateBps,
    })),
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Customer: collection, history, deliveries
// ═══════════════════════════════════════════════════════════════════════════════

const clampLimit = (v: number | undefined, d: number) => Math.min(Math.max(v ?? d, 1), 100);

export async function listMyCollection(db: Db, userId: string, opts: { status?: string; limit?: number; offset?: number } = {}) {
  const conds: any[] = [eq(userMysteryCards.userId, userId)];
  if (opts.status && opts.status !== 'all') conds.push(eq(userMysteryCards.status, opts.status as any));
  const where = and(...conds);
  const [items, [{ total }], statusCounts] = await Promise.all([
    db
      .select({
        id: userMysteryCards.id,
        cardName: userMysteryCards.cardName,
        cardRarity: userMysteryCards.cardRarity,
        cardImageUrl: userMysteryCards.cardImageUrl,
        status: userMysteryCards.status,
        deliveryRequestId: userMysteryCards.deliveryRequestId,
        createdAt: userMysteryCards.createdAt,
        packName: mysteryPacks.name,
      })
      .from(userMysteryCards)
      .leftJoin(mysteryPacks, eq(mysteryPacks.id, userMysteryCards.packId))
      .where(where)
      .orderBy(desc(userMysteryCards.createdAt))
      .limit(clampLimit(opts.limit, 100))
      .offset(Math.max(opts.offset ?? 0, 0)),
    db.select({ total: count() }).from(userMysteryCards).where(where),
    db
      .select({ status: userMysteryCards.status, n: count() })
      .from(userMysteryCards)
      .where(eq(userMysteryCards.userId, userId))
      .groupBy(userMysteryCards.status),
  ]);
  return { items, total, counts: Object.fromEntries(statusCounts.map((r: any) => [r.status, r.n])) as Record<string, number> };
}

export async function listMyPulls(db: Db, userId: string, opts: { limit?: number; offset?: number } = {}) {
  const where = eq(mysteryPulls.userId, userId);
  const [items, [{ total }]] = await Promise.all([
    db
      .select({
        id: mysteryPulls.id,
        batchId: mysteryPulls.batchId,
        cardName: mysteryPulls.cardName,
        cardRarity: mysteryPulls.cardRarity,
        cardImageUrl: mysteryPulls.cardImageUrl,
        pricePaid: mysteryPulls.pricePaid,
        rateBps: mysteryPulls.rateBps,
        createdAt: mysteryPulls.createdAt,
        packName: mysteryPacks.name,
      })
      .from(mysteryPulls)
      .leftJoin(mysteryPacks, eq(mysteryPacks.id, mysteryPulls.packId))
      .where(where)
      .orderBy(desc(mysteryPulls.createdAt), desc(mysteryPulls.id))
      .limit(clampLimit(opts.limit, 50))
      .offset(Math.max(opts.offset ?? 0, 0)),
    db.select({ total: count() }).from(mysteryPulls).where(where),
  ]);
  return { items, total };
}

export interface DeliveryConfig {
  fee: number;
  minCards: number;
}

export async function getDeliveryConfig(db: Db): Promise<DeliveryConfig> {
  const rows = await db
    .select()
    .from(settings)
    .where(inArray(settings.key, ['mystery.delivery_fee', 'mystery.delivery_min_cards']));
  const map = new Map(rows.map((r: any) => [r.key, r.value ?? '']));
  const fee = Number(map.get('mystery.delivery_fee'));
  const min = Number(map.get('mystery.delivery_min_cards'));
  return {
    fee: Number.isFinite(fee) && fee >= 0 ? Math.floor(fee) : 30_000,
    minCards: Number.isFinite(min) && min >= 1 ? Math.floor(min) : 1,
  };
}

function genRequestNo(now: Date) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '');
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const tail = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `VCA-GT-${d}-${tail}`;
}

export interface CreateDeliveryInput {
  cardIds: string[];
  recipientName: string;
  recipientPhone: string;
  address: string;
  province?: string | null;
  district?: string | null;
  ward?: string | null;
  customerNote?: string | null;
}

/** Atomic: request + items (trigger checks ownership/OWNED) + cards → IN_DELIVERY + shipping fee debit. */
export async function createDeliveryRequest(db: Db, userId: string, input: CreateDeliveryInput) {
  const cardIds = [...new Set(input.cardIds)];
  const config = await getDeliveryConfig(db);
  if (cardIds.length < config.minCards) throw new ValidationError(`Cần chọn tối thiểu ${config.minCards} thẻ`, 'VALIDATION_FAILED');
  if (cardIds.length > 50) throw new ValidationError('Tối đa 50 thẻ mỗi yêu cầu', 'VALIDATION_FAILED');
  const name = input.recipientName?.trim();
  const phone = input.recipientPhone?.trim();
  const address = input.address?.trim();
  if (!name || !phone || !address) throw new ValidationError('Vui lòng nhập đủ người nhận, SĐT và địa chỉ', 'VALIDATION_FAILED');
  if (!/^[0-9+\s.-]{8,15}$/.test(phone)) throw new ValidationError('Số điện thoại không hợp lệ', 'VALIDATION_FAILED');

  const owned = await db
    .select()
    .from(userMysteryCards)
    .where(and(eq(userMysteryCards.userId, userId), inArray(userMysteryCards.id, cardIds)));
  if (owned.length !== cardIds.length) throw new NotFoundError('Có thẻ không thuộc bộ sưu tập của bạn');
  const notOwned = owned.filter((c) => c.status !== 'OWNED');
  if (notOwned.length) throw new ConflictError(`Thẻ "${notOwned[0].cardName}" đã nằm trong một yêu cầu giao khác`);

  const now = new Date();
  const requestId = createId();
  const requestNo = genRequestNo(now);
  const ops: any[] = [
    db.insert(deliveryRequests).values({
      id: requestId,
      requestNo,
      userId,
      recipientName: name,
      recipientPhone: phone,
      address,
      province: input.province?.trim() || null,
      district: input.district?.trim() || null,
      ward: input.ward?.trim() || null,
      customerNote: input.customerNote?.trim() || null,
      shippingFee: config.fee,
      status: 'PENDING',
      createdAt: now,
    }),
    ...owned.map((c) =>
      db.insert(deliveryRequestItems).values({
        id: createId(),
        requestId,
        userCardId: c.id,
        cardName: c.cardName,
        cardRarity: c.cardRarity,
        cardImageUrl: c.cardImageUrl,
        createdAt: now,
      }),
    ),
    db
      .update(userMysteryCards)
      .set({ status: 'IN_DELIVERY', deliveryRequestId: requestId, updatedAt: now })
      .where(and(eq(userMysteryCards.userId, userId), inArray(userMysteryCards.id, cardIds), eq(userMysteryCards.status, 'OWNED'))),
  ];
  if (config.fee > 0) {
    ops.push(
      ...buildLedgerOps(db, {
        userId,
        type: 'DELIVERY_FEE',
        amount: config.fee,
        credit: false,
        refType: 'delivery_request',
        refId: requestId,
        description: `Phí giao ${owned.length} thẻ — ${requestNo}`,
        actorId: userId,
        now,
      }),
    );
  }

  try {
    await db.batch(ops as any);
  } catch (err) {
    mapMysteryDbError(err);
  }
  return { id: requestId, requestNo, shippingFee: config.fee, cardCount: owned.length };
}

export async function listMyDeliveries(db: Db, userId: string) {
  const reqs = await db
    .select()
    .from(deliveryRequests)
    .where(eq(deliveryRequests.userId, userId))
    .orderBy(desc(deliveryRequests.createdAt))
    .limit(50);
  if (reqs.length === 0) return [];
  const items = await db
    .select()
    .from(deliveryRequestItems)
    .where(
      inArray(
        deliveryRequestItems.requestId,
        reqs.map((r) => r.id),
      ),
    );
  return reqs.map((r) => ({ ...r, items: items.filter((i) => i.requestId === r.id) }));
}

/** Cancels a request: cards back to OWNED + refund the shipping fee (atomic). */
async function cancelDeliveryInternal(
  db: Db,
  req: typeof deliveryRequests.$inferSelect,
  opts: { actorId: string; reason: string; byAdmin: boolean },
) {
  const now = new Date();
  const ops: any[] = [
    batchGuard(db, 'DELIVERY_CHANGED', sql`SELECT 1 FROM delivery_requests WHERE id = ${req.id} AND status = ${req.status}`),
    db
      .update(deliveryRequests)
      .set({
        status: 'CANCELLED',
        cancelledReason: opts.reason,
        cancelledAt: now,
        handledBy: opts.byAdmin ? opts.actorId : req.handledBy,
        updatedAt: now,
      })
      .where(eq(deliveryRequests.id, req.id)),
    db
      .update(userMysteryCards)
      .set({ status: 'OWNED', deliveryRequestId: null, updatedAt: now })
      .where(and(eq(userMysteryCards.deliveryRequestId, req.id), eq(userMysteryCards.status, 'IN_DELIVERY'))),
  ];
  if (req.shippingFee > 0) {
    ops.push(
      ...buildLedgerOps(db, {
        userId: req.userId,
        type: 'REFUND',
        amount: req.shippingFee,
        credit: true,
        refType: 'delivery_request',
        refId: req.id,
        description: `Hoàn phí giao thẻ — ${req.requestNo} (đã hủy)`,
        actorId: opts.actorId,
        now,
      }),
    );
  }
  if (opts.byAdmin) {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: req.userId,
        type: 'delivery',
        refType: 'delivery_request',
        refId: req.id,
        title: `Yêu cầu giao thẻ ${req.requestNo} đã bị hủy`,
        body: `Lý do: ${opts.reason}. Thẻ đã trở lại bộ sưu tập${req.shippingFee > 0 ? `, phí ${vnd(req.shippingFee)} đã hoàn vào ví` : ''}.`,
        createdAt: now,
      }),
    );
  }
  try {
    await db.batch(ops as any);
  } catch (err) {
    mapMysteryDbError(err);
  }
}

export async function cancelMyDelivery(db: Db, userId: string, id: string) {
  const [req] = await db
    .select()
    .from(deliveryRequests)
    .where(and(eq(deliveryRequests.id, id), eq(deliveryRequests.userId, userId)))
    .limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy yêu cầu giao thẻ');
  if (req.status !== 'PENDING') throw new ValidationError('Chỉ hủy được yêu cầu đang chờ xử lý', 'VALIDATION_FAILED');
  await cancelDeliveryInternal(db, req, { actorId: userId, reason: 'Khách hàng tự hủy', byAdmin: false });
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Admin: packs & cards
// ═══════════════════════════════════════════════════════════════════════════════

export interface PackInput {
  name: string;
  description?: string | null;
  label?: string | null;
  coverImageUrl?: string | null;
  /** 1-pull price. Ignored when `priceTiers` is given (then = the 1-pull tier price). */
  price?: number;
  /** [{ pulls, price }], must include pulls = 1. Max per open = the largest tier. */
  priceTiers?: PriceTier[];
  totalStock: number;
  /** Legacy: derived from tiers when `priceTiers` is given. */
  maxPerOpen?: number;
  status?: MysteryPack['status'];
  isFeatured?: boolean;
  sortOrder?: number;
  startsAt?: string | null;
  endsAt?: string | null;
}

export const PACK_DESCRIPTION_MAX = 500;

export async function adminListPacks(db: Db, opts: { search?: string; status?: string } = {}) {
  const conds: any[] = [isNull(mysteryPacks.deletedAt)];
  if (opts.status && opts.status !== 'all') conds.push(eq(mysteryPacks.status, opts.status as any));
  if (opts.search?.trim()) conds.push(like(mysteryPacks.name, `%${opts.search.trim()}%`));

  const cardStats = db
    .select({
      packId: mysteryPackCards.packId,
      cardCount: sql<number>`count(*)`.as('cardCount'),
      drawableCount:
        sql<number>`sum(case when ${mysteryPackCards.status} = 'ACTIVE' and ${mysteryPackCards.weight} > 0 and (${mysteryPackCards.remainingQuantity} is null or ${mysteryPackCards.remainingQuantity} > 0) then 1 else 0 end)`.as(
          'drawableCount',
        ),
    })
    .from(mysteryPackCards)
    .where(isNull(mysteryPackCards.deletedAt))
    .groupBy(mysteryPackCards.packId)
    .as('cs');

  const revenue = db
    .select({
      packId: mysteryPulls.packId,
      revenue: sql<number>`sum(${mysteryPulls.pricePaid})`.as('revenue'),
    })
    .from(mysteryPulls)
    .groupBy(mysteryPulls.packId)
    .as('rv');

  const rows = await db
    .select({
      pack: mysteryPacks,
      cardCount: sql<number>`coalesce(${cardStats.cardCount}, 0)`,
      drawableCount: sql<number>`coalesce(${cardStats.drawableCount}, 0)`,
      revenue: sql<number>`coalesce(${revenue.revenue}, 0)`,
    })
    .from(mysteryPacks)
    .leftJoin(cardStats, eq(cardStats.packId, mysteryPacks.id))
    .leftJoin(revenue, eq(revenue.packId, mysteryPacks.id))
    .where(and(...conds))
    .orderBy(desc(mysteryPacks.isFeatured), asc(mysteryPacks.sortOrder), desc(mysteryPacks.createdAt));
  return rows.map((r) => ({ ...r, tiers: packTiers(r.pack) }));
}

export async function adminGetPack(db: Db, id: string) {
  const [pack] = await db
    .select()
    .from(mysteryPacks)
    .where(and(eq(mysteryPacks.id, id), isNull(mysteryPacks.deletedAt)))
    .limit(1);
  if (!pack) throw new NotFoundError('Không tìm thấy túi mù');
  const [cards, pulledByCard, [money], ownedByStatus, [activeOther]] = await Promise.all([
    loadCards(db, id),
    db
      .select({ cardId: mysteryPulls.packCardId, n: count() })
      .from(mysteryPulls)
      .where(eq(mysteryPulls.packId, id))
      .groupBy(mysteryPulls.packCardId),
    db
      .select({
        revenue: sql<number>`coalesce(sum(${mysteryPulls.pricePaid}), 0)`,
        buyers: sql<number>`count(distinct ${mysteryPulls.userId})`,
      })
      .from(mysteryPulls)
      .where(eq(mysteryPulls.packId, id)),
    db
      .select({ status: userMysteryCards.status, n: count() })
      .from(userMysteryCards)
      .where(eq(userMysteryCards.packId, id))
      .groupBy(userMysteryCards.status),
    db
      .select({ id: mysteryPacks.id, name: mysteryPacks.name })
      .from(mysteryPacks)
      .where(and(eq(mysteryPacks.status, 'ACTIVE'), isNull(mysteryPacks.deletedAt), sql`${mysteryPacks.id} <> ${id}`))
      .limit(1),
  ]);
  const pulled = new Map(pulledByCard.map((r: any) => [r.cardId, r.n]));
  const owned = Object.fromEntries(ownedByStatus.map((r: any) => [r.status, Number(r.n)])) as Record<string, number>;
  return {
    pack,
    tiers: packTiers(pack),
    cards: withRates(cards).map((c) => ({ ...c, pulledCount: pulled.get(c.id) ?? 0 })),
    stats: {
      revenue: Number(money?.revenue ?? 0),
      buyers: Number(money?.buyers ?? 0),
      delivered: owned.DELIVERED ?? 0,
      inDelivery: owned.IN_DELIVERY ?? 0,
    },
    /** The pack currently on sale (other than this one), if any: activating this one pauses it. */
    activeOther: (activeOther as { id: string; name: string } | undefined) ?? null,
  };
}

/** Normalises tiers in the input (price + maxPerOpen follow the tiers) and validates everything. */
function preparePack<T extends Partial<PackInput>>(input: T): T {
  const out = { ...input };
  if (input.priceTiers !== undefined) {
    const v = validateTiers((input.priceTiers ?? []).map((t) => ({ pulls: Number(t.pulls), price: Number(t.price) })));
    if (!v.ok) {
      const row = v.rows.find((r) => r.pulls || r.price);
      throw new ValidationError(`Gói lượt mở: ${v.formError ?? row?.pulls ?? row?.price}`, 'VALIDATION_FAILED');
    }
    out.priceTiers = v.tiers;
    out.price = v.tiers[0].price;
    out.maxPerOpen = v.tiers[v.tiers.length - 1].pulls;
  }
  if (out.name !== undefined && out.name.trim().length < 2)
    throw new ValidationError('Tên túi mù tối thiểu 2 ký tự', 'VALIDATION_FAILED');
  if (out.description && out.description.trim().length > PACK_DESCRIPTION_MAX) {
    throw new ValidationError(`Mô tả tối đa ${PACK_DESCRIPTION_MAX} ký tự`, 'VALIDATION_FAILED');
  }
  if (out.label != null) out.label = out.label.trim().toUpperCase();
  if (out.price !== undefined && (!Number.isInteger(out.price) || out.price <= 0))
    throw new ValidationError('Giá 1 lượt phải > 0', 'VALIDATION_FAILED');
  if (out.totalStock !== undefined && (!Number.isInteger(out.totalStock) || out.totalStock < 0)) {
    throw new ValidationError('Tổng lượt không hợp lệ', 'VALIDATION_FAILED');
  }
  if (out.maxPerOpen !== undefined && (!Number.isInteger(out.maxPerOpen) || out.maxPerOpen < 1 || out.maxPerOpen > 50)) {
    throw new ValidationError('Số lượt tối đa mỗi lần mở từ 1–50', 'VALIDATION_FAILED');
  }
  if (out.startsAt && out.endsAt && new Date(out.endsAt) <= new Date(out.startsAt)) {
    throw new ValidationError('Ngày kết thúc phải sau ngày bắt đầu', 'VALIDATION_FAILED');
  }
  return out;
}

const toDate = (v: string | null | undefined) => (v ? new Date(v) : null);

async function assertActivatable(db: Db, packId: string) {
  const cards = await loadCards(db, packId);
  if (!cards.some(isDrawable)) {
    throw new ValidationError('Cần ít nhất 1 thẻ đang hoạt động có tỷ lệ lớn hơn 0% trước khi mở bán', 'VALIDATION_FAILED');
  }
}

export async function adminCreatePack(db: Db, rawInput: PackInput, actorId: string) {
  const input = preparePack(rawInput);
  if (input.price === undefined) throw new ValidationError('Nhập giá 1 lượt', 'VALIDATION_FAILED');
  if (input.status === 'ACTIVE')
    throw new ValidationError('Hãy tạo túi, thêm thẻ rồi mới chuyển sang ĐANG MỞ', 'VALIDATION_FAILED');
  const slug = await ensureUniqueSlug(
    async (s) =>
      (
        await db
          .select({ id: mysteryPacks.id })
          .from(mysteryPacks)
          .where(and(eq(mysteryPacks.slug, s), isNull(mysteryPacks.deletedAt)))
          .limit(1)
      )[0],
    makeSlug(input.name) || 'tui-mu',
  );
  const now = new Date();
  const [created] = await db
    .insert(mysteryPacks)
    .values({
      id: createId(),
      slug,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      label: input.label || null,
      coverImageUrl: input.coverImageUrl || null,
      price: input.price,
      priceTiers: input.priceTiers ?? [{ pulls: 1, price: input.price }],
      totalStock: input.totalStock,
      remainingStock: input.totalStock,
      maxPerOpen: input.maxPerOpen ?? 1,
      status: input.status ?? 'DRAFT',
      isFeatured: input.isFeatured ?? false,
      sortOrder: input.sortOrder ?? 0,
      startsAt: toDate(input.startsAt),
      endsAt: toDate(input.endsAt),
      createdBy: actorId,
      createdAt: now,
    })
    .returning();
  if (created.isFeatured) await clearOtherFeatured(db, created.id);
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.pack_created',
    resource: 'mystery_packs',
    resourceId: created.id,
    summary: `Tạo túi mù "${created.name}"`,
    metadata: { priceTiers: created.priceTiers },
  });
  return created;
}

async function clearOtherFeatured(db: Db, keepId: string) {
  await db
    .update(mysteryPacks)
    .set({ isFeatured: false })
    .where(and(eq(mysteryPacks.isFeatured, true), sql`${mysteryPacks.id} <> ${keepId}`));
}

/**
 * Only ONE pack is on sale at a time. When `status` becomes ACTIVE, every other live ACTIVE pack
 * is set INACTIVE in the SAME db.batch as the update (all-or-nothing), and each pause is audited.
 */
export async function adminUpdatePack(db: Db, id: string, rawInput: Partial<PackInput>, actorId: string) {
  const input = preparePack(rawInput);
  const { pack } = await adminGetPack(db, id);
  const activating = input.status === 'ACTIVE' && pack.status !== 'ACTIVE';
  if (activating) await assertActivatable(db, id);

  const now = new Date();
  const patch: Record<string, unknown> = { updatedAt: now };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.label !== undefined) patch.label = input.label || null;
  if (input.coverImageUrl !== undefined) patch.coverImageUrl = input.coverImageUrl || null;
  if (input.priceTiers !== undefined) {
    patch.priceTiers = input.priceTiers;
    patch.price = input.price;
    patch.maxPerOpen = input.maxPerOpen;
  } else {
    if (input.price !== undefined) {
      patch.price = input.price;
      // Old API callers sending only `price`: keep the stored 1-pull tier in step.
      if (pack.priceTiers) patch.priceTiers = [{ pulls: 1, price: input.price }, ...packTiers(pack).filter((t) => t.pulls !== 1)];
    }
    if (input.maxPerOpen !== undefined && !pack.priceTiers) patch.maxPerOpen = input.maxPerOpen;
  }
  if (input.status !== undefined) patch.status = input.status;
  if (input.isFeatured !== undefined) patch.isFeatured = input.isFeatured;
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;
  if (input.startsAt !== undefined) patch.startsAt = toDate(input.startsAt);
  if (input.endsAt !== undefined) patch.endsAt = toDate(input.endsAt);
  if (input.totalStock !== undefined && input.totalStock !== pack.totalStock) {
    // Changing total moves remaining by the same delta; cannot go below what was already opened.
    if (input.totalStock < pack.openedCount) {
      throw new ValidationError(`Tổng lượt không thể nhỏ hơn số đã mở (${pack.openedCount})`, 'VALIDATION_FAILED');
    }
    patch.totalStock = input.totalStock;
    patch.remainingStock = input.totalStock - pack.openedCount;
  }

  let paused: { id: string; name: string }[] = [];
  let updated: MysteryPack;
  if (activating) {
    const live = await db
      .select({ id: mysteryPacks.id, name: mysteryPacks.name, status: mysteryPacks.status, deletedAt: mysteryPacks.deletedAt })
      .from(mysteryPacks)
      .where(and(eq(mysteryPacks.status, 'ACTIVE'), isNull(mysteryPacks.deletedAt)));
    const ids = packsToDeactivate(live, id);
    paused = live.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, name: p.name }));
    // The pack on sale is the one the homepage shows.
    patch.isFeatured = true;
    const results = await db.batch([
      // Pause EVERY other live active pack (not just the ones read above), so a concurrent activation can't leave two on sale.
      db
        .update(mysteryPacks)
        .set({ status: 'INACTIVE', isFeatured: false, updatedAt: now })
        .where(and(eq(mysteryPacks.status, 'ACTIVE'), isNull(mysteryPacks.deletedAt), sql`${mysteryPacks.id} <> ${id}`)),
      db
        .update(mysteryPacks)
        .set({ isFeatured: false })
        .where(and(eq(mysteryPacks.isFeatured, true), sql`${mysteryPacks.id} <> ${id}`)),
      db.update(mysteryPacks).set(patch).where(eq(mysteryPacks.id, id)).returning(),
    ] as any);
    updated = (results[2] as MysteryPack[])[0];
  } else {
    [updated] = await db.update(mysteryPacks).set(patch).where(eq(mysteryPacks.id, id)).returning();
    if (input.isFeatured) await clearOtherFeatured(db, id);
  }

  await recordAuditLog(db, {
    actorId,
    action: activating ? 'mystery.pack_activated' : 'mystery.pack_updated',
    resource: 'mystery_packs',
    resourceId: id,
    summary: activating
      ? `Mở bán túi mù "${updated.name}"${paused.length ? ` (tự tắt ${paused.map((p) => `"${p.name}"`).join(', ')})` : ''}`
      : `Cập nhật túi mù "${updated.name}"`,
    metadata: { changes: Object.keys(patch).filter((k) => k !== 'updatedAt'), paused: paused.map((p) => p.id) },
  });
  await recordAuditLogs(
    db,
    paused.map((p) => ({
      actorId,
      action: 'mystery.pack_auto_paused',
      resource: 'mystery_packs',
      resourceId: p.id,
      summary: `Tự tắt túi mù "${p.name}" vì "${updated.name}" được mở bán (chỉ 1 đợt bán cùng lúc)`,
      metadata: { activatedPackId: id },
    })),
  );
  return { ...updated, pausedPacks: paused };
}

export async function adminDeletePack(db: Db, id: string, actorId: string) {
  const { pack } = await adminGetPack(db, id);
  const now = new Date();
  await db
    .update(mysteryPacks)
    .set({ deletedAt: now, status: 'INACTIVE', isFeatured: false, updatedAt: now })
    .where(eq(mysteryPacks.id, id));
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.pack_deleted',
    resource: 'mystery_packs',
    resourceId: id,
    summary: `Xóa túi mù "${pack.name}"`,
  });
  return { success: true };
}

export interface CardInput {
  name: string;
  rarity: MysteryRarity;
  imageUrl?: string | null;
  description?: string | null;
  estimatedValue?: number | null;
  /** Rate in basis points (10000 = 100%). Not set from the card form: the pack is re-split automatically. */
  weight?: number;
  quantity?: number | null;
  status?: 'ACTIVE' | 'INACTIVE';
  sortOrder?: number;
}

function validateCard(input: Partial<CardInput>) {
  if (input.name !== undefined && input.name.trim().length < 1) throw new ValidationError('Nhập tên thẻ', 'VALIDATION_FAILED');
  if (input.rarity !== undefined && !(MYSTERY_RARITIES as readonly string[]).includes(input.rarity)) {
    throw new ValidationError('Độ hiếm không hợp lệ', 'VALIDATION_FAILED');
  }
  if (input.weight !== undefined && (!Number.isInteger(input.weight) || input.weight < 0 || input.weight > FULL_BPS)) {
    throw new ValidationError('Tỷ lệ phải từ 0% đến 100%', 'VALIDATION_FAILED');
  }
  if (input.quantity != null && (!Number.isInteger(input.quantity) || input.quantity < 0)) {
    throw new ValidationError('Số lượng phải là số nguyên ≥ 0', 'VALIDATION_FAILED');
  }
}

/**
 * Re-split the pack's rates automatically (sum = 100.00%): by copies left when every active card
 * has a count, otherwise by rarity tier. Runs after a card is added, removed or its count/rarity/status changes.
 */
async function rebalancePackRates(db: Db, packId: string) {
  const cards = await db
    .select({
      id: mysteryPackCards.id,
      rarity: mysteryPackCards.rarity,
      quantity: mysteryPackCards.quantity,
      remainingQuantity: mysteryPackCards.remainingQuantity,
      status: mysteryPackCards.status,
    })
    .from(mysteryPackCards)
    .where(and(eq(mysteryPackCards.packId, packId), isNull(mysteryPackCards.deletedAt)));
  const bps = autoRates(cards);
  const now = new Date();
  const ops = cards.map((c) =>
    db
      .update(mysteryPackCards)
      .set({ weight: bps[c.id] ?? 0, updatedAt: now })
      .where(eq(mysteryPackCards.id, c.id)),
  );
  if (ops.length) await db.batch(ops as any);
}

export async function adminAddCard(db: Db, packId: string, input: CardInput, actorId: string) {
  validateCard(input);
  await adminGetPack(db, packId);
  const [created] = await db
    .insert(mysteryPackCards)
    .values({
      id: createId(),
      packId,
      name: input.name.trim(),
      rarity: input.rarity,
      imageUrl: input.imageUrl || null,
      description: input.description?.trim() || null,
      estimatedValue: input.estimatedValue ?? null,
      weight: 0,
      quantity: input.quantity ?? null,
      remainingQuantity: input.quantity ?? null,
      status: input.status ?? 'ACTIVE',
      sortOrder: input.sortOrder ?? 0,
      createdAt: new Date(),
    })
    .returning();
  await rebalancePackRates(db, packId);
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.card_added',
    resource: 'mystery_packs',
    resourceId: packId,
    summary: `Thêm thẻ "${created.name}" (${created.quantity ?? 'không giới hạn'} thẻ), tự chia lại tỷ lệ`,
  });
  return created;
}

async function getCard(db: Db, packId: string, cardId: string) {
  const [card] = await db
    .select()
    .from(mysteryPackCards)
    .where(and(eq(mysteryPackCards.id, cardId), eq(mysteryPackCards.packId, packId), isNull(mysteryPackCards.deletedAt)))
    .limit(1);
  if (!card) throw new NotFoundError('Không tìm thấy thẻ');
  return card;
}

export async function adminUpdateCard(db: Db, packId: string, cardId: string, input: Partial<CardInput>, actorId: string) {
  validateCard(input);
  const card = await getCard(db, packId, cardId);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ['rarity', 'status', 'sortOrder', 'estimatedValue'] as const) {
    if (input[k] !== undefined) patch[k] = input[k];
  }
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.imageUrl !== undefined) patch.imageUrl = input.imageUrl || null;
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.quantity !== undefined) {
    if (input.quantity == null) {
      patch.quantity = null;
      patch.remainingQuantity = null;
    } else {
      const drawn = (card.quantity ?? 0) - (card.remainingQuantity ?? card.quantity ?? 0);
      if (card.quantity != null && input.quantity < drawn) {
        throw new ValidationError(`Số lượng không thể nhỏ hơn số thẻ đã trúng (${drawn})`, 'VALIDATION_FAILED');
      }
      patch.quantity = input.quantity;
      patch.remainingQuantity = card.quantity != null ? input.quantity - drawn : input.quantity;
    }
  }
  const [updated] = await db.update(mysteryPackCards).set(patch).where(eq(mysteryPackCards.id, cardId)).returning();
  const oddsInputsChanged = updated.rarity !== card.rarity || updated.quantity !== card.quantity || updated.status !== card.status;
  if (oddsInputsChanged) await rebalancePackRates(db, packId);
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.card_updated',
    resource: 'mystery_packs',
    resourceId: packId,
    summary: `Sửa thẻ "${updated.name}"`,
    metadata: {
      cardId,
      before: { weight: card.weight, quantity: card.quantity, status: card.status },
      after: { weight: updated.weight, quantity: updated.quantity, status: updated.status },
    },
  });
  return updated;
}

export async function adminDeleteCard(db: Db, packId: string, cardId: string, actorId: string) {
  const card = await getCard(db, packId, cardId);
  await db.update(mysteryPackCards).set({ deletedAt: new Date(), status: 'INACTIVE' }).where(eq(mysteryPackCards.id, cardId));
  await rebalancePackRates(db, packId);
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.card_deleted',
    resource: 'mystery_packs',
    resourceId: packId,
    summary: `Xóa thẻ "${card.name}"`,
  });
  return { success: true };
}

/**
 * Save the pack's rates set by the admin (basis points, 10000 = 100%). Every active card must be
 * given a rate and the rates must add up to exactly 100.00%. One batch, one audit entry.
 */
export async function adminSetWeights(db: Db, packId: string, weights: { id: string; weight: number }[], actorId: string) {
  await adminGetPack(db, packId);
  for (const w of weights) validateCard({ weight: w.weight });
  const active = await db
    .select({ id: mysteryPackCards.id })
    .from(mysteryPackCards)
    .where(and(eq(mysteryPackCards.packId, packId), isNull(mysteryPackCards.deletedAt), eq(mysteryPackCards.status, 'ACTIVE')));
  const given = new Map(weights.map((w) => [w.id, w.weight]));
  if (active.some((c) => !given.has(c.id)) || weights.some((w) => !active.some((c) => c.id === w.id))) {
    throw new ValidationError('Danh sách thẻ đã thay đổi. Vui lòng tải lại trang rồi nhập lại tỷ lệ.', 'VALIDATION_FAILED');
  }
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  if (total !== FULL_BPS) {
    throw new ValidationError(`Tổng tỷ lệ phải đúng 100% (hiện ${(total / 100).toFixed(2)}%)`, 'VALIDATION_FAILED');
  }
  const now = new Date();
  if (weights.length) {
    await db.batch(
      weights.map((w) =>
        db
          .update(mysteryPackCards)
          .set({ weight: w.weight, updatedAt: now })
          .where(and(eq(mysteryPackCards.id, w.id), eq(mysteryPackCards.packId, packId))),
      ) as any,
    );
  }
  await recordAuditLog(db, {
    actorId,
    action: 'mystery.weights_updated',
    resource: 'mystery_packs',
    resourceId: packId,
    summary: `Cập nhật tỷ lệ ${weights.length} thẻ (tổng 100%)`,
    metadata: { weights },
  });
  return adminGetPack(db, packId);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Admin: deliveries & pull log
// ═══════════════════════════════════════════════════════════════════════════════

export async function adminListDeliveries(
  db: Db,
  opts: { status?: string; search?: string; limit?: number; offset?: number } = {},
) {
  const conds: any[] = [];
  if (opts.status && opts.status !== 'all') conds.push(eq(deliveryRequests.status, opts.status as DeliveryStatus));
  if (opts.search?.trim()) {
    const p = `%${opts.search.trim()}%`;
    conds.push(
      or(
        like(deliveryRequests.requestNo, p),
        like(deliveryRequests.recipientName, p),
        like(deliveryRequests.recipientPhone, p),
        like(users.email, p),
      ),
    );
  }
  const where = conds.length ? and(...conds) : undefined;
  const limit = clampLimit(opts.limit, 30);
  const [rows, [{ total }], statusCounts] = await Promise.all([
    db
      .select({ req: deliveryRequests, userEmail: users.email, userName: users.name })
      .from(deliveryRequests)
      .innerJoin(users, eq(users.id, deliveryRequests.userId))
      .where(where)
      .orderBy(desc(deliveryRequests.createdAt))
      .limit(limit)
      .offset(Math.max(opts.offset ?? 0, 0)),
    db.select({ total: count() }).from(deliveryRequests).innerJoin(users, eq(users.id, deliveryRequests.userId)).where(where),
    db.select({ status: deliveryRequests.status, n: count() }).from(deliveryRequests).groupBy(deliveryRequests.status),
  ]);
  const items = rows.length
    ? await db
        .select()
        .from(deliveryRequestItems)
        .where(
          inArray(
            deliveryRequestItems.requestId,
            rows.map((r: any) => r.req.id),
          ),
        )
    : [];
  return {
    items: rows.map((r: any) => ({
      ...r.req,
      userEmail: r.userEmail,
      userName: r.userName,
      items: items.filter((i) => i.requestId === r.req.id),
    })),
    total,
    limit,
    counts: Object.fromEntries(statusCounts.map((r: any) => [r.status, r.n])) as Record<string, number>,
  };
}

const DELIVERY_FLOW: Record<DeliveryStatus, DeliveryStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PACKING', 'SHIPPED', 'CANCELLED'],
  PACKING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'chờ xử lý',
  CONFIRMED: 'đã xác nhận',
  PACKING: 'đang đóng gói',
  SHIPPED: 'đang giao',
  DELIVERED: 'đã giao thành công',
  CANCELLED: 'đã hủy',
};

export async function adminUpdateDeliveryStatus(
  db: Db,
  id: string,
  input: {
    status: DeliveryStatus;
    carrier?: string | null;
    trackingCode?: string | null;
    adminNote?: string | null;
    reason?: string | null;
  },
  actorId: string,
  ip?: string | null,
) {
  const [req] = await db.select().from(deliveryRequests).where(eq(deliveryRequests.id, id)).limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy yêu cầu giao thẻ');
  if (!DELIVERY_FLOW[req.status].includes(input.status)) {
    throw new ValidationError(
      `Không thể chuyển từ "${DELIVERY_LABEL[req.status]}" sang "${DELIVERY_LABEL[input.status]}"`,
      'VALIDATION_FAILED',
    );
  }

  if (input.status === 'CANCELLED') {
    const reason = input.reason?.trim();
    if (!reason || reason.length < 3) throw new ValidationError('Nhập lý do hủy', 'VALIDATION_FAILED');
    await cancelDeliveryInternal(db, req, { actorId, reason, byAdmin: true });
  } else {
    if (input.status === 'SHIPPED' && !(input.trackingCode?.trim() || req.trackingCode)) {
      throw new ValidationError('Nhập mã vận đơn khi chuyển sang Đang giao', 'VALIDATION_FAILED');
    }
    const now = new Date();
    const ops: any[] = [
      db
        .update(deliveryRequests)
        .set({
          status: input.status,
          carrier: input.carrier?.trim() || req.carrier,
          trackingCode: input.trackingCode?.trim() || req.trackingCode,
          adminNote: input.adminNote?.trim() || req.adminNote,
          handledBy: actorId,
          ...(input.status === 'SHIPPED' ? { shippedAt: now } : {}),
          ...(input.status === 'DELIVERED' ? { deliveredAt: now } : {}),
          updatedAt: now,
        })
        .where(and(eq(deliveryRequests.id, id), eq(deliveryRequests.status, req.status))),
      db.insert(notifications).values({
        id: createId(),
        userId: req.userId,
        type: 'delivery',
        refType: 'delivery_request',
        refId: req.id,
        title: `Đơn giao thẻ ${req.requestNo} ${DELIVERY_LABEL[input.status]}`,
        body:
          input.status === 'SHIPPED'
            ? `Mã vận đơn: ${input.trackingCode?.trim() || req.trackingCode}${input.carrier ? ` (${input.carrier})` : ''}`
            : `Trạng thái mới: ${DELIVERY_LABEL[input.status]}.`,
        createdAt: now,
      }),
    ];
    if (input.status === 'DELIVERED') {
      ops.push(
        db
          .update(userMysteryCards)
          .set({ status: 'DELIVERED', updatedAt: now })
          .where(and(eq(userMysteryCards.deliveryRequestId, id), eq(userMysteryCards.status, 'IN_DELIVERY'))),
      );
    }
    await db.batch(ops as any);
  }

  await recordAuditLog(db, {
    actorId,
    action: 'mystery.delivery_status',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Đơn giao thẻ ${req.requestNo}: ${DELIVERY_LABEL[req.status]} → ${DELIVERY_LABEL[input.status]}`,
    metadata: { trackingCode: input.trackingCode ?? null, reason: input.reason ?? null },
    ip,
  });
  return { success: true };
}

export async function adminListPulls(db: Db, opts: { packId?: string; limit?: number; offset?: number } = {}) {
  const where = opts.packId ? eq(mysteryPulls.packId, opts.packId) : undefined;
  return db
    .select({
      id: mysteryPulls.id,
      batchId: mysteryPulls.batchId,
      cardName: mysteryPulls.cardName,
      cardRarity: mysteryPulls.cardRarity,
      pricePaid: mysteryPulls.pricePaid,
      rateBps: mysteryPulls.rateBps,
      createdAt: mysteryPulls.createdAt,
      userEmail: users.email,
      /** Pulls in the same open action = the tier the customer bought. */
      batchSize: sql<number>`(select count(*) from mystery_pulls mp2 where mp2.batch_id = ${mysteryPulls.batchId})`,
    })
    .from(mysteryPulls)
    .innerJoin(users, eq(users.id, mysteryPulls.userId))
    .where(where)
    .orderBy(desc(mysteryPulls.createdAt))
    .limit(clampLimit(opts.limit, 50))
    .offset(Math.max(opts.offset ?? 0, 0));
}

/** Recent pulls across all users for the homepage ticker (real data only — names masked). */
export async function listRecentPublicPulls(db: Db, limit = 12) {
  const rows = await db
    .select({
      cardName: mysteryPulls.cardName,
      cardRarity: mysteryPulls.cardRarity,
      cardImageUrl: mysteryPulls.cardImageUrl,
      createdAt: mysteryPulls.createdAt,
      userName: users.name,
      userId: mysteryPulls.userId,
    })
    .from(mysteryPulls)
    .innerJoin(users, eq(users.id, mysteryPulls.userId))
    .orderBy(desc(mysteryPulls.createdAt)) // mystery_pulls_created_at_idx
    .limit(80);
  // A 10-pack from one person would otherwise fill the whole ticker: keep at most 2 pulls per collector.
  const perUser = new Map<string, number>();
  const picked = rows
    .filter((r) => {
      const n = perUser.get(r.userId) ?? 0;
      if (n >= 2) return false;
      perUser.set(r.userId, n + 1);
      return true;
    })
    .slice(0, Math.min(limit, 50));
  return picked.map((r) => {
    // Vietnamese names end with the given name ("Nguyễn Minh Anh" → "Anh"); mask it as "A***h".
    const given = (r.userName || 'Khách').trim().split(/\s+/).pop() || 'Khách';
    const who = given.length <= 2 ? `${given[0]}***` : `${given[0]}***${given[given.length - 1]}`;
    return { cardName: r.cardName, cardRarity: r.cardRarity, cardImageUrl: r.cardImageUrl, createdAt: r.createdAt, who };
  });
}
