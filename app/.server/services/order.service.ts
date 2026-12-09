import type { ListOptions } from './_pagination';
import type { ManualOrderInput, OrderStatusCode, PaymentStatusCode } from '~/lib/order-status';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, asc, count, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';
import {
  computeOrderTotals,
  describeAdminTransition,
  describePaymentChange,
  hasErrors,
  isOrderStatus,
  isPaymentStatus,
  normalizePhone,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  validateManualOrder,
} from '~/lib/order-status';
import { isAdminRole } from '~/lib/roles';
import { notifications, orderEvents, orderItems, orders, products, productVariants, users } from '~/models';
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from '../errors';
import { clampLimit, cursorCondition, toPage } from './_pagination';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PACKING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'RETURNED';

export interface CreateOrderItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
}

export interface CreateOrderInputData {
  items: CreateOrderItemInput[];
  paymentMethod: 'cod' | 'bank_transfer';
  shipping: {
    name: string;
    phone: string;
    email?: string;
    address: string;
    province?: string;
    district?: string;
    ward?: string;
  };
  note?: string;
}

export async function generateOrderNumber(db: DrizzleD1Database<any>, attempt = 0): Promise<string> {
  if (attempt > 5) {
    throw new ConflictError('Không thể tạo mã đơn hàng duy nhất, vui lòng thử lại');
  }
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const buf = new Uint16Array(1);
  crypto.getRandomValues(buf);
  const suffix = String(buf[0] % 100000).padStart(5, '0');
  const candidate = `CV-${date}-${suffix}`;

  const [existing] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNumber, candidate)).limit(1);

  if (existing) return generateOrderNumber(db, attempt + 1);
  return candidate;
}

export interface ResolvedOrderItem {
  productId: string;
  variantId: string | null;
  variantLabel: string | null;
  productName: string;
  price: number;
  quantity: number;
}

/**
 * Validate items against the catalogue and current stock, and price them.
 * `opts.allowInactive` lets admins sell non-ACTIVE (draft / sold-out) products that still have stock.
 * `opts.priceOverride` (admin only) replaces the catalogue unit price for a line.
 */
export async function resolveOrderItems(
  db: DrizzleD1Database<any>,
  items: (CreateOrderItemInput & { unitPrice?: number })[],
  opts: { allowInactive?: boolean; requireVariantWhenAvailable?: boolean } = {},
): Promise<{ resolvedItems: ResolvedOrderItem[]; subtotal: number }> {
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const variantIds = Array.from(new Set(items.map((i) => i.variantId).filter(Boolean))) as string[];

  const productConds: any[] = [inArray(products.id, productIds), isNull(products.deletedAt)];
  if (!opts.allowInactive) productConds.push(eq(products.status, 'ACTIVE'));
  const dbProducts = await db
    .select()
    .from(products)
    .where(and(...productConds));
  const productMap = new Map(dbProducts.map((p) => [p.id, p]));

  const dbVariants =
    variantIds.length > 0
      ? await db
          .select()
          .from(productVariants)
          .where(and(inArray(productVariants.id, variantIds), isNull(productVariants.deletedAt)))
      : [];
  const variantMap = new Map(dbVariants.map((v) => [v.id, v]));

  let subtotal = 0;
  const resolvedItems: ResolvedOrderItem[] = [];

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new ValidationError('Một số sản phẩm không tồn tại hoặc đã ngừng bán', 'VALIDATION_FAILED');
    }
    const override =
      item.unitPrice != null && Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? Math.round(item.unitPrice) : null;

    if (item.variantId) {
      const variant = variantMap.get(item.variantId);
      if (!variant || variant.productId !== product.id) {
        throw new ValidationError(`Phiên bản sản phẩm "${product.name}" không hợp lệ`, 'VALIDATION_FAILED');
      }
      if (variant.stock < item.quantity) {
        throw new ConflictError(`"${product.name} (${variant.name})" chỉ còn ${variant.stock} sản phẩm`);
      }
      const price = override ?? variant.price;
      subtotal += price * item.quantity;
      resolvedItems.push({
        productId: product.id,
        variantId: variant.id,
        variantLabel: variant.name,
        productName: product.name,
        price,
        quantity: item.quantity,
      });
    } else {
      if (opts.requireVariantWhenAvailable && product.hasVariants) {
        throw new ValidationError(`Chọn phiên bản cho "${product.name}"`, 'VALIDATION_FAILED');
      }
      if (product.stock < item.quantity) {
        throw new ConflictError(`"${product.name}" chỉ còn ${product.stock} sản phẩm`);
      }
      const price = override ?? product.price;
      subtotal += price * item.quantity;
      resolvedItems.push({
        productId: product.id,
        variantId: null,
        variantLabel: null,
        productName: product.name,
        price,
        quantity: item.quantity,
      });
    }
  }
  return { resolvedItems, subtotal };
}

/** Decrement stock (guarded by the negative-stock triggers) and insert order_items. */
export function buildTakeStockAndItemOps(
  db: DrizzleD1Database<any>,
  orderId: string,
  resolvedItems: ResolvedOrderItem[],
  now: Date,
): any[] {
  const ops: any[] = [];
  for (const item of resolvedItems) {
    if (item.variantId) {
      ops.push(
        db
          .update(productVariants)
          .set({ stock: sql`${productVariants.stock} - ${item.quantity}`, updatedAt: now })
          .where(eq(productVariants.id, item.variantId)), // no stock filter: the negative-stock trigger aborts the whole batch
      );
    } else {
      ops.push(
        db
          .update(products)
          .set({
            stock: sql`${products.stock} - ${item.quantity}`,
            sold: sql`${products.sold} + ${item.quantity}`,
            updatedAt: now,
          })
          .where(eq(products.id, item.productId)), // no stock filter: the negative-stock trigger aborts the whole batch
      );
    }
    ops.push(
      db.insert(orderItems).values({
        id: createId(),
        orderId,
        productId: item.productId,
        variantId: item.variantId,
        variantLabel: item.variantLabel,
        productName: item.productName,
        price: item.price,
        snapshotPrice: item.price,
        quantity: item.quantity,
      }),
    );
  }
  return ops;
}

export async function createOrder(db: DrizzleD1Database<any>, input: CreateOrderInputData, userId: string) {
  if (!input.items || input.items.length === 0) {
    throw new ValidationError('Giỏ hàng trống', 'VALIDATION_FAILED');
  }

  const { resolvedItems, subtotal } = await resolveOrderItems(db, input.items);

  const shippingFee = 0;
  const total = subtotal + shippingFee;
  const orderId = createId();
  const orderNumber = await generateOrderNumber(db);
  const now = new Date();
  const fullAddress = [input.shipping.address, input.shipping.ward, input.shipping.district, input.shipping.province]
    .filter(Boolean)
    .join(', ');

  const batchOps: any[] = [
    db.insert(orders).values({
      id: orderId,
      orderNumber,
      userId,
      customerName: input.shipping.name,
      customerEmail: input.shipping.email ?? null,
      customerPhone: input.shipping.phone,
      address: fullAddress,
      shippingProvince: input.shipping.province ?? null,
      shippingDistrict: input.shipping.district ?? null,
      shippingWard: input.shipping.ward ?? null,
      note: input.note ?? null,
      subtotal,
      discount: 0,
      shipping: shippingFee,
      total,
      status: 'PENDING',
      paymentMethod: input.paymentMethod,
      paymentStatus: 'UNPAID',
      createdAt: now,
    }),
  ];

  batchOps.push(...buildTakeStockAndItemOps(db, orderId, resolvedItems, now));

  batchOps.push(
    db.insert(orderEvents).values({
      id: createId(),
      orderId,
      eventType: 'created',
      toStatus: 'PENDING',
      note: 'Khách hàng tạo đơn hàng mới',
      actorId: userId,
      createdAt: now,
    }),
    db.insert(notifications).values({
      id: createId(),
      userId,
      title: `Đơn hàng #${orderNumber} đã được tạo`,
      body:
        input.paymentMethod === 'bank_transfer'
          ? 'Vui lòng hoàn tất chuyển khoản VietQR để xác nhận đơn hàng.'
          : 'Đơn hàng COD của bạn đang chờ xác nhận.',
      type: 'order',
      refType: 'order',
      refId: orderId,
      createdAt: now,
    }),
  );

  try {
    await db.batch(batchOps as any);
  } catch (err: any) {
    if (String(err?.message || '').includes('negative')) {
      throw new ConflictError('Sản phẩm vừa hết hàng trong khi xử lý đơn, vui lòng kiểm tra lại giỏ hàng');
    }
    throw err;
  }

  return getOrderDetail(db, orderId, userId, true);
}

export async function listUserOrders(db: DrizzleD1Database<any>, userId: string) {
  return db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt));
}

export async function listAdminOrders(
  db: DrizzleD1Database<any>,
  opts: ListOptions & { status?: string; paymentStatus?: string; search?: string } = {},
) {
  const limit = clampLimit(opts.limit);
  const conditions: any[] = [];
  if (opts.status && opts.status !== 'all') conditions.push(eq(orders.status, opts.status as OrderStatus));
  if (opts.paymentStatus && opts.paymentStatus !== 'all') {
    conditions.push(eq(orders.paymentStatus, opts.paymentStatus as any));
  }
  if (opts.search?.trim()) {
    const pattern = `%${opts.search.trim()}%`;
    conditions.push(or(like(orders.orderNumber, pattern), like(orders.customerName, pattern), like(orders.customerPhone, pattern)));
  }
  const cursor = cursorCondition(orders.createdAt, orders.id, opts.cursor);
  if (cursor) conditions.push(cursor);

  const rows = await db
    .select()
    .from(orders)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1);
  return toPage(rows, limit);
}

export async function getOrderDetail(db: DrizzleD1Database<any>, id: string, actorId?: string, isAdmin = false) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) return null;
  if (!isAdmin && actorId && order.userId !== actorId) {
    throw new AuthorizationError('Bạn không có quyền xem đơn hàng này', 'FORBIDDEN');
  }

  const [items, events] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(desc(orderEvents.createdAt)),
  ]);

  return { ...order, items, events };
}

const ALLOWED_TRANSITIONS: Record<string, { to: OrderStatus[]; actor: ('admin' | 'customer')[] }[]> = {
  PENDING: [
    { to: ['CONFIRMED'], actor: ['admin'] },
    { to: ['CANCELLED'], actor: ['admin', 'customer'] },
  ],
  CONFIRMED: [{ to: ['PACKING', 'CANCELLED'], actor: ['admin'] }],
  PACKING: [{ to: ['SHIPPED'], actor: ['admin'] }],
  SHIPPED: [{ to: ['DELIVERED'], actor: ['admin'] }],
  DELIVERED: [{ to: ['RETURNED'], actor: ['admin'] }],
};

export function isValidOrderTransition(from: OrderStatus, to: OrderStatus, actor: 'admin' | 'customer'): boolean {
  return ALLOWED_TRANSITIONS[from]?.some((rule) => rule.to.includes(to) && rule.actor.includes(actor)) ?? false;
}

function buildRestoreStockOps(
  db: DrizzleD1Database<any>,
  items: { productId: string | null; variantId: string | null; quantity: number }[],
) {
  const now = new Date();
  const ops: any[] = [];
  for (const item of items) {
    if (item.variantId) {
      ops.push(
        db
          .update(productVariants)
          .set({ stock: sql`${productVariants.stock} + ${item.quantity}`, updatedAt: now })
          .where(eq(productVariants.id, item.variantId)),
      );
    } else if (item.productId) {
      ops.push(
        db
          .update(products)
          .set({
            stock: sql`${products.stock} + ${item.quantity}`,
            sold: sql`max(0, ${products.sold} - ${item.quantity})`,
            updatedAt: now,
          })
          .where(eq(products.id, item.productId)),
      );
    }
  }
  return ops;
}

export async function updateOrderStatus(
  db: DrizzleD1Database<any>,
  id: string,
  toStatus: OrderStatus,
  actorId: string,
  actorRole: 'admin' | 'customer' = 'admin',
  opts: { note?: string; trackingCode?: string } = {},
) {
  const detail = await getOrderDetail(db, id, actorId, isAdminRole(actorRole));
  if (!detail) throw new NotFoundError('Không tìm thấy đơn hàng');

  const fromStatus = detail.status as OrderStatus;
  if (!isValidOrderTransition(fromStatus, toStatus, actorRole)) {
    throw new ValidationError(`Không thể chuyển trạng thái từ ${fromStatus} sang ${toStatus}`, 'VALIDATION_FAILED');
  }

  if (actorRole === 'customer' && toStatus === 'CANCELLED') {
    const ageMs = Date.now() - new Date(detail.createdAt).getTime();
    if (ageMs > 30 * 60 * 1000) {
      throw new ValidationError('Chỉ có thể tự hủy đơn trong vòng 30 phút sau khi đặt', 'VALIDATION_FAILED');
    }
  }

  if (toStatus === 'SHIPPED' && !opts.trackingCode?.trim() && !detail.trackingCode) {
    throw new ValidationError('Vui lòng nhập mã vận đơn khi giao hàng', 'VALIDATION_FAILED');
  }

  const now = new Date();
  const updatePatch: Record<string, any> = { status: toStatus };
  if (opts.trackingCode?.trim()) updatePatch.trackingCode = opts.trackingCode.trim();
  if (toStatus === 'CANCELLED') {
    updatePatch.cancelledAt = now;
    updatePatch.cancelledBy = actorId;
    updatePatch.cancelledReason = opts.note?.trim() || 'Đã hủy đơn';
  }

  const batchOps: any[] = [
    db.update(orders).set(updatePatch).where(eq(orders.id, id)),
    db.insert(orderEvents).values({
      id: createId(),
      orderId: id,
      eventType: toStatus === 'CANCELLED' ? 'cancelled' : 'status_changed',
      fromStatus,
      toStatus,
      note: opts.note?.trim() || (opts.trackingCode ? `Mã vận đơn: ${opts.trackingCode}` : null),
      actorId,
      createdAt: now,
    }),
  ];

  if (toStatus === 'CANCELLED') {
    batchOps.push(...buildRestoreStockOps(db, detail.items));
  }

  if (detail.userId) {
    batchOps.push(
      db.insert(notifications).values({
        id: createId(),
        userId: detail.userId,
        title: `Đơn hàng #${detail.orderNumber} cập nhật: ${toStatus}`,
        body: opts.trackingCode ? `Mã vận đơn của bạn: ${opts.trackingCode}` : opts.note || `Trạng thái mới: ${toStatus}`,
        type: 'order',
        refType: 'order',
        refId: id,
        createdAt: now,
      }),
    );
  }

  await db.batch(batchOps as any);
  return getOrderDetail(db, id, actorId, true);
}

export async function submitPaymentProof(db: DrizzleD1Database<any>, orderId: string, userId: string, proofUrl?: string) {
  const detail = await getOrderDetail(db, orderId, userId, false);
  if (!detail) throw new NotFoundError('Không tìm thấy đơn hàng');
  // Only an unpaid (or failed) payment can be reported; a paid/refunded order must not go back to the queue.
  if (!['UNPAID', 'FAILED'].includes(String((detail as any).paymentStatus))) {
    throw new ValidationError('Đơn này không còn chờ thanh toán', 'VALIDATION_FAILED');
  }
  if ((detail as any).status === 'CANCELLED') throw new ValidationError('Đơn đã bị hủy', 'VALIDATION_FAILED');

  const now = new Date();
  await db.batch([
    db
      .update(orders)
      .set({
        paymentStatus: 'AWAITING_VERIFY',
        ...(proofUrl ? { paymentProofUrl: proofUrl } : {}),
      })
      .where(eq(orders.id, orderId)),
    db.insert(orderEvents).values({
      id: createId(),
      orderId,
      eventType: 'payment_proof',
      note: proofUrl ? 'Khách hàng đã gửi ảnh chứng từ chuyển khoản' : 'Khách hàng báo đã chuyển khoản',
      actorId: userId,
      createdAt: now,
    }),
  ] as any);

  return getOrderDetail(db, orderId, userId, true);
}

export async function verifyOrderPayment(
  db: DrizzleD1Database<any>,
  orderId: string,
  adminId: string,
  approved: boolean,
  note?: string,
) {
  const detail = await getOrderDetail(db, orderId, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy đơn hàng');
  if (!approved && !note?.trim()) {
    throw new ValidationError('Vui lòng nhập lý do khi từ chối thanh toán', 'VALIDATION_FAILED');
  }

  const now = new Date();
  const nextPaymentStatus = approved ? 'PAID' : 'FAILED';
  const ops: any[] = [
    db
      .update(orders)
      .set({
        paymentStatus: nextPaymentStatus,
        paymentVerifiedAt: now,
        paymentVerifiedBy: adminId,
        ...(approved ? { paidAt: now } : {}),
      })
      .where(eq(orders.id, orderId)),
    db.insert(orderEvents).values({
      id: createId(),
      orderId,
      eventType: 'payment_verified',
      note: approved ? 'Admin xác nhận đã nhận thanh toán' : `Từ chối thanh toán: ${note}`,
      actorId: adminId,
      createdAt: now,
    }),
  ];

  if (detail.userId) {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: detail.userId,
        title: approved ? `Đã xác nhận thanh toán đơn #${detail.orderNumber}` : `Thanh toán đơn #${detail.orderNumber} chưa hợp lệ`,
        body: approved ? 'Cảm ơn bạn! Đơn hàng sẽ sớm được đóng gói.' : note || 'Vui lòng kiểm tra lại giao dịch.',
        type: 'order',
        refType: 'order',
        refId: orderId,
        createdAt: now,
      }),
    );
  }

  await db.batch(ops as any);
  return getOrderDetail(db, orderId, adminId, true);
}

/* ═════════════════════════ Admin: paged list, rich detail, any-status, manual orders ═════════════════════════ */

export interface AdminOrderListParams {
  page?: number;
  pageSize?: number;
  status?: string;
  paymentStatus?: string;
  q?: string;
}

export const ADMIN_ORDER_PAGE_SIZES = [10, 20, 50, 100] as const;

/** Offset pagination with a total count; search matches order number, name, phone, email. */
export async function listAdminOrdersPaged(db: DrizzleD1Database<any>, params: AdminOrderListParams = {}) {
  const pageSize = (ADMIN_ORDER_PAGE_SIZES as readonly number[]).includes(Number(params.pageSize)) ? Number(params.pageSize) : 20;
  const conditions: any[] = [];
  if (params.status && isOrderStatus(params.status)) conditions.push(eq(orders.status, params.status));
  if (params.paymentStatus && isPaymentStatus(params.paymentStatus))
    conditions.push(eq(orders.paymentStatus, params.paymentStatus));
  const q = params.q?.trim().slice(0, 80);
  if (q) {
    const pattern = `%${q.replace(/[%_]/g, '')}%`;
    const digits = q.replace(/[^\d]/g, '');
    const ors: any[] = [
      like(orders.orderNumber, pattern),
      like(orders.customerName, pattern),
      like(orders.customerPhone, pattern),
      like(orders.customerEmail, pattern),
    ];
    // "0912 345 678" should still find "0912345678".
    if (digits.length >= 4 && digits !== q) ors.push(like(orders.customerPhone, `%${digits}%`));
    conditions.push(or(...ors));
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [{ total }] = await db.select({ total: count() }).from(orders).where(where);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(Number(params.page) || 1)), pageCount);

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      userId: orders.userId,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerEmail: orders.customerEmail,
      address: orders.address,
      total: orders.total,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      paymentMethod: orders.paymentMethod,
      createdAt: orders.createdAt,
      itemCount: sql<number>`(select coalesce(sum(${orderItems.quantity}), 0) from ${orderItems} where ${orderItems.orderId} = ${orders.id})`,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { items: rows, total, page, pageSize, pageCount };
}

/** Everything the admin needs on one order: items with pictures, linked account, actors on the timeline. */
export async function getAdminOrderDetail(db: DrizzleD1Database<any>, id: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) return null;

  const [items, events, account] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        variantId: orderItems.variantId,
        variantLabel: orderItems.variantLabel,
        productName: orderItems.productName,
        price: orderItems.price,
        quantity: orderItems.quantity,
        productImage: products.image,
        productImages: products.images,
        productSlug: products.slug,
        variantImage: productVariants.image,
        variantSku: productVariants.sku,
      })
      .from(orderItems)
      .leftJoin(products, eq(products.id, orderItems.productId))
      .leftJoin(productVariants, eq(productVariants.id, orderItems.variantId))
      .where(eq(orderItems.orderId, order.id)),
    db
      .select({
        id: orderEvents.id,
        eventType: orderEvents.eventType,
        fromStatus: orderEvents.fromStatus,
        toStatus: orderEvents.toStatus,
        note: orderEvents.note,
        createdAt: orderEvents.createdAt,
        actorId: orderEvents.actorId,
        actorName: users.name,
        actorEmail: users.email,
        actorRole: users.role,
      })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.actorId))
      .where(eq(orderEvents.orderId, order.id))
      // created_at has 1-second precision: rowid keeps same-second events in insert order.
      .orderBy(desc(orderEvents.createdAt), sql`${orderEvents}.rowid desc`),
    order.userId
      ? db
          .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, avatar: users.avatar })
          .from(users)
          .where(eq(users.id, order.userId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  return {
    ...order,
    account,
    items: items.map((it) => ({
      ...it,
      image: it.variantImage || it.productImages?.[0] || it.productImage || null,
      lineTotal: it.price * it.quantity,
    })),
    events,
  };
}

export type AdminOrderDetail = NonNullable<Awaited<ReturnType<typeof getAdminOrderDetail>>>;

/**
 * Admin moves an order to ANY status. Rules live in ~/lib/order-status (describeAdminTransition):
 * cancel → stock back (same as the customer flow), reopen a cancelled order → stock taken again,
 * backward / cancel / reopen require a reason. Always writes an order_event with the actor.
 */
export async function adminChangeOrderStatus(
  db: DrizzleD1Database<any>,
  id: string,
  toStatus: OrderStatusCode,
  actorId: string,
  opts: { note?: string; trackingCode?: string } = {},
) {
  const detail = await getOrderDetail(db, id, actorId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy đơn hàng');
  const fromStatus = detail.status as OrderStatusCode;
  const rule = describeAdminTransition(fromStatus, toStatus);
  if (!rule.allowed) throw new ValidationError(rule.message, 'VALIDATION_FAILED');
  const note = opts.note?.trim().slice(0, 500) || '';
  if (rule.needsReason && !note) throw new ValidationError('Vui lòng nhập lý do', 'VALIDATION_FAILED');

  const now = new Date();
  const patch: Record<string, any> = { status: toStatus };
  const tracking = opts.trackingCode?.trim().slice(0, 80);
  if (tracking) patch.trackingCode = tracking;
  if (toStatus === 'CANCELLED') {
    patch.cancelledAt = now;
    patch.cancelledBy = actorId;
    patch.cancelledReason = note || 'Đã hủy đơn';
  } else if (fromStatus === 'CANCELLED') {
    patch.cancelledAt = null;
    patch.cancelledBy = null;
    patch.cancelledReason = null;
  }

  const ops: any[] = [db.update(orders).set(patch).where(eq(orders.id, id))];

  if (rule.stock === 'restore') ops.push(...buildRestoreStockOps(db, detail.items));
  if (rule.stock === 'take') {
    // Re-check stock first so the admin gets a clear message instead of a trigger error.
    const resolved = await resolveOrderItems(
      db,
      detail.items
        .filter((i) => i.productId)
        .map((i) => ({ productId: i.productId as string, variantId: i.variantId ?? undefined, quantity: i.quantity })),
      { allowInactive: true },
    );
    for (const item of resolved.resolvedItems) {
      if (item.variantId) {
        ops.push(
          db
            .update(productVariants)
            .set({ stock: sql`${productVariants.stock} - ${item.quantity}`, updatedAt: now })
            .where(eq(productVariants.id, item.variantId)),
        );
      } else {
        ops.push(
          db
            .update(products)
            .set({
              stock: sql`${products.stock} - ${item.quantity}`,
              sold: sql`${products.sold} + ${item.quantity}`,
              updatedAt: now,
            })
            .where(eq(products.id, item.productId)),
        );
      }
    }
  }

  const label = ORDER_STATUS_META[toStatus].label;
  ops.push(
    db.insert(orderEvents).values({
      id: createId(),
      orderId: id,
      eventType: toStatus === 'CANCELLED' ? 'cancelled' : 'status_changed',
      fromStatus,
      toStatus,
      note: [note, tracking ? `Mã vận đơn: ${tracking}` : ''].filter(Boolean).join(' · ') || null,
      actorId,
      createdAt: now,
    }),
  );
  if (detail.userId) {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: detail.userId,
        title: `Đơn hàng #${detail.orderNumber}: ${label}`,
        body: tracking
          ? `Mã vận đơn của bạn: ${tracking}`
          : toStatus === 'CANCELLED'
            ? `Lý do: ${note}`
            : ORDER_STATUS_META[toStatus].hint,
        type: 'order',
        refType: 'order',
        refId: id,
        createdAt: now,
      }),
    );
  }

  try {
    await db.batch(ops as any);
  } catch (err: any) {
    if (
      String(err?.message || '')
        .toLowerCase()
        .includes('negative')
    ) {
      throw new ConflictError('Không đủ hàng trong kho để mở lại đơn này');
    }
    throw err;
  }
  return { fromStatus, toStatus, orderNumber: detail.orderNumber };
}

/** Admin sets the payment status directly (cash received, refund...). Writes an order_event. */
export async function adminChangePaymentStatus(
  db: DrizzleD1Database<any>,
  id: string,
  toPayment: PaymentStatusCode,
  actorId: string,
  opts: { note?: string } = {},
) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) throw new NotFoundError('Không tìm thấy đơn hàng');
  const fromPayment = order.paymentStatus as PaymentStatusCode;
  const rule = describePaymentChange(fromPayment, toPayment);
  if (!rule.allowed) throw new ValidationError(rule.message, 'VALIDATION_FAILED');
  const note = opts.note?.trim().slice(0, 500) || '';
  if (rule.needsReason && !note) throw new ValidationError('Vui lòng nhập lý do', 'VALIDATION_FAILED');

  const now = new Date();
  const patch: Record<string, any> = { paymentStatus: toPayment };
  if (toPayment === 'PAID') {
    patch.paidAt = now;
    patch.paymentVerifiedAt = now;
    patch.paymentVerifiedBy = actorId;
  } else if (toPayment === 'FAILED') {
    patch.paymentVerifiedAt = now;
    patch.paymentVerifiedBy = actorId;
  }

  const ops: any[] = [
    db.update(orders).set(patch).where(eq(orders.id, id)),
    db.insert(orderEvents).values({
      id: createId(),
      orderId: id,
      eventType: 'payment_changed',
      fromStatus: fromPayment,
      toStatus: toPayment,
      note: note || null,
      actorId,
      createdAt: now,
    }),
  ];
  if (order.userId) {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: order.userId,
        title: `Đơn hàng #${order.orderNumber}: ${PAYMENT_STATUS_META[toPayment].label}`,
        body: note || PAYMENT_STATUS_META[toPayment].hint,
        type: 'order',
        refType: 'order',
        refId: id,
        createdAt: now,
      }),
    );
  }
  await db.batch(ops as any);
  return { fromPayment, toPayment, orderNumber: order.orderNumber };
}

/** Update only the shipping tracking code (with a timeline entry). */
export async function adminUpdateTrackingCode(db: DrizzleD1Database<any>, id: string, trackingCode: string, actorId: string) {
  const [order] = await db
    .select({ id: orders.id, trackingCode: orders.trackingCode, orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.id, id))
    .limit(1);
  if (!order) throw new NotFoundError('Không tìm thấy đơn hàng');
  const code = trackingCode.trim().slice(0, 80);
  if ((order.trackingCode ?? '') === code) return { changed: false, orderNumber: order.orderNumber };
  await db.batch([
    db
      .update(orders)
      .set({ trackingCode: code || null })
      .where(eq(orders.id, id)),
    db.insert(orderEvents).values({
      id: createId(),
      orderId: id,
      eventType: 'tracking_updated',
      note: code ? `Mã vận đơn: ${code}` : 'Xoá mã vận đơn',
      actorId,
      createdAt: new Date(),
    }),
  ] as any);
  return { changed: true, orderNumber: order.orderNumber };
}

/** Admin creates an order by hand. Same stock / item logic as checkout (resolveOrderItems + buildTakeStockAndItemOps). */
export async function adminCreateOrder(db: DrizzleD1Database<any>, input: ManualOrderInput, actorId: string) {
  const errors = validateManualOrder(input);
  if (hasErrors(errors)) {
    const first = Object.values(errors).find((v) => typeof v === 'string') as string | undefined;
    throw new ValidationError(first || 'Dữ liệu đơn hàng chưa hợp lệ', 'VALIDATION_FAILED');
  }

  let customerId: string | null = null;
  if (input.customerId) {
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, input.customerId), isNull(users.deletedAt)))
      .limit(1);
    if (!u) throw new ValidationError('Không tìm thấy tài khoản khách hàng đã chọn', 'VALIDATION_FAILED');
    customerId = u.id;
  }

  const { resolvedItems } = await resolveOrderItems(
    db,
    input.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId ?? undefined,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
    })),
    { allowInactive: true, requireVariantWhenAvailable: true },
  );
  const totals = computeOrderTotals(
    resolvedItems.map((r) => ({ quantity: r.quantity, unitPrice: r.price })),
    input.shippingFee,
    input.discount,
  );

  const orderId = createId();
  const orderNumber = await generateOrderNumber(db);
  const now = new Date();
  const status = input.status as OrderStatusCode;
  const paymentStatus = input.paymentStatus as PaymentStatusCode;
  const note = input.note?.trim() || null;

  const ops: any[] = [
    db.insert(orders).values({
      id: orderId,
      orderNumber,
      userId: customerId,
      customerName: input.name.trim(),
      customerEmail: input.email?.trim() || null,
      customerPhone: normalizePhone(input.phone),
      address: input.address.trim(),
      note,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shipping: totals.shipping,
      total: totals.total,
      status,
      paymentMethod: input.paymentMethod,
      paymentStatus,
      ...(paymentStatus === 'PAID' ? { paidAt: now, paymentVerifiedAt: now, paymentVerifiedBy: actorId } : {}),
      createdAt: now,
    }),
    ...buildTakeStockAndItemOps(db, orderId, resolvedItems, now),
    db.insert(orderEvents).values({
      id: createId(),
      orderId,
      eventType: 'admin_created',
      toStatus: status,
      note: ['Tạo bởi quản trị viên', `Thanh toán: ${PAYMENT_STATUS_META[paymentStatus].label}`, note ? `Ghi chú: ${note}` : '']
        .filter(Boolean)
        .join(' · '),
      actorId,
      createdAt: now,
    }),
  ];
  if (customerId) {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: customerId,
        title: `Đơn hàng #${orderNumber} đã được tạo`,
        body: 'Cửa hàng đã tạo đơn hàng cho bạn. Bấm để xem chi tiết.',
        type: 'order',
        refType: 'order',
        refId: orderId,
        createdAt: now,
      }),
    );
  }

  try {
    await db.batch(ops as any);
  } catch (err: any) {
    if (
      String(err?.message || '')
        .toLowerCase()
        .includes('negative')
    ) {
      throw new ConflictError('Sản phẩm vừa hết hàng trong khi tạo đơn, vui lòng kiểm tra lại');
    }
    throw err;
  }
  return { id: orderId, orderNumber, total: totals.total };
}

/** Customer picker for manual orders. */
export async function searchCustomersForOrder(db: DrizzleD1Database<any>, q: string) {
  const term = q.trim().slice(0, 80).replace(/[%_]/g, '');
  const conds: any[] = [isNull(users.deletedAt)];
  if (term) {
    const p = `%${term}%`;
    conds.push(or(like(users.name, p), like(users.email, p), like(users.phone, p), like(users.fullName, p)));
  }
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      address: users.detailedAddress,
      avatar: users.avatar,
    })
    .from(users)
    .where(and(...conds))
    .orderBy(desc(users.createdAt))
    .limit(10);
}

/** Product picker for manual orders (any non-deleted product, with its variants and stock). */
export async function searchProductsForOrder(db: DrizzleD1Database<any>, q: string) {
  const term = q.trim().slice(0, 80).replace(/[%_]/g, '');
  const conds: any[] = [isNull(products.deletedAt)];
  if (term) conds.push(or(like(products.name, `%${term}%`), like(products.slug, `%${term}%`)));
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      price: products.price,
      stock: products.stock,
      status: products.status,
      image: products.image,
      images: products.images,
      hasVariants: products.hasVariants,
    })
    .from(products)
    .where(and(...conds))
    .orderBy(desc(products.createdAt))
    .limit(12);
  if (rows.length === 0) return [];
  const variants = await db
    .select({
      id: productVariants.id,
      productId: productVariants.productId,
      name: productVariants.name,
      price: productVariants.price,
      stock: productVariants.stock,
      image: productVariants.image,
    })
    .from(productVariants)
    .where(
      and(
        inArray(
          productVariants.productId,
          rows.map((r) => r.id),
        ),
        isNull(productVariants.deletedAt),
      ),
    )
    .orderBy(asc(productVariants.price));
  return rows.map((r) => {
    const vs = variants.filter((v) => v.productId === r.id);
    return { ...r, image: r.images?.[0] || r.image || null, hasVariants: r.hasVariants || vs.length > 0, variants: vs };
  });
}
