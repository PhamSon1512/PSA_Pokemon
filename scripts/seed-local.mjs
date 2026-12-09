#!/usr/bin/env node
/**
 * Local demo data for VCA TCG (mystery packs, wallets, deliveries, shop orders, blog, testimonials).
 *
 *   node scripts/seed-local.mjs            # or: npm run seed:local
 *   node scripts/seed-local.mjs --staging  # same demo data on the REMOTE D1 (demo/staging only)
 *
 * - Local by default; plain --remote is refused. --staging is the explicit opt-in for a demo site.
 * - Re-runnable: every row it owns has an id starting with "seed_" and is
 *   wiped before being written again. It also clears leftovers from the E2E
 *   scripts (users *.e2e*@example.test, packs named "E2E Pack …").
 * - Balances are simulated event by event, so wallet_transactions.balance_after
 *   always adds up to users.wallet_balance.
 *
 * Test accounts (password for all: Test@12345):
 *   minh.anh@vca.test   — big collector, cards delivered / shipping
 *   quoc.bao@vca.test   — pending delivery, a top-up waiting for review
 *   thu.ha@vca.test     — zero balance, pending + rejected top-ups
 *   gia.huy@vca.test    — big VietQR top-up, cancelled+refunded delivery, packing
 *   khanh.linh@vca.test — light player with balance left
 */
import { execSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// --staging: write the same demo data to the REMOTE D1 (staging/demo only — never a live shop).
const STAGING = process.argv.includes('--staging');
if (process.argv.includes('--remote') && !STAGING) {
  console.error('seed-local không nhận --remote. Muốn đưa dữ liệu demo lên D1 remote (staging) thì dùng --staging.');
  process.exit(1);
}
const TARGET = STAGING ? '--remote --yes' : '--local';

const PASSWORD = 'Test@12345';
const IMG = (n) => `https://images.pokemontcg.io/sv3pt5/${n}_hires.png`;
const DAY = 86400;
const NOW = Math.floor(Date.now() / 1000);
const ago = (days, hours = 0) => NOW - days * DAY - hours * 3600;

/* ── helpers ─────────────────────────────────────────────────────────────── */
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const sql = [];
const insert = (table, row) => {
  const cols = Object.keys(row);
  sql.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')});`);
};
/** Insert, or refresh the row in place when it already exists (keeps rows other data points at). */
const upsert = (table, row) => {
  const cols = Object.keys(row);
  const set = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  sql.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')}) ON CONFLICT(id) DO UPDATE SET ${set};`);
};
const hash = (pass) => {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${pbkdf2Sync(pass, salt, 100_000, 32, 'sha256').toString('hex')}`;
};
const ADMIN = "(SELECT id FROM users WHERE role IN ('admin', 'superadmin') ORDER BY created_at LIMIT 1)";
let seq = 0;
const id = (prefix) => `seed_${prefix}_${String(++seq).padStart(4, '0')}`;

/* ── cleanup ─────────────────────────────────────────────────────────────── */
const E2E_USERS = "SELECT id FROM users WHERE email LIKE '%e2e%@example.test'";
const E2E_PACKS = "SELECT id FROM mystery_packs WHERE name LIKE 'E2E Pack%'";
const cleanup = [
  // E2E leftovers first (children → parents)
  `DELETE FROM delivery_request_items WHERE request_id IN (SELECT id FROM delivery_requests WHERE user_id IN (${E2E_USERS}));`,
  `DELETE FROM delivery_requests WHERE user_id IN (${E2E_USERS});`,
  `DELETE FROM user_mystery_cards WHERE user_id IN (${E2E_USERS}) OR pack_id IN (${E2E_PACKS});`,
  `DELETE FROM mystery_pulls WHERE user_id IN (${E2E_USERS}) OR pack_id IN (${E2E_PACKS});`,
  `DELETE FROM mystery_pack_cards WHERE pack_id IN (${E2E_PACKS});`,
  `DELETE FROM mystery_packs WHERE id IN (${E2E_PACKS});`,
  `DELETE FROM wallet_transactions WHERE user_id IN (${E2E_USERS});`,
  `DELETE FROM wallet_topups WHERE user_id IN (${E2E_USERS});`,
  `DELETE FROM notifications WHERE user_id IN (${E2E_USERS});`,
  // our own rows
  // Rows of the demo accounts go too, even ones made by clicking around (their ids are not seed_*).
  "DELETE FROM delivery_request_items WHERE id LIKE 'seed_%' OR request_id IN (SELECT id FROM delivery_requests WHERE user_id LIKE 'seed_%');",
  "DELETE FROM delivery_requests WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM user_mystery_cards WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM mystery_pulls WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM wallet_transactions WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM wallet_topups WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  // Packs/cards a real (non-seed) account already pulled from stay; they are refreshed by upsert below.
  "DELETE FROM mystery_pack_cards WHERE id LIKE 'seed_%' AND id NOT IN (SELECT pack_card_id FROM mystery_pulls WHERE pack_card_id IS NOT NULL UNION SELECT pack_card_id FROM user_mystery_cards WHERE pack_card_id IS NOT NULL);",
  "DELETE FROM mystery_packs WHERE id LIKE 'seed_%' AND id NOT IN (SELECT pack_id FROM mystery_pulls UNION SELECT pack_id FROM user_mystery_cards);",
  "DELETE FROM notifications WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM posts WHERE id LIKE 'seed_%';",
  "DELETE FROM testimonials WHERE id LIKE 'seed_%';",
  "DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%');",
  "DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%');",
  "DELETE FROM orders WHERE id LIKE 'seed_%' OR user_id LIKE 'seed_%';",
  "DELETE FROM users WHERE id LIKE 'seed_%';",
];

/* ── users ───────────────────────────────────────────────────────────────── */
const USERS = [
  { key: 'minh', email: 'minh.anh@vca.test', name: 'Nguyễn Minh Anh', phone: '0903 118 226', addr: '12 Nguyễn Huệ, P. Bến Nghé, Q.1, TP. Hồ Chí Minh' },
  { key: 'bao', email: 'quoc.bao@vca.test', name: 'Trần Quốc Bảo', phone: '0912 450 773', addr: '88 Láng Hạ, P. Láng Hạ, Q. Đống Đa, Hà Nội' },
  { key: 'ha', email: 'thu.ha@vca.test', name: 'Lê Thu Hà', phone: '0935 662 019', addr: '45 Bạch Đằng, P. Hải Châu 1, Q. Hải Châu, Đà Nẵng' },
  { key: 'huy', email: 'gia.huy@vca.test', name: 'Phạm Gia Huy', phone: '0988 301 554', addr: '210 Trần Phú, P. Lộc Thọ, Nha Trang, Khánh Hòa' },
  { key: 'linh', email: 'khanh.linh@vca.test', name: 'Đỗ Khánh Linh', phone: '0977 845 120', addr: '7 Hai Bà Trưng, P. Tân An, Ninh Kiều, Cần Thơ' },
];
// Club members: light players so the homepage "Vừa mở" feed shows many different collectors.
const CLUB = [
  ['tuan', 'Hoàng Anh Tuấn', 'Q. Cầu Giấy, Hà Nội'],
  ['ngoc', 'Vũ Bảo Ngọc', 'Q. 3, TP. Hồ Chí Minh'],
  ['khoa', 'Bùi Đăng Khoa', 'TP. Thủ Đức, TP. Hồ Chí Minh'],
  ['trang', 'Đặng Thu Trang', 'Q. Ngô Quyền, Hải Phòng'],
  ['phuc', 'Ngô Hồng Phúc', 'TP. Biên Hòa, Đồng Nai'],
  ['vy', 'Trịnh Tường Vy', 'Q. Sơn Trà, Đà Nẵng'],
  ['nam', 'Lý Hoài Nam', 'TP. Vinh, Nghệ An'],
  ['thao', 'Phan Phương Thảo', 'TP. Huế, Thừa Thiên Huế'],
  ['duc', 'Đinh Minh Đức', 'Q. Hoàng Mai, Hà Nội'],
  ['my', 'Mai Trà My', 'TP. Buôn Ma Thuột, Đắk Lắk'],
];
CLUB.forEach(([key, name, area], i) =>
  USERS.push({ key, email: `${key}@vca.test`, name, phone: `09${String(41000000 + i * 731177).slice(0, 8)}`, addr: area }),
);
const uid = {};
const balance = {};
USERS.forEach((u, i) => {
  uid[u.key] = `seed_user_${u.key}`;
  balance[u.key] = 0;
  insert('users', {
    id: uid[u.key],
    email: u.email,
    password: hash(PASSWORD),
    name: u.name,
    full_name: u.name,
    phone: u.phone,
    detailed_address: u.addr,
    role: 'user',
    status: 'ACTIVE',
    wallet_balance: 0,
    created_at: ago(40 - i * 3),
  });
});

/* ── mystery packs ───────────────────────────────────────────────────────── */
const PACKS = [
  {
    id: 'seed_pack_xmas',
    slug: 'kanto-holiday-2026',
    name: 'Kanto Holiday — Túi mù Giáng sinh',
    label: 'MÙA GIÁNG SINH 2026',
    description: 'Combo 151 phiên bản lễ hội: từ những người bạn Kanto quen thuộc đến Charizard ex Special Illustration Rare.',
    price: 39000,
    total: 600,
    max: 10,
    status: 'ACTIVE',
    featured: 1,
    cards: [
      ['Pikachu', 'COMMON', 25, 1400, null],
      ['Eevee', 'COMMON', 133, 1300, null],
      ['Jigglypuff', 'COMMON', 39, 1200, null],
      ['Meowth', 'COMMON', 52, 1200, null],
      ['Psyduck', 'COMMON', 54, 1100, null],
      ['Magikarp', 'UNCOMMON', 129, 900, null],
      ['Snorlax', 'UNCOMMON', 143, 800, null],
      ['Gengar', 'RARE', 94, 600, 120],
      ['Dragonite', 'RARE', 149, 520, 100],
      ['Zapdos ex', 'EPIC', 145, 280, 40],
      ['Mewtwo', 'EPIC', 150, 260, 36],
      ['Mew ex', 'LEGENDARY', 151, 120, 14],
      ['Pikachu — Illustration Rare', 'LEGENDARY', 173, 90, 10],
      ['Venusaur ex — Special Illustration Rare', 'SECRET', 198, 30, 3],
      ['Charizard ex — Special Illustration Rare', 'SECRET', 199, 20, 2],
    ],
  },
  {
    id: 'seed_pack_starter',
    slug: 'starter-trio',
    name: 'Starter Trio — Bộ ba khởi đầu',
    label: 'KANTO STARTERS',
    description: 'Bulbasaur, Charmander, Squirtle và các bản tiến hoá ex. Túi nhẹ nhàng cho người mới bắt đầu sưu tầm.',
    price: 19000,
    total: 1200,
    max: 10,
    status: 'INACTIVE',
    featured: 0,
    cards: [
      ['Bulbasaur', 'COMMON', 1, 2200, null],
      ['Charmander', 'COMMON', 4, 2200, null],
      ['Squirtle', 'COMMON', 7, 2200, null],
      ['Bulbasaur — Illustration Rare', 'RARE', 166, 900, 80],
      ['Charmander — Illustration Rare', 'RARE', 168, 900, 80],
      ['Squirtle — Illustration Rare', 'RARE', 170, 900, 80],
      ['Charizard ex', 'EPIC', 6, 420, 30],
      ['Blastoise ex', 'EPIC', 9, 230, 20],
      ['Blastoise ex — Special Illustration Rare', 'SECRET', 200, 50, 3],
    ],
  },
  {
    id: 'seed_pack_vault',
    slug: 'vca-vault-premium',
    name: 'VCA Vault — Hộp bí mật cao cấp',
    label: 'SẮP RA MẮT',
    description: 'Bản nháp để thử màn quản trị: thẻ chưa có ảnh sẽ hiện mặt sau thẻ VCA.',
    price: 99000,
    total: 200,
    max: 5,
    status: 'DRAFT',
    featured: 0,
    cards: [
      ['Thẻ PSA 9 ngẫu nhiên', 'RARE', null, 700, 120],
      ['Thẻ PSA 10 ngẫu nhiên', 'EPIC', null, 250, 60],
      ['Mew ex Gold — Hyper Rare', 'SECRET', 205, 50, 2],
    ],
  },
];

const packState = {};
PACKS.forEach((p, pi) => {
  upsert('mystery_packs', {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    label: p.label,
    price: p.price,
    total_stock: p.total,
    remaining_stock: p.total,
    opened_count: 0,
    max_per_open: p.max,
    // Pulls may only be written against an ACTIVE pack (DB trigger); the real status is set after the history.
    status: 'ACTIVE',
    is_featured: p.featured,
    sort_order: pi,
    created_by: null,
    created_at: ago(30 - pi),
  });
  const cards = p.cards.map(([name, rarity, img, weight, qty], ci) => {
    const cid = `${p.id}_c${String(ci + 1).padStart(2, '0')}`;
    upsert('mystery_pack_cards', {
      id: cid,
      pack_id: p.id,
      name,
      rarity,
      image_url: img ? IMG(img) : null,
      weight,
      quantity: qty,
      remaining_quantity: qty,
      status: 'ACTIVE',
      sort_order: ci,
      created_at: ago(30 - pi),
    });
    return { id: cid, name, rarity, image: img ? IMG(img) : null, weight, remaining: qty };
  });
  packState[p.id] = { ...p, cards, remaining: p.total, opened: 0 };
});

/* ── ledger simulation ───────────────────────────────────────────────────── */
const ledger = (user, type, amount, refType, refId, description, at, actor = null) => {
  balance[user] += amount;
  if (balance[user] < 0) throw new Error(`Số dư âm cho ${user} tại ${type}`);
  const txId = id('wtx');
  sql.push(
    `INSERT INTO wallet_transactions (id, user_id, type, amount, balance_after, status, ref_type, ref_id, description, actor_id, created_at) VALUES (${[
      q(txId), q(uid[user]), q(type), q(amount), q(balance[user]), q('APPROVED'), q(refType), q(refId), q(description),
    ].join(', ')}, ${actor ? ADMIN : 'NULL'}, ${q(at)});`,
  );
  return txId;
};

let topupNo = 0;
const topup = (user, amount, status, at, extra = {}) => {
  const tid = id('topup');
  const code = `NAPSEED${String(++topupNo).padStart(3, '0')}`;
  const reviewed = status === 'APPROVED' || status === 'REJECTED';
  sql.push(
    `INSERT INTO wallet_topups (id, code, transfer_content, user_id, payment_account_id, amount, status, source, customer_note, customer_confirmed_at, reviewed_by, reviewed_at, reject_reason, sepay_transaction_id, received_amount, created_at, updated_at) VALUES (${[
      q(tid), q(code), q(`VCA ${code}`), q(uid[user]),
    ].join(', ')}, (SELECT id FROM payment_accounts WHERE deleted_at IS NULL ORDER BY is_default DESC LIMIT 1), ${[
      q(amount), q(status), q(extra.source ?? 'MANUAL'), q(extra.note ?? null),
      q(status === 'PENDING' ? null : at + 300),
    ].join(', ')}, ${reviewed && (extra.source ?? 'MANUAL') === 'MANUAL' ? ADMIN : 'NULL'}, ${[
      q(reviewed ? at + 1800 : null), q(extra.reason ?? null), q(extra.sepayId ?? null), q(status === 'APPROVED' ? amount : null), q(at), q(at + 1800),
    ].join(', ')});`,
  );
  if (status === 'APPROVED') ledger(user, 'TOPUP', amount, 'wallet_topup', tid, `Nạp ví ${code}`, at + 1800, (extra.source ?? 'MANUAL') === 'MANUAL');
  return tid;
};

/** Weighted draw with a fixed seed so every run produces the same history. */
let r = 20261224;
const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
const owned = {}; // user → [{id, ...}]
const open = (user, packId, n, at) => {
  const p = packState[packId];
  const batch = id('batch');
  const txId = ledger(user, 'PACK_OPEN', -p.price * n, 'mystery_pull_batch', batch, `Mở ${n} túi ${p.name}`, at);
  for (let k = 0; k < n; k++) {
    const pool = p.cards.filter((c) => c.weight > 0 && (c.remaining === null || c.remaining > 0));
    const total = pool.reduce((s, c) => s + c.weight, 0);
    let roll = rand() * total;
    const card = pool.find((c) => (roll -= c.weight) < 0) ?? pool[pool.length - 1];
    if (card.remaining !== null) card.remaining -= 1;
    const pullId = id('pull');
    insert('mystery_pulls', {
      id: pullId,
      batch_id: batch,
      user_id: uid[user],
      pack_id: packId,
      pack_card_id: card.id,
      price_paid: p.price,
      card_name: card.name,
      card_rarity: card.rarity,
      card_image_url: card.image,
      rate_bps: Math.round((card.weight / total) * 10000),
      wallet_transaction_id: txId,
      created_at: at + k,
    });
    const ucId = id('uc');
    insert('user_mystery_cards', {
      id: ucId,
      user_id: uid[user],
      pull_id: pullId,
      pack_id: packId,
      pack_card_id: card.id,
      card_name: card.name,
      card_rarity: card.rarity,
      card_image_url: card.image,
      status: 'OWNED',
      created_at: at + k,
    });
    (owned[user] ??= []).push({ id: ucId, name: card.name, rarity: card.rarity, image: card.image });
  }
  p.remaining -= n;
  p.opened += n;
};

let reqNo = 0;
const FEE = 30000;
/** Cards are inserted OWNED, linked, then moved to their final status (the trigger checks OWNED). */
const deliver = (user, count, status, at, extra = {}) => {
  const u = USERS.find((x) => x.key === user);
  const cards = (owned[user] ?? []).splice(0, count);
  if (cards.length < count) throw new Error(`${user} không đủ thẻ để giao`);
  const rid = id('dlv');
  const no = `VCA-DLV-${String(++reqNo).padStart(4, '0')}`;
  const ts = (h) => at + h * 3600;
  insert('delivery_requests', {
    id: rid,
    request_no: no,
    user_id: uid[user],
    recipient_name: u.name,
    recipient_phone: u.phone,
    address: u.addr,
    customer_note: extra.note ?? null,
    shipping_fee: FEE,
    status,
    carrier: extra.carrier ?? null,
    tracking_code: extra.tracking ?? null,
    admin_note: extra.adminNote ?? null,
    cancelled_reason: status === 'CANCELLED' ? extra.reason ?? 'Khách đổi ý' : null,
    shipped_at: ['SHIPPED', 'DELIVERED'].includes(status) ? ts(30) : null,
    delivered_at: status === 'DELIVERED' ? ts(80) : null,
    cancelled_at: status === 'CANCELLED' ? ts(5) : null,
    created_at: at,
    updated_at: ts(status === 'PENDING' ? 0 : 6),
  });
  for (const c of cards) {
    insert('delivery_request_items', {
      id: id('dli'),
      request_id: rid,
      user_card_id: c.id,
      card_name: c.name,
      card_rarity: c.rarity,
      card_image_url: c.image,
      created_at: at,
    });
  }
  ledger(user, 'DELIVERY_FEE', -FEE, 'delivery_request', rid, `Phí giao thẻ ${no}`, at);
  const final = status === 'CANCELLED' ? 'OWNED' : status === 'DELIVERED' ? 'DELIVERED' : 'IN_DELIVERY';
  sql.push(
    `UPDATE user_mystery_cards SET status = ${q(final)}, delivery_request_id = ${final === 'OWNED' ? 'NULL' : q(rid)}, updated_at = ${q(at)} WHERE id IN (${cards.map((c) => q(c.id)).join(', ')});`,
  );
  if (status === 'CANCELLED') {
    ledger(user, 'REFUND', FEE, 'delivery_request', rid, `Hoàn phí giao ${no}`, ts(5), true);
    owned[user].push(...cards);
  }
  return rid;
};

const notify = (user, title, body, at, refId = null) =>
  insert('notifications', { id: id('ntf'), user_id: uid[user], type: 'delivery', ref_type: refId ? 'delivery_request' : null, ref_id: refId, title, body, created_at: at });

/* ── story per user ──────────────────────────────────────────────────────── */
// Minh Anh — collector
topup('minh', 2000000, 'APPROVED', ago(28));
open('minh', 'seed_pack_xmas', 10, ago(27));
open('minh', 'seed_pack_xmas', 10, ago(20));
open('minh', 'seed_pack_starter', 5, ago(18));
deliver('minh', 3, 'DELIVERED', ago(16), { carrier: 'GHN', tracking: 'GHN8820147731', adminNote: 'Bọc sleeve + toploader' });
topup('minh', 1000000, 'APPROVED', ago(12));
open('minh', 'seed_pack_xmas', 10, ago(11));
const minhShip = deliver('minh', 2, 'SHIPPED', ago(4), { carrier: 'GHTK', tracking: 'S21.HCM.880145', note: 'Giao giờ hành chính giúp mình' });
notify('minh', 'Đơn giao thẻ đang trên đường', 'Đơn VCA-DLV-0002 đã được bàn giao cho GHTK, mã vận đơn S21.HCM.880145.', ago(3), minhShip);

// Quốc Bảo — pending delivery + top-up awaiting review
topup('bao', 500000, 'APPROVED', ago(15));
open('bao', 'seed_pack_xmas', 5, ago(14));
open('bao', 'seed_pack_starter', 5, ago(9));
deliver('bao', 2, 'PENDING', ago(1), { note: 'Gọi trước khi giao' });
topup('bao', 300000, 'AWAITING_VERIFY', ago(0, 3), { note: 'Đã chuyển khoản lúc 9h sáng' });

// Thu Hà — no balance yet
topup('ha', 200000, 'PENDING', ago(0, 1));
topup('ha', 100000, 'REJECTED', ago(6), { reason: 'Không tìm thấy giao dịch khớp nội dung chuyển khoản' });

// Gia Huy — VietQR, cancelled + refunded, packing, confirmed
topup('huy', 1000000, 'APPROVED', ago(22));
open('huy', 'seed_pack_xmas', 10, ago(21));
open('huy', 'seed_pack_starter', 10, ago(17));
deliver('huy', 2, 'CANCELLED', ago(13), { reason: 'Khách muốn gom thêm thẻ rồi giao một lần' });
deliver('huy', 3, 'PACKING', ago(2));
deliver('huy', 1, 'CONFIRMED', ago(1));
open('huy', 'seed_pack_xmas', 5, ago(0, 5));

// Khánh Linh — light player
topup('linh', 300000, 'APPROVED', ago(8));
open('linh', 'seed_pack_xmas', 1, ago(7));
open('linh', 'seed_pack_xmas', 1, ago(5));
open('linh', 'seed_pack_starter', 5, ago(2));
topup('linh', 150000, 'CANCELLED', ago(3));

// Club members — a few single packs in the last quarter hour
CLUB.forEach(([key], i) => {
  topup(key, 200000, 'APPROVED', ago(1 + (i % 4)));
  open(key, i % 3 === 2 ? 'seed_pack_starter' : 'seed_pack_xmas', 1, NOW - Math.round((1.5 + i * 1.3) * 60));
});

/* ── final pack + card counters, balances ────────────────────────────────── */
for (const p of Object.values(packState)) {
  sql.push(`UPDATE mystery_packs SET remaining_stock = ${p.remaining}, opened_count = ${p.opened} WHERE id = ${q(p.id)};`);
  for (const c of p.cards) {
    if (c.remaining !== null) sql.push(`UPDATE mystery_pack_cards SET remaining_quantity = ${c.remaining} WHERE id = ${q(c.id)};`);
  }
}
// Only one featured pack on the homepage.
sql.push("UPDATE mystery_packs SET is_featured = 0 WHERE id <> 'seed_pack_xmas' AND is_featured = 1;");
for (const u of USERS) sql.push(`UPDATE users SET wallet_balance = ${balance[u.key]} WHERE id = ${q(uid[u.key])};`);

// Pack history is written: put each pack in its real status (only one pack is on sale at a time).
PACKS.forEach((p) => sql.push(`UPDATE mystery_packs SET status = ${q(p.status)} WHERE id = ${q(p.id)};`));

/* ── shop orders ─────────────────────────────────────────────────────────── */
// Products come from the catalog (seed-store / admin); an order is skipped when its product is missing.
const PRODUCTS = {
  charizard: ['prd_charizard_151_sar', 'Charizard ex #201/165 — Pokémon 151 Special Illustration Rare (PSA 10)', 8900000],
  umbreon: ['prd_umbreon_vmax_alt', 'Umbreon VMAX #215/203 — Evolving Skies Alternate Art (PSA 10)', 28500000],
  pikachu: ['prd_pikachu_van_gogh', 'Pikachu with Grey Felt Hat #085 — Bảo tàng Van Gogh Promo (PSA 10)', 7200000],
  vault: ['prd_mystery_vault_gold', 'CardVault Gold Mystery Bag — Đảm bảo 1 Thẻ Graded PSA 9–10', 1950000],
  box151: ['prd_sv2a_151_box_jp', 'Booster Box Pokémon Card 151 (SV2a) — Tiếng Nhật Nguyên Seal', 2650000],
  acrylic: ['prd_acrylic_slab_case', 'Hộp Acrylic Nam Châm Chống UV Cho Slab PSA / CardVault', 290000],
};
const FLOW = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED'];
// [user, items [[product, qty]], final status, payment method, payment status, days ago, extra]
const ORDERS = [
  ['minh', [['charizard', 1], ['acrylic', 2]], 'DELIVERED', 'bank_transfer', 'PAID', 26, { tracking: 'GHN8821037VN' }],
  ['bao', [['box151', 1]], 'DELIVERED', 'cod', 'PAID', 21, { tracking: 'SPX0451922VN' }],
  ['huy', [['umbreon', 1]], 'SHIPPED', 'bank_transfer', 'PAID', 6, { tracking: 'GHN8830514VN' }],
  ['linh', [['vault', 2], ['acrylic', 1]], 'PACKING', 'bank_transfer', 'PAID', 3, {}],
  ['ha', [['pikachu', 1]], 'CONFIRMED', 'cod', 'UNPAID', 2, {}],
  ['minh', [['box151', 2]], 'PENDING', 'bank_transfer', 'AWAITING_VERIFY', 0.4, {}],
  ['bao', [['vault', 1]], 'PENDING', 'cod', 'UNPAID', 0.15, { note: 'Giao giờ hành chính giúp mình' }],
  ['huy', [['acrylic', 4]], 'CANCELLED', 'cod', 'UNPAID', 12, { reason: 'Khách đổi ý, đặt nhầm số lượng' }],
  ['linh', [['charizard', 1]], 'RETURNED', 'bank_transfer', 'REFUNDED', 18, { tracking: 'GHN8790023VN', reason: 'Slab nứt góc khi nhận, đã hoàn tiền' }],
  ['ha', [['vault', 1], ['box151', 1]], 'DELIVERED', 'cash', 'PAID', 9, {}],
];
const userInfo = Object.fromEntries(USERS.map((u) => [u.key, u]));
ORDERS.forEach(([user, items, status, method, payStatus, days, extra], i) => {
  const u = userInfo[user];
  const oid = `seed_order_${String(i + 1).padStart(2, '0')}`;
  const created = Math.floor(NOW - days * DAY);
  const subtotal = items.reduce((t, [k, n]) => t + PRODUCTS[k][2] * n, 0);
  const shipping = subtotal >= 2000000 ? 0 : 30000;
  const d = new Date(created * 1000);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const paid = payStatus === 'PAID' || payStatus === 'REFUNDED';
  insert('orders', {
    id: oid,
    order_number: `CV-${ymd}-${String(81000 + i * 137).padStart(5, '0')}`,
    user_id: uid[user],
    customer_name: u.name,
    customer_email: u.email,
    customer_phone: u.phone,
    address: u.addr,
    note: extra.note ?? null,
    subtotal,
    discount: 0,
    shipping,
    total: subtotal + shipping,
    status,
    payment_method: method,
    payment_status: payStatus,
    paid_at: paid ? created + 3600 : null,
    payment_verified_at: paid && method === 'bank_transfer' ? created + 3600 : null,
    tracking_code: extra.tracking ?? null,
    cancelled_reason: status === 'CANCELLED' ? extra.reason : null,
    cancelled_at: status === 'CANCELLED' ? created + 7200 : null,
    created_at: created,
  });
  items.forEach(([k, n], j) => {
    const [pid, name, price] = PRODUCTS[k];
    sql.push(
      `INSERT INTO order_items (id, order_id, product_id, product_name, price, quantity, snapshot_price) SELECT ${q(`${oid}_i${j + 1}`)}, ${q(oid)}, id, ${q(name)}, ${price}, ${n}, ${price} FROM products WHERE id = ${q(pid)};`,
    );
  });
  // Timeline: created, then one step per status change, spread over the order's age.
  const steps = status === 'CANCELLED' ? ['CANCELLED'] : status === 'RETURNED' ? [...FLOW.slice(1), 'RETURNED'] : FLOW.slice(1, FLOW.indexOf(status) + 1);
  const span = Math.max(1800, Math.floor((NOW - created) * 0.8));
  sql.push(`INSERT INTO order_events (id, order_id, event_type, to_status, note, actor_id, created_at) VALUES (${q(`${oid}_e0`)}, ${q(oid)}, 'created', 'PENDING', 'Khách đặt hàng trên web', NULL, ${created});`);
  let prev = 'PENDING';
  steps.forEach((st, k) => {
    const at = created + Math.floor((span * (k + 1)) / (steps.length + 1));
    const type = st === 'CANCELLED' ? 'cancelled' : 'status_changed';
    const note = st === 'CANCELLED' || st === 'RETURNED' ? extra.reason : null;
    sql.push(
      `INSERT INTO order_events (id, order_id, event_type, from_status, to_status, note, actor_id, created_at) VALUES (${q(`${oid}_e${k + 1}`)}, ${q(oid)}, ${q(type)}, ${q(prev)}, ${q(st)}, ${q(note)}, ${ADMIN}, ${at});`,
    );
    prev = st;
  });
});

/* ── blog + testimonials ─────────────────────────────────────────────────── */
const POSTS = [
  {
    slug: 'cach-doc-ty-le-tui-mu-vca',
    title: 'Đọc tỷ lệ túi mù thế nào cho đúng?',
    category: 'GUIDE',
    cover: IMG(199),
    excerpt: 'Tỷ lệ 0,2% nghĩa là gì, vì sao nó thay đổi khi một thẻ hết hàng, và cách VCA lưu tỷ lệ kèm từng lượt mở.',
    body: '<p>Mỗi thẻ trong túi có một <strong>trọng số</strong>. Tỷ lệ bạn thấy bằng trọng số của thẻ chia cho tổng trọng số các thẻ còn lại.</p><h2>Khi một thẻ hết</h2><p>Thẻ hết hàng sẽ rời khỏi vòng quay, nên tỷ lệ các thẻ còn lại tăng nhẹ. Trang chủ luôn hiển thị con số mới nhất.</p><h2>Tra cứu lại</h2><p>Trong mục Lịch sử quay, mỗi lượt mở ghi lại tỷ lệ tại đúng thời điểm đó.</p>',
  },
  {
    slug: 'bao-quan-the-sau-khi-nhan',
    title: 'Bảo quản thẻ ngay sau khi nhận hàng',
    category: 'GUIDE',
    cover: IMG(173),
    excerpt: 'Sleeve, toploader hay one-touch? Hướng dẫn nhanh để lá bài giữ nguyên tình trạng khi về tay bạn.',
    body: '<p>Thẻ giao từ VCA đã được bọc sleeve và toploader. Khi mở gói, hãy thao tác trên mặt phẳng sạch và khô.</p><ul><li>Không rút thẻ khỏi sleeve nếu không cần.</li><li>Tránh ánh nắng trực tiếp và độ ẩm cao.</li><li>Thẻ giá trị cao nên cân nhắc gửi thẩm định.</li></ul>',
  },
  {
    slug: 'top-the-151-dang-san-nhat',
    title: '5 lá 151 được săn nhiều nhất mùa lễ hội',
    category: 'MARKET_ANALYSIS',
    cover: IMG(198),
    excerpt: 'Charizard ex SIR vẫn dẫn đầu, nhưng Venusaur và Blastoise SIR đang thu hẹp khoảng cách.',
    body: '<p>Set 151 tiếp tục là lựa chọn quen thuộc của người sưu tầm Việt Nam. Dưới đây là năm lá được hỏi mua nhiều nhất tại VCA trong tháng.</p><ol><li>Charizard ex — Special Illustration Rare</li><li>Venusaur ex — Special Illustration Rare</li><li>Blastoise ex — Special Illustration Rare</li><li>Mew ex</li><li>Pikachu — Illustration Rare</li></ol>',
  },
  {
    slug: 'vca-mo-ban-kanto-holiday',
    title: 'VCA mở bán túi mù Kanto Holiday',
    category: 'NEWS',
    cover: IMG(151),
    excerpt: 'Combo Giáng sinh với 15 lá, trong đó có 2 bản Charizard ex SIR. Số lượng có hạn.',
    body: '<p>Túi mù <strong>Kanto Holiday</strong> chính thức lên kệ với 600 túi. Toàn bộ tỷ lệ được công khai trên trang chủ.</p>',
  },
];
POSTS.forEach((p, i) =>
  insert('posts', {
    id: `seed_post_${i + 1}`,
    title: p.title,
    slug: p.slug,
    excerpt: p.excerpt,
    content: p.body,
    cover_image: p.cover,
    category: p.category,
    status: 'PUBLISHED',
    published_at: ago(10 - i * 2),
    seo_title: p.title,
    seo_description: p.excerpt,
    view_count: 120 + i * 37,
    created_at: ago(10 - i * 2),
  }),
);
[
  ['Hoàng Nam', 'Nhà sưu tầm, TP.HCM', 'Mở 10 túi trúng Mew ex, đặt giao hôm thứ Hai thì thứ Tư đã cầm thẻ. Thẻ bọc kỹ, đúng tình trạng.'],
  ['Mai Phương', 'Người chơi mới', 'Thích nhất là xem được tỷ lệ từng lá trước khi mở. Không có cảm giác bị "giấu bài".'],
  ['Đức Thịnh', 'Collector 151', 'Lịch sử quay ghi rõ thời gian và tỷ lệ từng lượt, tra lại rất tiện.'],
  ['Bảo Ngọc', 'Hà Nội', 'Nạp ví nhanh, admin duyệt trong vài phút. Hỗ trợ qua Zalo nhiệt tình.'],
].forEach(([name, role, content], i) =>
  insert('testimonials', { id: `seed_tst_${i + 1}`, name, role, content, rating: 5, sort_order: i, is_visible: 1, created_at: ago(9 - i) }),
);

/* ── run ─────────────────────────────────────────────────────────────────── */
const dir = mkdtempSync(join(tmpdir(), 'vca-seed-'));
const run = (name, statements) => {
  const file = join(dir, `${name}.sql`);
  writeFileSync(file, statements.join('\n'), 'utf8');
  try {
    execSync(`npx wrangler d1 execute DB ${TARGET} --file="${file}"`, { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (err) {
    const detail = /ERROR.*?\[0m\s*\S*?(\S[^\n]*)/.exec(err.stderr?.toString() ?? '')?.[1] ?? err.message;
    throw new Error(`bước "${name}": ${detail.replace(/\x1b\[[0-9;]*m/g, '')}`);
  }
};
try {
  // E2E users are removed separately: if some other table still points at them, the seed itself still goes through.
  run('cleanup', cleanup);
  try {
    run('cleanup-users', [`DELETE FROM users WHERE email LIKE '%e2e%@example.test';`]);
  } catch {
    console.warn('! Không xoá được tài khoản E2E (còn dữ liệu khác tham chiếu) — bỏ qua.');
  }
  run('seed', sql);
} catch (err) {
  console.error('Seed thất bại:', err.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (!process.exitCode) {
  const pulls = Object.values(packState).reduce((s, p) => s + p.opened, 0);
  console.log(`✔ Seed xong: ${USERS.length} khách, ${PACKS.length} túi mù, ${pulls} lượt mở, ${reqNo} đơn giao, ${topupNo} lệnh nạp, ${POSTS.length} bài viết.`);
  console.log(`  Mật khẩu chung: ${PASSWORD}`);
  for (const u of USERS) console.log(`  ${u.email.padEnd(22)} số dư ${balance[u.key].toLocaleString('vi-VN')} ₫`);
}

// Test accounts get a 1.000.000.000 ₫ wallet (via a ledger ADJUSTMENT) so every flow can be tried freely.
if (!process.exitCode && !process.argv.includes('--no-balance')) {
  try {
    execSync('node scripts/grant-balance.mjs', { stdio: 'inherit' });
  } catch {
    console.warn('! Không cộng được số dư test 1 tỷ — chạy lại: npm run grant:balance');
  }
}
