import type { StatusTone } from '~/components/ui/status-badge';

export const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'SECRET'] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_META: Record<string, { label: string; color: string }> = {
  COMMON: { label: 'Thường', color: '#98a2b3' },
  UNCOMMON: { label: 'Khá hiếm', color: '#2f9e6e' },
  RARE: { label: 'Hiếm', color: '#3b74d6' },
  EPIC: { label: 'Sử thi', color: '#8b5cd6' },
  LEGENDARY: { label: 'Huyền thoại', color: '#d4a03c' },
  SECRET: { label: 'Bí mật', color: '#d42735' },
};

export const PACK_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  ACTIVE: { label: 'Đang mở', tone: 'success' },
  INACTIVE: { label: 'Tạm đóng', tone: 'warning' },
};

export const DELIVERY_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  PENDING: { label: 'Chờ xử lý', tone: 'warning' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'info' },
  PACKING: { label: 'Đang đóng gói', tone: 'info' },
  SHIPPED: { label: 'Đang giao', tone: 'info' },
  DELIVERED: { label: 'Đã giao', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

export const CARD_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  OWNED: { label: 'Đang sở hữu', tone: 'success' },
  IN_DELIVERY: { label: 'Đang giao', tone: 'info' },
  DELIVERED: { label: 'Đã nhận', tone: 'neutral' },
};

export function formatRate(pct: number) {
  if (pct <= 0) return '0%';
  if (pct < 0.01) return '<0,01%';
  return `${pct.toLocaleString('vi-VN', { maximumFractionDigits: pct < 1 ? 2 : 1 })}%`;
}

export const formatBps = (bps: number) => formatRate(bps / 100);

// ─── Rate suggestion (client-side preview; saved as integer weights) ──────────

/** Default share of each rarity tier, split equally among the cards of that tier. */
export const RARITY_TIER_SHARE: Record<Rarity, number> = {
  COMMON: 55,
  UNCOMMON: 25,
  RARE: 12,
  EPIC: 5,
  LEGENDARY: 2.5,
  SECRET: 0.5,
};

interface SuggestCard {
  id: string;
  rarity: string;
  quantity: number | null;
  remainingQuantity: number | null;
  status: string;
}

/**
 * by-quantity: weight = remaining physical copies → odds equal the real share of copies left in the pack.
 * by-rarity:   tier share split evenly among that tier's cards, scaled to integer weights (base 1,000,000).
 */
export function suggestWeights(cards: SuggestCard[], mode: 'quantity' | 'rarity'): Record<string, number> {
  const active = cards.filter((c) => c.status === 'ACTIVE');
  const out: Record<string, number> = {};
  if (mode === 'quantity') {
    for (const c of active) out[c.id] = Math.max(0, c.remainingQuantity ?? c.quantity ?? 0);
    return out;
  }
  const tiers = new Map<string, SuggestCard[]>();
  for (const c of active) tiers.set(c.rarity, [...(tiers.get(c.rarity) ?? []), c]);
  const presentShare = [...tiers.keys()].reduce((s, r) => s + (RARITY_TIER_SHARE[r as Rarity] ?? 0), 0) || 1;
  for (const [rarity, list] of tiers) {
    const tierShare = (RARITY_TIER_SHARE[rarity as Rarity] ?? 0) / presentShare;
    for (const c of list) out[c.id] = Math.max(1, Math.round((tierShare / list.length) * 1_000_000));
  }
  return out;
}

// ─── Odds (single source of truth for draw AND display) ───────────────────────

export interface RateInput {
  weight: number;
  status: string;
  remainingQuantity: number | null;
  deletedAt?: Date | string | number | null;
}

/** A card can be drawn right now: active, not deleted, weight > 0, copies left (or unlimited). */
export function isCardDrawable(c: RateInput) {
  return c.status === 'ACTIVE' && !c.deletedAt && c.weight > 0 && (c.remainingQuantity == null || c.remainingQuantity > 0);
}

/**
 * Rate of each card = weight / Σ weight of drawable cards. The server draws with exactly these
 * weights and the public page shows exactly these numbers. There is no separate "displayed" odds.
 */
export function computeRates<T extends RateInput>(cards: T[]) {
  const total = cards.filter(isCardDrawable).reduce((s, c) => s + c.weight, 0);
  return {
    total,
    cards: cards.map((c) => {
      const drawable = isCardDrawable(c);
      const share = total > 0 && drawable ? c.weight / total : 0;
      return { ...c, drawable, rateBps: Math.round(share * 10000), ratePct: share * 100 };
    }),
  };
}

/** Customer-facing odds grouped by rarity (what the public "Tỷ lệ" dialog adds up to). */
export function oddsByRarity<T extends RateInput & { rarity: string }>(cards: T[]) {
  const { cards: rated } = computeRates(cards);
  return RARITIES.map((rarity) => {
    const list = rated.filter((c) => c.rarity === rarity && c.drawable);
    return {
      rarity,
      label: RARITY_META[rarity].label,
      color: RARITY_META[rarity].color,
      count: list.length,
      pct: list.reduce((s, c) => s + c.ratePct, 0),
    };
  }).filter((g) => g.count > 0);
}

// ─── Price tiers ("gói lượt mở") ──────────────────────────────────────────────

export interface PriceTier {
  pulls: number;
  price: number;
}

/** Largest bundle; also the most pulls one open can do (one wallet debit, one DB batch). */
export const MAX_TIER_PULLS = 50;
export const MAX_TIERS = 8;

export const sortTiers = (tiers: PriceTier[]) => [...tiers].sort((a, b) => a.pulls - b.pulls);

export interface TierValidation {
  ok: boolean;
  tiers: PriceTier[];
  /** Per input row (same order as given). */
  rows: { pulls?: string; price?: string }[];
  /** Non-blocking hints per input row. */
  warnings: (string | null)[];
  formError: string | null;
}

export function validateTiers(input: PriceTier[]): TierValidation {
  const rows: TierValidation['rows'] = input.map(() => ({}));
  const warnings: (string | null)[] = input.map(() => null);
  let formError: string | null = null;
  const seen = new Set<number>();
  input.forEach((t, i) => {
    if (!Number.isInteger(t.pulls) || t.pulls < 1 || t.pulls > MAX_TIER_PULLS) rows[i].pulls = `Số lượt từ 1 đến ${MAX_TIER_PULLS}`;
    else if (seen.has(t.pulls)) rows[i].pulls = 'Trùng số lượt với gói khác';
    else seen.add(t.pulls);
    if (!Number.isInteger(t.price) || t.price <= 0) rows[i].price = 'Nhập giá lớn hơn 0';
  });
  if (input.length === 0) formError = 'Cần ít nhất gói 1 lượt';
  else if (input.length > MAX_TIERS) formError = `Tối đa ${MAX_TIERS} gói`;
  else if (!input.some((t) => t.pulls === 1)) formError = 'Bắt buộc có gói 1 lượt (giá mở lẻ)';

  const single = input.find((t) => t.pulls === 1 && t.price > 0)?.price;
  if (single) {
    input.forEach((t, i) => {
      if (t.pulls > 1 && t.price > single * t.pulls && !rows[i].price) warnings[i] = 'Đắt hơn mua lẻ từng lượt';
    });
  }
  const ok = !formError && rows.every((r) => !r.pulls && !r.price);
  return { ok, tiers: sortTiers(input), rows, warnings, formError };
}

/** Price of one pull inside a bundle, rounded to whole đồng. */
export const perPullPrice = (t: PriceTier) => Math.round(t.price / t.pulls);

/** % cheaper than buying the same pulls one by one (negative = more expensive). */
export function savingPct(t: PriceTier, singlePrice: number) {
  if (!singlePrice || singlePrice <= 0 || t.pulls <= 1) return 0;
  return (1 - t.price / (singlePrice * t.pulls)) * 100;
}

export const findTier = (tiers: PriceTier[], pulls: number) => tiers.find((t) => t.pulls === pulls);

/** Spread a bundle price over its pulls so the recorded per-pull prices add up exactly. */
export function splitPrice(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

export function tierPriceRange(tiers: PriceTier[]) {
  const prices = tiers.map((t) => t.price);
  return { min: Math.min(...prices), max: Math.max(...prices), count: tiers.length };
}

function parseTiers(raw: unknown): PriceTier[] | null {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(v)) return null;
  const tiers = v.map((t: any) => ({ pulls: Number(t?.pulls), price: Number(t?.price) }));
  return validateTiers(tiers).ok ? sortTiers(tiers) : null;
}

/**
 * Tiers of a pack as stored, or — for legacy packs without tiers — the old ×1/×5/×10
 * buttons (up to maxPerOpen) at price × n, so existing packs keep selling the same way.
 */
export function normalizeTiers(raw: unknown, price: number, maxPerOpen: number): PriceTier[] {
  const parsed = raw == null ? null : parseTiers(raw);
  if (parsed) return parsed;
  return [1, 5, 10].filter((n) => n === 1 || n <= maxPerOpen).map((n) => ({ pulls: n, price: price * n }));
}

// ─── Only one pack on sale ────────────────────────────────────────────────────

/** Packs that must be paused when `targetId` goes on sale (every other live ACTIVE pack). */
export function packsToDeactivate(packs: { id: string; status: string; deletedAt?: unknown }[], targetId: string) {
  return packs.filter((p) => p.id !== targetId && p.status === 'ACTIVE' && !p.deletedAt).map((p) => p.id);
}
