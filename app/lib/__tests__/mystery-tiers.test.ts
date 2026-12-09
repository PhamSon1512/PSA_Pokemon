import { describe, expect, it } from 'vitest';
import {
  computeRates,
  findTier,
  MAX_TIER_PULLS,
  normalizeTiers,
  oddsByRarity,
  packsToDeactivate,
  perPullPrice,
  savingPct,
  splitPrice,
  tierPriceRange,
  validateTiers,
} from '~/lib/mystery';

describe('validateTiers', () => {
  it('accepts a single 1-pull tier', () => {
    const r = validateTiers([{ pulls: 1, price: 39000 }]);
    expect(r.ok).toBe(true);
    expect(r.tiers).toEqual([{ pulls: 1, price: 39000 }]);
  });

  it('sorts tiers by pull count', () => {
    const r = validateTiers([
      { pulls: 10, price: 350000 },
      { pulls: 1, price: 39000 },
      { pulls: 5, price: 185000 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.tiers.map((t) => t.pulls)).toEqual([1, 5, 10]);
  });

  it('requires a 1-pull tier', () => {
    const r = validateTiers([{ pulls: 5, price: 185000 }]);
    expect(r.ok).toBe(false);
    expect(r.formError).toMatch(/1 lượt/);
  });

  it('rejects empty list', () => {
    expect(validateTiers([]).ok).toBe(false);
  });

  it('flags duplicate pull counts on the duplicated row', () => {
    const r = validateTiers([
      { pulls: 1, price: 39000 },
      { pulls: 5, price: 185000 },
      { pulls: 5, price: 180000 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.rows[2].pulls).toMatch(/Trùng/);
    expect(r.rows[1].pulls).toBeUndefined();
  });

  it('flags invalid pulls and price per row', () => {
    const r = validateTiers([
      { pulls: 1, price: 0 },
      { pulls: MAX_TIER_PULLS + 1, price: 10 },
      { pulls: 2.5, price: 10 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.rows[0].price).toBeTruthy();
    expect(r.rows[1].pulls).toBeTruthy();
    expect(r.rows[2].pulls).toBeTruthy();
  });

  it('warns (does not block) when a bundle costs more than buying singles', () => {
    const r = validateTiers([
      { pulls: 1, price: 10000 },
      { pulls: 5, price: 60000 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.warnings[1]).toMatch(/lẻ/);
  });
});

describe('price math', () => {
  it('per-pull price rounds to whole đồng', () => {
    expect(perPullPrice({ pulls: 3, price: 100000 })).toBe(33333);
  });

  it('saving vs single price', () => {
    expect(savingPct({ pulls: 10, price: 350000 }, 39000)).toBeCloseTo(10.26, 1);
    expect(savingPct({ pulls: 1, price: 39000 }, 39000)).toBe(0);
    expect(savingPct({ pulls: 5, price: 250000 }, 39000)).toBeLessThan(0);
    expect(savingPct({ pulls: 5, price: 100 }, 0)).toBe(0);
  });

  it('splitPrice spreads the tier price over pulls and sums exactly', () => {
    const parts = splitPrice(100000, 3);
    expect(parts.reduce((s, n) => s + n, 0)).toBe(100000);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    expect(splitPrice(350000, 10)).toEqual(Array(10).fill(35000));
  });

  it('findTier matches the exact pull count only', () => {
    const tiers = [
      { pulls: 1, price: 1 },
      { pulls: 5, price: 4 },
    ];
    expect(findTier(tiers, 5)?.price).toBe(4);
    expect(findTier(tiers, 3)).toBeUndefined();
  });

  it('tierPriceRange returns cheapest and most expensive bundle', () => {
    expect(
      tierPriceRange([
        { pulls: 1, price: 39000 },
        { pulls: 10, price: 350000 },
      ]),
    ).toEqual({ min: 39000, max: 350000, count: 2 });
  });
});

describe('normalizeTiers', () => {
  it('uses stored tiers when valid', () => {
    expect(normalizeTiers('[{"pulls":5,"price":100},{"pulls":1,"price":30}]', 30, 10)).toEqual([
      { pulls: 1, price: 30 },
      { pulls: 5, price: 100 },
    ]);
    expect(normalizeTiers([{ pulls: 1, price: 30 }], 30, 10)).toEqual([{ pulls: 1, price: 30 }]);
  });

  it('derives ×1/×5/×10 at price × n for legacy packs', () => {
    expect(normalizeTiers(null, 1000, 10)).toEqual([
      { pulls: 1, price: 1000 },
      { pulls: 5, price: 5000 },
      { pulls: 10, price: 10000 },
    ]);
    expect(normalizeTiers(null, 1000, 5)).toEqual([
      { pulls: 1, price: 1000 },
      { pulls: 5, price: 5000 },
    ]);
  });

  it('falls back to legacy on garbage', () => {
    expect(normalizeTiers('not json', 1000, 1)).toEqual([{ pulls: 1, price: 1000 }]);
    expect(normalizeTiers([{ pulls: 5, price: 10 }], 1000, 1)).toEqual([{ pulls: 1, price: 1000 }]);
  });
});

describe('packsToDeactivate (only one pack on sale)', () => {
  const packs = [
    { id: 'a', status: 'ACTIVE', deletedAt: null },
    { id: 'b', status: 'DRAFT', deletedAt: null },
    { id: 'c', status: 'ACTIVE', deletedAt: null },
    { id: 'd', status: 'ACTIVE', deletedAt: new Date() },
  ];
  it('returns every other live active pack', () => {
    expect(packsToDeactivate(packs, 'b')).toEqual(['a', 'c']);
  });
  it('never returns the target itself', () => {
    expect(packsToDeactivate(packs, 'a')).toEqual(['c']);
  });
  it('is empty when nothing else is on sale', () => {
    expect(packsToDeactivate([{ id: 'x', status: 'INACTIVE', deletedAt: null }], 'x')).toEqual([]);
  });
});

describe('computeRates / oddsByRarity (single source of truth)', () => {
  const cards = [
    { id: '1', rarity: 'COMMON', weight: 70, status: 'ACTIVE', remainingQuantity: null },
    { id: '2', rarity: 'COMMON', weight: 20, status: 'ACTIVE', remainingQuantity: 3 },
    { id: '3', rarity: 'RARE', weight: 10, status: 'ACTIVE', remainingQuantity: null },
    { id: '4', rarity: 'SECRET', weight: 50, status: 'INACTIVE', remainingQuantity: null },
    { id: '5', rarity: 'EPIC', weight: 50, status: 'ACTIVE', remainingQuantity: 0 },
  ];
  it('only drawable cards share the 100%', () => {
    const r = computeRates(cards);
    expect(r.total).toBe(100);
    expect(r.cards.find((c) => c.id === '1')?.ratePct).toBe(70);
    expect(r.cards.find((c) => c.id === '4')?.ratePct).toBe(0);
    expect(r.cards.find((c) => c.id === '5')?.drawable).toBe(false);
    expect(r.cards.find((c) => c.id === '3')?.rateBps).toBe(1000);
  });
  it('groups by rarity with the same numbers', () => {
    const g = oddsByRarity(cards);
    expect(g.find((x) => x.rarity === 'COMMON')?.pct).toBe(90);
    expect(g.find((x) => x.rarity === 'RARE')?.pct).toBe(10);
    expect(g.some((x) => x.rarity === 'SECRET')).toBe(false);
    expect(g.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100);
  });
});
