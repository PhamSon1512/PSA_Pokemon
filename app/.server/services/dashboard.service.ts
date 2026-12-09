import type { DashboardPeriod } from '~/components/admin/dashboard/period';
import type { SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { and, desc, eq, inArray, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { bucketIndexForDay, buildBuckets, pctChange, periodRange } from '~/components/admin/dashboard/period';
import {
  deliveryRequests,
  gradingSubmissions,
  mysteryPacks,
  mysteryPulls,
  orderItems,
  orders,
  products,
  users,
  walletTopups,
  walletTransactions,
} from '~/models';

/**
 * Business dashboard ("Tổng quan") numbers, straight from the DB.
 *
 * Definitions (kept in one place so every number on the page means the same thing):
 * - Doanh thu bán hàng: sum(orders.total) of orders created in the period, except CANCELLED/RETURNED.
 * - Tiền nạp ví đã duyệt: sum(received_amount ?? amount) of APPROVED top-ups, dated by review time.
 *   This is cash coming in, not revenue (customers then spend it on packs / fees).
 * - Doanh thu túi mù: sum(mystery_pulls.price_paid) in the period.
 * - Phí dịch vụ: approved GRADING_FEE + DELIVERY_FEE wallet debits in the period.
 * - Khách mới: customer accounts (role user / no role) created in the period.
 */

type Db = any;

const EXCLUDED_ORDER_STATUSES = ['CANCELLED', 'RETURNED'] as const;
/** Grading files waiting on the shop: newly submitted, or cards received and not yet reviewed. */
export const GRADING_WAITING_STATUSES = ['SUBMITTED', 'RECEIVED'] as const;
export const TOPUP_WAITING_STATUSES = ['PENDING', 'AWAITING_VERIFY'] as const;
export const LOW_STOCK_THRESHOLD = 5;

// Timestamps are stored as unix seconds; compare with plain numbers (works for columns and expressions).
const inRange = (col: AnySQLiteColumn | SQL, from: number, to: number) => sql`(${col} >= ${from} AND ${col} < ${to})`;
const vnDay = (col: AnySQLiteColumn | SQL) => sql<string>`date(${col} + 25200, 'unixepoch')`;
const num = (expr: SQL) => sql<number>`coalesce(${expr}, 0)`.mapWith(Number);

const topupAmount = sql`coalesce(${walletTopups.receivedAmount}, ${walletTopups.amount})`;
const SERVICE_FEE_TYPES = ['GRADING_FEE', 'DELIVERY_FEE'] as const;

export type Kpi = { current: number; previous: number; change: number | null };
const kpi = (current: number, previous: number): Kpi => ({ current, previous, change: pctChange(current, previous) });

/** Counts of things an admin must act on now. Shared by the dashboard and the header bell. */
export async function getActionQueue(db: Db) {
  const count = sql<number>`count(*)`.mapWith(Number);
  const [[o], [t], [d], [g], [s]] = await Promise.all([
    db.select({ n: count }).from(orders).where(eq(orders.status, 'PENDING')),
    db
      .select({ n: count })
      .from(walletTopups)
      .where(inArray(walletTopups.status, [...TOPUP_WAITING_STATUSES])),
    db.select({ n: count }).from(deliveryRequests).where(eq(deliveryRequests.status, 'PENDING')),
    db
      .select({ n: count })
      .from(gradingSubmissions)
      .where(and(isNull(gradingSubmissions.deletedAt), inArray(gradingSubmissions.status, [...GRADING_WAITING_STATUSES]))),
    db
      .select({ n: count })
      .from(products)
      .where(and(isNull(products.deletedAt), eq(products.status, 'ACTIVE'), lte(products.stock, LOW_STOCK_THRESHOLD))),
  ]);
  return {
    pendingOrders: o?.n ?? 0,
    pendingTopups: t?.n ?? 0,
    pendingDeliveries: d?.n ?? 0,
    pendingGrading: g?.n ?? 0,
    lowStock: s?.n ?? 0,
  };
}
export type ActionQueue = Awaited<ReturnType<typeof getActionQueue>>;

async function totalsFor(db: Db, from: number, to: number) {
  const [[sales], [topups], [mystery], [fees], [customers]] = await Promise.all([
    db
      .select({ sum: num(sql`sum(${orders.total})`), n: sql<number>`count(*)`.mapWith(Number) })
      .from(orders)
      .where(and(inRange(orders.createdAt, from, to), notInArray(orders.status, [...EXCLUDED_ORDER_STATUSES]))),
    db
      .select({ sum: num(sql`sum(${topupAmount})`) })
      .from(walletTopups)
      // Approved rows always carry reviewed_at, so this range uses wallet_topups_status_reviewed_idx.
      .where(and(eq(walletTopups.status, 'APPROVED'), inRange(walletTopups.reviewedAt, from, to))),
    db
      .select({ sum: num(sql`sum(${mysteryPulls.pricePaid})`), n: sql<number>`count(*)`.mapWith(Number) })
      .from(mysteryPulls)
      .where(inRange(mysteryPulls.createdAt, from, to)),
    db
      .select({ sum: num(sql`-sum(${walletTransactions.amount})`) })
      .from(walletTransactions)
      .where(
        and(
          inArray(walletTransactions.type, [...SERVICE_FEE_TYPES]),
          eq(walletTransactions.status, 'APPROVED'),
          inRange(walletTransactions.createdAt, from, to),
        ),
      ),
    db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(users)
      .where(
        and(isNull(users.deletedAt), sql`(${users.role} IS NULL OR ${users.role} = 'user')`, inRange(users.createdAt, from, to)),
      ),
  ]);
  return {
    sales: sales?.sum ?? 0,
    orders: sales?.n ?? 0,
    topups: topups?.sum ?? 0,
    mystery: mystery?.sum ?? 0,
    pulls: mystery?.n ?? 0,
    fees: fees?.sum ?? 0,
    customers: customers?.n ?? 0,
  };
}

export async function getDashboard(db: Db, days: DashboardPeriod, now: Date = new Date()) {
  const range = periodRange(days, now);
  const buckets = buildBuckets(range);
  const { start, end } = range;

  const [cur, prev, salesByDay, mysteryByDay, feesByDay, statusRows, topProducts, topPacks, lowStock, recentOrders, queue] =
    await Promise.all([
      totalsFor(db, start, end),
      totalsFor(db, range.prevStart, range.prevEnd),
      db
        .select({ day: vnDay(orders.createdAt), sum: num(sql`sum(${orders.total})`) })
        .from(orders)
        .where(and(inRange(orders.createdAt, start, end), notInArray(orders.status, [...EXCLUDED_ORDER_STATUSES])))
        .groupBy(vnDay(orders.createdAt)),
      db
        .select({ day: vnDay(mysteryPulls.createdAt), sum: num(sql`sum(${mysteryPulls.pricePaid})`) })
        .from(mysteryPulls)
        .where(inRange(mysteryPulls.createdAt, start, end))
        .groupBy(vnDay(mysteryPulls.createdAt)),
      db
        .select({ day: vnDay(walletTransactions.createdAt), sum: num(sql`-sum(${walletTransactions.amount})`) })
        .from(walletTransactions)
        .where(
          and(
            inArray(walletTransactions.type, [...SERVICE_FEE_TYPES]),
            eq(walletTransactions.status, 'APPROVED'),
            inRange(walletTransactions.createdAt, start, end),
          ),
        )
        .groupBy(vnDay(walletTransactions.createdAt)),
      db
        .select({ status: orders.status, n: sql<number>`count(*)`.mapWith(Number) })
        .from(orders)
        .where(inRange(orders.createdAt, start, end))
        .groupBy(orders.status),
      db
        .select({
          productId: orderItems.productId,
          name: sql<string>`max(${orderItems.productName})`,
          quantity: num(sql`sum(${orderItems.quantity})`),
          revenue: num(sql`sum(${orderItems.price} * ${orderItems.quantity})`),
        })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(and(inRange(orders.createdAt, start, end), notInArray(orders.status, [...EXCLUDED_ORDER_STATUSES])))
        .groupBy(sql`coalesce(${orderItems.productId}, ${orderItems.productName})`)
        .orderBy(desc(sql`sum(${orderItems.price} * ${orderItems.quantity})`))
        .limit(5),
      db
        .select({
          packId: mysteryPulls.packId,
          name: sql<string>`max(${mysteryPacks.name})`,
          remainingStock: sql<number>`max(${mysteryPacks.remainingStock})`.mapWith(Number),
          pulls: sql<number>`count(*)`.mapWith(Number),
          revenue: num(sql`sum(${mysteryPulls.pricePaid})`),
        })
        .from(mysteryPulls)
        .leftJoin(mysteryPacks, eq(mysteryPulls.packId, mysteryPacks.id))
        .where(inRange(mysteryPulls.createdAt, start, end))
        .groupBy(mysteryPulls.packId)
        .orderBy(desc(sql`sum(${mysteryPulls.pricePaid})`))
        .limit(5),
      db
        .select({ id: products.id, name: products.name, stock: products.stock, price: products.price })
        .from(products)
        .where(and(isNull(products.deletedAt), eq(products.status, 'ACTIVE'), lte(products.stock, LOW_STOCK_THRESHOLD)))
        .orderBy(products.stock)
        .limit(6),
      db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          customerName: orders.customerName,
          total: orders.total,
          status: orders.status,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .orderBy(desc(orders.createdAt))
        .limit(5),
      getActionQueue(db),
    ]);

  const series = buckets.map((b) => ({ key: b.key, label: b.label, title: b.title, sales: 0, mystery: 0, fees: 0 }));
  const add = (rows: { day: string; sum: number }[], field: 'sales' | 'mystery' | 'fees') => {
    for (const r of rows) {
      const i = bucketIndexForDay(buckets, r.day);
      if (i >= 0) series[i][field] += r.sum;
    }
  };
  add(salesByDay, 'sales');
  add(mysteryByDay, 'mystery');
  add(feesByDay, 'fees');

  const aov = (t: { sales: number; orders: number }) => (t.orders ? Math.round(t.sales / t.orders) : 0);

  return {
    period: days,
    range: { start: start * 1000, end: end * 1000 },
    generatedAt: now.toISOString(),
    kpis: {
      sales: kpi(cur.sales, prev.sales),
      topups: kpi(cur.topups, prev.topups),
      mystery: kpi(cur.mystery, prev.mystery),
      orders: kpi(cur.orders, prev.orders),
      aov: kpi(aov(cur), aov(prev)),
      customers: kpi(cur.customers, prev.customers),
    },
    totals: { fees: cur.fees, pulls: cur.pulls },
    revenueSeries: series,
    ordersByStatus: statusRows as { status: string; n: number }[],
    topProducts: topProducts as { productId: string | null; name: string; quantity: number; revenue: number }[],
    topPacks: topPacks as { packId: string; name: string | null; remainingStock: number; pulls: number; revenue: number }[],
    lowStock: lowStock as { id: string; name: string; stock: number; price: number }[],
    recentOrders: (recentOrders as any[]).map((o) => ({
      ...o,
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : o.createdAt,
    })) as { id: string; orderNumber: string; customerName: string; total: number; status: string; createdAt: string }[],
    queue,
  };
}
export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
