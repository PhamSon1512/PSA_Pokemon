import type { ManualOrderInput } from '../order-status';
import { describe, expect, it } from 'vitest';
import {
  computeOrderTotals,
  describeAdminTransition,
  describePaymentChange,
  nextOrderStatus,
  ORDER_STATUSES,
  orderStatusMeta,
  ordersToCsv,
  PAYMENT_STATUSES,
  paymentMethodLabel,
  paymentStatusMeta,
  validateManualOrder,
} from '../order-status';

describe('labels', () => {
  it('every order and payment status has a Vietnamese label', () => {
    for (const s of ORDER_STATUSES) expect(orderStatusMeta(s).label).not.toBe(s);
    for (const s of PAYMENT_STATUSES) expect(paymentStatusMeta(s).label).not.toBe(s);
  });
  it('falls back for unknown codes', () => {
    expect(orderStatusMeta('XYZ')).toMatchObject({ label: 'XYZ', tone: 'neutral' });
    expect(paymentMethodLabel('cash')).toBe('Tiền mặt tại cửa hàng');
  });
});

describe('describeAdminTransition', () => {
  it('same status is not a change', () => {
    expect(describeAdminTransition('PENDING', 'PENDING').allowed).toBe(false);
  });
  it('forward moves need no confirmation, including skipping steps', () => {
    const t = describeAdminTransition('PENDING', 'DELIVERED');
    expect(t).toMatchObject({ allowed: true, kind: 'forward', needsConfirm: false, stock: 'none' });
  });
  it('cancelling asks for a reason and restores stock', () => {
    const t = describeAdminTransition('SHIPPED', 'CANCELLED');
    expect(t).toMatchObject({ allowed: true, kind: 'cancel', needsConfirm: true, needsReason: true, stock: 'restore' });
  });
  it('going backwards asks for a reason, stock untouched', () => {
    const t = describeAdminTransition('SHIPPED', 'CONFIRMED');
    expect(t).toMatchObject({ kind: 'backward', needsConfirm: true, needsReason: true, stock: 'none' });
  });
  it('reopening a cancelled order takes stock again', () => {
    const t = describeAdminTransition('CANCELLED', 'PENDING');
    expect(t).toMatchObject({ kind: 'reopen', needsConfirm: true, stock: 'take' });
  });
  it('returned after delivered is forward', () => {
    expect(describeAdminTransition('DELIVERED', 'RETURNED').kind).toBe('forward');
    expect(describeAdminTransition('RETURNED', 'DELIVERED').kind).toBe('backward');
  });
  it('next status follows the normal flow', () => {
    expect(nextOrderStatus('PENDING')).toBe('CONFIRMED');
    expect(nextOrderStatus('SHIPPED')).toBe('DELIVERED');
    expect(nextOrderStatus('DELIVERED')).toBeNull();
    expect(nextOrderStatus('CANCELLED')).toBeNull();
  });
});

describe('describePaymentChange', () => {
  it('marking paid is simple', () => {
    expect(describePaymentChange('UNPAID', 'PAID')).toMatchObject({ allowed: true, needsConfirm: false });
  });
  it('leaving paid or refunding needs a reason', () => {
    expect(describePaymentChange('PAID', 'UNPAID').needsReason).toBe(true);
    expect(describePaymentChange('PAID', 'REFUNDED').needsReason).toBe(true);
    expect(describePaymentChange('AWAITING_VERIFY', 'FAILED').needsReason).toBe(true);
  });
  it('same is not a change', () => {
    expect(describePaymentChange('PAID', 'PAID').allowed).toBe(false);
  });
});

describe('computeOrderTotals', () => {
  it('sums lines, adds shipping, subtracts discount', () => {
    expect(
      computeOrderTotals(
        [
          { quantity: 2, unitPrice: 100_000 },
          { quantity: 1, unitPrice: 50_000 },
        ],
        30_000,
        20_000,
      ),
    ).toEqual({
      subtotal: 250_000,
      shipping: 30_000,
      discount: 20_000,
      total: 260_000,
    });
  });
  it('never goes below zero', () => {
    expect(computeOrderTotals([{ quantity: 1, unitPrice: 10_000 }], 0, 99_000).total).toBe(0);
  });
});

const base: ManualOrderInput = {
  name: 'Nguyễn Văn A',
  phone: '0912 345 678',
  email: '',
  address: '12 Lê Lợi, Q1, TP.HCM',
  lines: [{ productId: 'p1', quantity: 1, unitPrice: 100_000, stock: 5 }],
  shippingFee: 0,
  discount: 0,
  paymentMethod: 'cash',
  paymentStatus: 'PAID',
  status: 'CONFIRMED',
};

describe('validateManualOrder', () => {
  it('accepts a valid order', () => {
    expect(validateManualOrder(base)).toEqual({});
  });
  it('requires name, phone, address and lines', () => {
    const e = validateManualOrder({ ...base, name: ' ', phone: '', address: '', lines: [] });
    expect(Object.keys(e).sort()).toEqual(['address', 'lines', 'name', 'phone']);
  });
  it('checks phone and email format', () => {
    const e = validateManualOrder({ ...base, phone: '12345', email: 'abc' });
    expect(e.phone).toBeTruthy();
    expect(e.email).toBeTruthy();
  });
  it('flags lines over stock, missing variant and duplicates', () => {
    const e = validateManualOrder({
      ...base,
      lines: [
        { productId: 'p1', quantity: 9, unitPrice: 1, stock: 2 },
        { productId: 'p2', quantity: 1, unitPrice: 1, hasVariants: true },
        { productId: 'p3', quantity: 1, unitPrice: 1 },
        { productId: 'p3', quantity: 1, unitPrice: 1 },
      ],
    });
    expect(e.lineErrors?.[0]).toContain('Chỉ còn 2');
    expect(e.lineErrors?.[1]).toContain('phiên bản');
    expect(e.lineErrors?.[2]).toBeUndefined();
    expect(e.lineErrors?.[3]).toContain('đã có');
  });
  it('rejects a discount larger than goods + shipping', () => {
    expect(validateManualOrder({ ...base, discount: 200_000 }).discount).toBeTruthy();
  });
  it('rejects cancelled as starting status and unknown payment values', () => {
    const e = validateManualOrder({ ...base, status: 'CANCELLED', paymentMethod: 'x', paymentStatus: 'y' });
    expect(e.status && e.paymentMethod && e.paymentStatus).toBeTruthy();
  });
});

describe('ordersToCsv', () => {
  it('writes a BOM, Vietnamese labels and escapes cells', () => {
    const csv = ordersToCsv([
      {
        orderNumber: 'CV-1',
        createdAt: new Date(2026, 11, 9, 8, 5),
        customerName: 'Trần "B", C',
        customerPhone: '0900000000',
        address: '=HYPERLINK()',
        total: 120000,
        status: 'DELIVERED',
        paymentStatus: 'PAID',
        paymentMethod: 'cod',
      },
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    const row = csv.split('\r\n')[1];
    expect(row).toContain('09/12/2026 08:05');
    expect(row).toContain('"Trần ""B"", C"');
    expect(row).toContain("'=HYPERLINK()");
    expect(row).toContain('Đã giao');
    expect(row).toContain('Đã thanh toán');
  });
});
