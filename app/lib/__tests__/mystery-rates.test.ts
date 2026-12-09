import { describe, expect, it } from 'vitest';
import { autoRates, bpsToPctText, FULL_BPS, parsePctToBps, sharesToBps, suggestRates } from '../mystery';

const card = (id: string, rarity: string, quantity: number | null, status = 'ACTIVE') => ({
  id,
  rarity,
  quantity,
  remainingQuantity: quantity,
  status,
});
const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);

describe('rates in %', () => {
  it('splits by copies: 10 of 100 cards = 10%', () => {
    const r = suggestRates([card('a', 'COMMON', 90), card('b', 'SECRET', 10)], 'quantity');
    expect(r).toEqual({ a: 9000, b: 1000 });
  });

  it('always adds up to exactly 100%', () => {
    expect(sum(sharesToBps({ a: 1, b: 1, c: 1 }))).toBe(FULL_BPS);
    expect(sum(suggestRates([card('a', 'COMMON', null), card('b', 'RARE', null), card('c', 'RARE', null)], 'rarity'))).toBe(
      FULL_BPS,
    );
  });

  it('auto uses rarity when a card has no count, and skips inactive cards', () => {
    const r = autoRates([card('a', 'COMMON', 5), card('b', 'SECRET', null), card('c', 'EPIC', 3, 'INACTIVE')]);
    expect(r.c).toBeUndefined();
    expect(r.a).toBeGreaterThan(r.b);
    expect(sum(r)).toBe(FULL_BPS);
  });

  it('parses admin input', () => {
    expect(parsePctToBps('12,5')).toBe(1250);
    expect(parsePctToBps('100')).toBe(10000);
    expect(parsePctToBps('100.01')).toBeNull();
    expect(parsePctToBps('abc')).toBeNull();
    expect(bpsToPctText(1250)).toBe('12,50');
  });
});
