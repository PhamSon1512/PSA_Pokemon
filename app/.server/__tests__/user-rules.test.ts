import { describe, expect, it } from 'vitest';
import { allowedUserActions, assignableRoles, checkUserManagement, roleRank } from '~/lib/user-rules';

const SUPER = { id: 's1', role: 'superadmin' };
const ADMIN = { id: 'a1', role: 'admin' };
const ADMIN2 = { id: 'a2', role: 'admin' };
const STAFF = { id: 'k1', role: 'nhan-vien-kho' };
const STAFF2 = { id: 'k2', role: 'cskh' };
const USER = { id: 'u1', role: 'user' };

describe('roleRank', () => {
  it('superadmin > admin > vai trò nhân viên > khách hàng', () => {
    expect(roleRank('superadmin')).toBeGreaterThan(roleRank('admin'));
    expect(roleRank('admin')).toBeGreaterThan(roleRank('nhan-vien-kho'));
    expect(roleRank('nhan-vien-kho')).toBeGreaterThan(roleRank('user'));
    expect(roleRank(null)).toBe(roleRank('user'));
    expect(roleRank('nhan-vien-kho')).toBe(roleRank('cskh'));
  });
});

describe('checkUserManagement', () => {
  it('không ai thao tác lên chính mình', () => {
    expect(checkUserManagement(SUPER, SUPER, { kind: 'role', role: 'admin' })).toMatch(/chính mình/);
    expect(checkUserManagement(ADMIN, ADMIN, { kind: 'delete' })).toMatch(/chính mình/);
    expect(checkUserManagement(USER, USER, { kind: 'delete' })).toMatch(/chính mình/);
  });

  it('khách hàng không quản lý được ai', () => {
    expect(checkUserManagement(USER, { id: 'u2', role: 'user' }, { kind: 'delete' })).not.toBeNull();
  });

  it('admin xoá được tài khoản thấp hơn, không xoá được admin khác hay superadmin', () => {
    expect(checkUserManagement(ADMIN, USER, { kind: 'delete' })).toBeNull();
    expect(checkUserManagement(ADMIN, STAFF, { kind: 'delete' })).toBeNull();
    expect(checkUserManagement(ADMIN, ADMIN2, { kind: 'delete' })).toMatch(/thấp hơn/);
    expect(checkUserManagement(ADMIN, SUPER, { kind: 'delete' })).toMatch(/thấp hơn/);
  });

  it('admin đổi vai trò người thấp hơn sang vai trò ngang hoặc thấp hơn mình', () => {
    expect(checkUserManagement(ADMIN, USER, { kind: 'role', role: 'admin' })).toBeNull();
    expect(checkUserManagement(ADMIN, USER, { kind: 'role', role: 'nhan-vien-kho' })).toBeNull();
    expect(checkUserManagement(ADMIN, STAFF, { kind: 'role', role: 'user' })).toBeNull();
    expect(checkUserManagement(ADMIN, ADMIN2, { kind: 'role', role: 'user' })).toMatch(/thấp hơn/);
  });

  it('không ai cấp superadmin qua giao diện', () => {
    expect(checkUserManagement(SUPER, USER, { kind: 'role', role: 'superadmin' })).toMatch(/script/);
    expect(checkUserManagement(ADMIN, USER, { kind: 'role', role: 'superadmin' })).toMatch(/script/);
  });

  it('superadmin đổi được vai trò admin', () => {
    expect(checkUserManagement(SUPER, ADMIN2, { kind: 'role', role: 'user' })).toBeNull();
  });

  it('chỉ superadmin khoá / mở khoá', () => {
    expect(checkUserManagement(SUPER, USER, { kind: 'lock' })).toBeNull();
    expect(checkUserManagement(SUPER, ADMIN, { kind: 'unlock' })).toBeNull();
    expect(checkUserManagement(ADMIN, USER, { kind: 'lock' })).toMatch(/quản trị hệ thống/);
    expect(checkUserManagement(ADMIN, USER, { kind: 'unlock' })).toMatch(/quản trị hệ thống/);
  });

  it('nhân viên chỉ thao tác với khách hàng, chỉ cấp vai trò của chính mình hoặc khách hàng', () => {
    expect(checkUserManagement(STAFF, USER, { kind: 'delete' })).toBeNull();
    expect(checkUserManagement(STAFF, STAFF2, { kind: 'delete' })).toMatch(/thấp hơn/);
    expect(checkUserManagement(STAFF, USER, { kind: 'role', role: 'nhan-vien-kho' })).toBeNull();
    expect(checkUserManagement(STAFF, USER, { kind: 'role', role: 'cskh' })).not.toBeNull();
    expect(checkUserManagement(STAFF, USER, { kind: 'role', role: 'admin' })).not.toBeNull();
  });
});

describe('assignableRoles', () => {
  const all = ['superadmin', 'admin', 'nhan-vien-kho', 'cskh', 'user'];
  it('admin: admin + mọi vai trò nhân viên + khách hàng, không có superadmin', () => {
    expect(assignableRoles(ADMIN, all).sort()).toEqual(['admin', 'cskh', 'nhan-vien-kho', 'user']);
  });
  it('superadmin cũng không cấp superadmin', () => {
    expect(assignableRoles(SUPER, all)).not.toContain('superadmin');
  });
  it('nhân viên: vai trò của mình + khách hàng', () => {
    expect(assignableRoles(STAFF, all).sort()).toEqual(['nhan-vien-kho', 'user']);
  });
  it('khách hàng: không gì cả', () => {
    expect(assignableRoles(USER, all)).toEqual([]);
  });
});

describe('allowedUserActions', () => {
  it('admin với khách hàng: xem, xoá, đổi vai trò; không khoá', () => {
    expect(allowedUserActions(ADMIN, USER)).toEqual({ view: true, delete: true, role: true, lock: false });
  });
  it('admin với admin khác: chỉ xem', () => {
    expect(allowedUserActions(ADMIN, ADMIN2)).toEqual({ view: true, delete: false, role: false, lock: false });
  });
  it('superadmin với admin: đủ cả', () => {
    expect(allowedUserActions(SUPER, ADMIN)).toEqual({ view: true, delete: true, role: true, lock: true });
  });
  it('chính mình: chỉ xem', () => {
    expect(allowedUserActions(SUPER, SUPER)).toEqual({ view: true, delete: false, role: false, lock: false });
  });
});
