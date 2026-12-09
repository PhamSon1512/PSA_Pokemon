import { describe, expect, it } from 'vitest';
import { ChangePasswordBodySchema, UpdateMeBodySchema } from '~/openapi/auth-users.openapi';

describe('UpdateMeBodySchema', () => {
  it('từ chối khi gửi kèm email hoặc phone', () => {
    expect(UpdateMeBodySchema.safeParse({ name: 'An Nguyễn', email: 'x@y.z' }).success).toBe(false);
    expect(UpdateMeBodySchema.safeParse({ name: 'An Nguyễn', phone: '0912345678' }).success).toBe(false);
    expect(UpdateMeBodySchema.safeParse({ name: 'An Nguyễn', role: 'admin' }).success).toBe(false);
  });

  it('nhận họ tên, địa chỉ trống và avatar trống', () => {
    expect(UpdateMeBodySchema.safeParse({ name: 'Nguyễn An', detailedAddress: '', avatar: '' }).success).toBe(true);
  });

  it('nhận avatar http(s), từ chối scheme khác', () => {
    expect(UpdateMeBodySchema.safeParse({ name: 'Nguyễn An', avatar: 'https://cdn.vn/a.webp' }).success).toBe(true);
    expect(UpdateMeBodySchema.safeParse({ name: 'Nguyễn An', avatar: 'javascript:x' }).success).toBe(false);
  });

  it('họ tên phải từ 2 đến 80 ký tự', () => {
    expect(UpdateMeBodySchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(UpdateMeBodySchema.safeParse({ name: 'A'.repeat(81) }).success).toBe(false);
  });
});

describe('ChangePasswordBodySchema', () => {
  it('báo lỗi ở confirmPassword khi nhập lại không khớp', () => {
    const r = ChangePasswordBodySchema.safeParse({
      currentPassword: 'Old@12345',
      newPassword: 'New@12345',
      confirmPassword: 'New@12346',
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['confirmPassword']);
  });

  it('nhận khi nhập lại khớp', () => {
    const r = ChangePasswordBodySchema.safeParse({
      currentPassword: 'Old@12345',
      newPassword: 'New@12345',
      confirmPassword: 'New@12345',
    });
    expect(r.success).toBe(true);
  });
});
