/**
 * Period maths for the admin dashboard, shared by server (queries) and client (labels).
 * All day boundaries are Vietnam time (UTC+7), timestamps are unix seconds.
 */
export const DASHBOARD_PERIODS = [7, 30, 90] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export const VN_OFFSET_SEC = 7 * 3600;
const DAY = 86400;

export function parsePeriod(value: string | null | undefined): DashboardPeriod {
  const n = Number(value);
  return (DASHBOARD_PERIODS as readonly number[]).includes(n) ? (n as DashboardPeriod) : 30;
}

export type PeriodRange = {
  days: number;
  /** Inclusive start of the current period (unix seconds). */
  start: number;
  /** Exclusive end of the current period (start of tomorrow, VN). */
  end: number;
  prevStart: number;
  prevEnd: number;
};

export function periodRange(days: number, now: Date = new Date()): PeriodRange {
  const nowSec = Math.floor(now.getTime() / 1000);
  const todayStart = Math.floor((nowSec + VN_OFFSET_SEC) / DAY) * DAY - VN_OFFSET_SEC;
  const start = todayStart - (days - 1) * DAY;
  const end = todayStart + DAY;
  return { days, start, end, prevStart: start - days * DAY, prevEnd: start };
}

/** "YYYY-MM-DD" of a unix-second timestamp in VN time — same as SQLite date(ts + 25200, 'unixepoch'). */
export function vnDayKey(sec: number): string {
  return new Date((sec + VN_OFFSET_SEC) * 1000).toISOString().slice(0, 10);
}

function ddmm(sec: number): string {
  const d = new Date((sec + VN_OFFSET_SEC) * 1000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export type Bucket = { key: string; label: string; title: string; from: number; to: number };

/** Daily buckets up to 31 days, weekly (7-day) buckets beyond, oldest first. */
export function buildBuckets(range: PeriodRange): Bucket[] {
  const size = range.days > 31 ? 7 * DAY : DAY;
  const out: Bucket[] = [];
  for (let from = range.start; from < range.end; from += size) {
    const to = Math.min(from + size, range.end);
    const label = ddmm(from);
    out.push({
      key: vnDayKey(from),
      label,
      title: size === DAY ? `Ngày ${label}` : `Tuần ${label} – ${ddmm(to - DAY)}`,
      from,
      to,
    });
  }
  return out;
}

/** Index of the bucket that holds VN day `dayKey`, or -1 when outside the period. */
export function bucketIndexForDay(buckets: Bucket[], dayKey: string): number {
  const sec = Date.parse(`${dayKey}T00:00:00Z`) / 1000 - VN_OFFSET_SEC;
  return buckets.findIndex((b) => sec >= b.from && sec < b.to);
}

/** Percent change vs previous period; null when there is nothing to compare with. */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return current ? null : 0;
  return ((current - previous) / previous) * 100;
}
