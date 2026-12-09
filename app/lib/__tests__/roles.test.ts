import { describe, expect, it } from 'vitest';
import { isAdminRole, isSuperadmin } from '~/lib/roles';

describe('roles', () => {
  it('isAdminRole: admin và superadmin đều là quản trị', () => {
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('superadmin')).toBe(true);
    expect(isAdminRole('user')).toBe(false);
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });

  it('isSuperadmin: chỉ superadmin', () => {
    expect(isSuperadmin('superadmin')).toBe(true);
    expect(isSuperadmin('admin')).toBe(false);
    expect(isSuperadmin('user')).toBe(false);
    expect(isSuperadmin(null)).toBe(false);
  });
});

describe('effectiveRole', () => {
  it('lấy role từ DB, tài khoản khoá/xoá/không tồn tại thì không có quyền', async () => {
    const { effectiveRole } = await import('~/lib/roles');
    expect(effectiveRole({ role: 'user', status: 'ACTIVE', deletedAt: null })).toBe('user');
    expect(effectiveRole({ role: 'admin', status: 'LOCKED', deletedAt: null })).toBeNull();
    expect(effectiveRole({ role: 'admin', status: 'ACTIVE', deletedAt: new Date() })).toBeNull();
    expect(effectiveRole(undefined)).toBeNull();
  });
});

describe('vai trò nhân viên', () => {
  it('isStaffRole / isBuiltinRole / roleLabel', async () => {
    const { isStaffRole, isBuiltinRole, roleLabel } = await import('~/lib/roles');
    expect(isStaffRole('nhan-vien-kho')).toBe(true);
    expect(isStaffRole('admin')).toBe(false);
    expect(isStaffRole('user')).toBe(false);
    expect(isStaffRole(null)).toBe(false);
    expect(isBuiltinRole('superadmin')).toBe(true);
    expect(roleLabel('nhan-vien-kho')).toBe('Nhân viên');
    expect(roleLabel('nhan-vien-kho', 'Nhân viên kho')).toBe('Nhân viên kho');
    expect(roleLabel('user')).toBe('Khách hàng');
    expect(roleLabel(null)).toBe('Khách hàng');
  });
});
