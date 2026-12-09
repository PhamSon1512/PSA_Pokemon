import { describe, expect, it } from 'vitest';
import {
  bucketIndexForDay,
  buildBuckets,
  parsePeriod,
  pctChange,
  periodRange,
  vnDayKey,
} from '~/components/admin/dashboard/period';

describe('dashboard period', () => {
  it('parses only 7/30/90, defaults to 30', () => {
    expect(parsePeriod('7')).toBe(7);
    expect(parsePeriod('90')).toBe(90);
    expect(parsePeriod('15')).toBe(30);
    expect(parsePeriod(null)).toBe(30);
  });

  it('aligns to Vietnam midnight and builds the previous period', () => {
    // 2026-12-09 01:00 VN = 2026-12-08 18:00 UTC
    const r = periodRange(7, new Date('2026-12-08T18:00:00Z'));
    expect(vnDayKey(r.start)).toBe('2026-12-03');
    expect(vnDayKey(r.end)).toBe('2026-12-10');
    expect(r.end - r.start).toBe(7 * 86400);
    expect(r.prevEnd).toBe(r.start);
    expect(r.start - r.prevStart).toBe(7 * 86400);
  });

  it('daily buckets for 7/30, weekly for 90', () => {
    const now = new Date('2026-12-09T05:00:00Z');
    expect(buildBuckets(periodRange(7, now))).toHaveLength(7);
    expect(buildBuckets(periodRange(30, now))).toHaveLength(30);
    const w = buildBuckets(periodRange(90, now));
    expect(w).toHaveLength(13);
    expect(w[0].title.startsWith('Tuần')).toBe(true);
    expect(bucketIndexForDay(w, vnDayKey(periodRange(90, now).start))).toBe(0);
    expect(bucketIndexForDay(w, '2026-12-09')).toBe(12);
    expect(bucketIndexForDay(w, '2020-01-01')).toBe(-1);
  });

  it('percent change', () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(0, 0)).toBe(0);
    expect(pctChange(10, 0)).toBeNull();
    expect(pctChange(50, 100)).toBe(-50);
  });
});
