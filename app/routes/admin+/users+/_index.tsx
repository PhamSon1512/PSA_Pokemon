import type { Route } from './+types/_index';
import type { RowAction } from '~/components/admin/kit';
import { useEffect, useMemo, useState } from 'react';
import { data, useFetcher, useRevalidator } from 'react-router';
import { desc, eq, isNull } from 'drizzle-orm';
import { Eye, Lock, Shield, Trash2, Unlock, UserCog, Users, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { roleHasModuleAction } from '~/.server/admin-access';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { ensurePolicies } from '~/.server/rbac';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { listRoles } from '~/.server/services/role.service';
import { getUserAdminDetail, setUserLockStatus, softDeleteUser, updateUser } from '~/.server/services/user.service';
import { DataPager, RowActions, useDebounced, usePagedList } from '~/components/admin/kit';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { EmptyBlock, ListSearch, TableShell } from '~/components/ui/list-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { StatusBadge } from '~/components/ui/status-badge';
import { RARITY_META } from '~/lib/mystery';
import { orderStatusMeta } from '~/lib/order-status';
import { ADMIN_MODULES } from '~/lib/rbac-catalog';
import { isAdminRole, isSuperadmin, roleLabel } from '~/lib/roles';
import { allowedUserActions, assignableRoles, roleRank } from '~/lib/user-rules';
import { formatVnd, TOPUP_STATUS_META } from '~/lib/wallet';
import { users as usersTable } from '~/models';

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string | null;
  role: string | null;
  status: string;
  createdAt: string | Date;
};
type RoleOpt = { slug: string; name: string };
type Detail = Awaited<ReturnType<typeof getUserAdminDetail>>;

const USERS_MODULE = ADMIN_MODULES.find((m) => m.key === 'users')!;

/** Custom staff need the matching "Người dùng" permission; admin/superadmin always pass. */
async function staffCan(db: any, role: string, action: 'update' | 'delete') {
  if (isAdminRole(role)) return true;
  await ensurePolicies(db);
  return roleHasModuleAction(role, USERS_MODULE, action);
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const url = new URL(request.url);
  const detailId = url.searchParams.get('detail');
  if (detailId) {
    try {
      return { detail: await getUserAdminDetail(db, detailId) };
    } catch {
      return { detail: null, detailError: 'Không tìm thấy tài khoản (có thể đã bị xoá)' };
    }
  }
  const [users, roles] = await Promise.all([
    db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        phone: usersTable.phone,
        avatar: usersTable.avatar,
        role: usersTable.role,
        status: usersTable.status,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable)
      .where(isNull(usersTable.deletedAt))
      .orderBy(desc(usersTable.createdAt))
      .limit(1000),
    listRoles(db),
  ]);
  const [canUpdate, canDelete] = await Promise.all([staffCan(db, user.role, 'update'), staffCan(db, user.role, 'delete')]);
  return {
    users,
    roles: roles.map((r) => ({ slug: r.slug, name: r.name })),
    // Role from the DB (requireAdminSession), same source the server rules use.
    actor: { id: user.id, role: user.role },
    canUpdate,
    canDelete,
  };
}

type ActionBody =
  | { intent: 'role'; id: string; role: string }
  | { intent: 'delete'; id: string }
  | { intent: 'lock'; id: string; locked: boolean };

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const body = (await request.json().catch(() => null)) as ActionBody | null;
  if (!body || typeof body.id !== 'string') return data({ ok: false, error: 'Yêu cầu không hợp lệ' }, { status: 400 });
  const ip = request.headers.get('cf-connecting-ip');
  try {
    if (body.intent === 'role') {
      if (!(await staffCan(db, user.role, 'update')))
        return data({ ok: false, error: 'Bạn không có quyền đổi vai trò' }, { status: 403 });
      const updated = await updateUser(db, body.id, { role: String(body.role) } as any, user.id);
      await recordAuditLog(db as any, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'user.role_changed',
        resource: 'users',
        resourceId: body.id,
        summary: `Đổi vai trò tài khoản ${updated.email} → ${body.role}`,
        ip,
      });
      return { ok: true, message: 'Đã đổi vai trò' };
    }
    if (body.intent === 'delete') {
      if (!(await staffCan(db, user.role, 'delete')))
        return data({ ok: false, error: 'Bạn không có quyền xoá tài khoản' }, { status: 403 });
      const [target] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, body.id)).limit(1);
      await softDeleteUser(db, body.id, user.id);
      await recordAuditLog(db as any, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'user.deleted',
        resource: 'users',
        resourceId: body.id,
        summary: `Xoá tài khoản ${target?.email ?? body.id}`,
        ip,
      });
      return { ok: true, message: 'Đã xoá tài khoản' };
    }
    if (body.intent === 'lock') {
      const updated = await setUserLockStatus(db, body.id, Boolean(body.locked), user.id);
      await recordAuditLog(db as any, {
        actorId: user.id,
        actorEmail: user.email,
        action: body.locked ? 'user.locked' : 'user.unlocked',
        resource: 'users',
        resourceId: body.id,
        summary: `${body.locked ? 'Khoá' : 'Mở khoá'} tài khoản ${updated.email}`,
        ip,
      });
      return { ok: true, message: body.locked ? 'Đã khoá tài khoản' : 'Đã mở khoá tài khoản' };
    }
    return data({ ok: false, error: 'Thao tác không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' && err.statusCode < 500 ? err.statusCode : 500;
    return data({ ok: false, error: status === 500 ? 'Có lỗi xảy ra, vui lòng thử lại' : String(err.message) }, { status });
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Quản lý Người dùng — VCA TCG Admin' }];

const fmtDate = (d: string | Date | null | undefined, withTime = false) =>
  d ? new Date(d).toLocaleString('vi-VN', withTime ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' }) : '—';

const initials = (name: string, email: string) =>
  (name || email || '?')
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

function RolePill({ role, roles }: { role: string | null; roles: RoleOpt[] }) {
  const name = roles.find((r) => r.slug === role)?.name;
  const rank = roleRank(role);
  const cls =
    rank >= 100
      ? 'bg-gold-100 text-gold-800 dark:bg-gold-400/15 dark:text-gold-300'
      : rank >= 50
        ? 'bg-vca-100 text-vca-800 dark:bg-vca-500/20 dark:text-vca-200'
        : rank > 0
          ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300'
          : 'bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-300';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${cls}`}>
      <Shield className="h-3 w-3" /> {roleLabel(role, name)}
    </span>
  );
}

const statusBadge = (status: string) =>
  status === 'LOCKED' ? (
    <StatusBadge status="LOCKED" tone="danger" label="Đã khoá" />
  ) : (
    <StatusBadge status="ACTIVE" tone="success" label="Đang hoạt động" />
  );

export default function AdminUsersPage({ loaderData }: Route.ComponentProps) {
  const {
    users = [],
    roles = [],
    actor = { id: '', role: null },
    canUpdate = false,
    canDelete = false,
  } = loaderData as unknown as {
    users: Row[];
    roles: RoleOpt[];
    actor: { id: string; role: string | null };
    canUpdate: boolean;
    canDelete: boolean;
  };
  const revalidator = useRevalidator();
  const mutate = useFetcher<{ ok: boolean; message?: string; error?: string }>();
  const detailFetcher = useFetcher<{ detail: Detail | null; detailError?: string }>();

  const [roleFilter, setRoleFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const debounced = useDebounced(searchInput, 300);
  const byRole = useMemo(
    () => (roleFilter === 'all' ? users : users.filter((u) => (u.role ?? 'user') === roleFilter)),
    [users, roleFilter],
  );
  const list = usePagedList(byRole, (u) => [u.name, u.email, u.phone], 20);
  useEffect(() => list.setQuery(debounced), [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const [detailId, setDetailId] = useState<string | null>(null);
  const [roleTarget, setRoleTarget] = useState<Row | null>(null);
  const [nextRole, setNextRole] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [lockTarget, setLockTarget] = useState<Row | null>(null);

  const pickable = assignableRoles(
    actor,
    roles.map((r) => r.slug),
  );
  const busy = mutate.state !== 'idle';

  useEffect(() => {
    if (detailId) detailFetcher.load(`/admin/users?index&detail=${encodeURIComponent(detailId)}`);
  }, [detailId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mutate.state !== 'idle' || !mutate.data) return;
    if (mutate.data.ok) {
      toast.success(mutate.data.message || 'Đã lưu');
      setRoleTarget(null);
      setDeleteTarget(null);
      setLockTarget(null);
      if (detailId) detailFetcher.load(`/admin/users?index&detail=${encodeURIComponent(detailId)}`);
      revalidator.revalidate();
    } else {
      toast.error(mutate.data.error || 'Không thực hiện được thao tác');
    }
  }, [mutate.state, mutate.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (body: Record<string, unknown>) => mutate.submit(body as any, { method: 'post', encType: 'application/json' });

  const actionsFor = (u: Row): RowAction[] => {
    const can = allowedUserActions(actor, u);
    const out: RowAction[] = [{ label: 'Xem chi tiết', icon: <Eye className="h-4 w-4" />, onSelect: () => setDetailId(u.id) }];
    if (can.role && canUpdate && pickable.length > 0) {
      out.push({
        label: 'Đổi vai trò',
        icon: <UserCog className="h-4 w-4" />,
        onSelect: () => {
          setNextRole(u.role ?? 'user');
          setRoleTarget(u);
        },
      });
    }
    if (can.lock) {
      out.push({
        label: u.status === 'LOCKED' ? 'Mở khoá tài khoản' : 'Khoá tài khoản',
        icon: u.status === 'LOCKED' ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />,
        onSelect: () => setLockTarget(u),
      });
    }
    if (can.delete && canDelete) {
      out.push({
        label: 'Xoá tài khoản',
        icon: <Trash2 className="h-4 w-4" />,
        destructive: true,
        separated: true,
        onSelect: () => setDeleteTarget(u),
      });
    }
    return out;
  };

  const detail = detailFetcher.data?.detail && detailFetcher.data.detail.user.id === detailId ? detailFetcher.data.detail : null;
  const detailRow = users.find((u) => u.id === detailId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-text-main flex items-center gap-2 text-[14px] font-semibold">
          <Users className="text-vca-700 dark:text-gold-300 h-5 w-5" />
          {users.length} tài khoản
          <span className="text-[12.5px] font-normal text-[#7a8196]">
            · Bạn là <b>{roleLabel(actor.role, roles.find((r) => r.slug === actor.role)?.name)}</b>
          </span>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="h-10 w-full rounded-xl sm:w-48" aria-label="Lọc theo vai trò">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả vai trò</SelectItem>
              {roles.map((r) => (
                <SelectItem key={r.slug} value={r.slug}>
                  {roleLabel(r.slug, r.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ListSearch value={searchInput} onChange={setSearchInput} placeholder="Tìm theo tên, email, SĐT…" />
        </div>
      </div>

      <TableShell>
        {list.filtered.length === 0 ? (
          <div className="p-4">
            <EmptyBlock
              icon={<Users className="h-5 w-5" />}
              title={users.length === 0 ? 'Chưa có tài khoản nào' : 'Không tìm thấy tài khoản phù hợp'}
              hint={users.length === 0 ? undefined : 'Thử từ khoá khác hoặc bỏ bộ lọc vai trò.'}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <thead className="border-line border-b bg-[#fafbfd] text-[12px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
                  <tr>
                    <th className="w-14 px-4 py-3 text-center">STT</th>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Số điện thoại</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Ngày tạo</th>
                    <th className="w-14 px-4 py-3" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {list.pageItems.map((u, i) => (
                    <tr
                      key={u.id}
                      onClick={() => setDetailId(u.id)}
                      className="group cursor-pointer transition hover:bg-[#f7f8fb] dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-3 text-center text-[#8a91a5] tabular-nums">{list.offset + i + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9">
                            {u.avatar && <AvatarImage src={u.avatar} alt="" />}
                            <AvatarFallback className="bg-vca-50 text-vca-700 text-[12px] font-semibold dark:bg-white/10 dark:text-white">
                              {initials(u.name, u.email)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="text-text-main truncate font-semibold">
                              {u.name || '—'}
                              {u.id === actor.id && (
                                <span className="bg-vca-50 text-vca-700 ml-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold dark:bg-white/10 dark:text-white">
                                  Bạn
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[12.5px] text-[#7a8196]">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#565d68] tabular-nums dark:text-gray-300">{u.phone || '—'}</td>
                      <td className="px-4 py-3">
                        <RolePill role={u.role} roles={roles} />
                      </td>
                      <td className="px-4 py-3">{statusBadge(u.status)}</td>
                      <td className="px-4 py-3 text-[#7a8196] tabular-nums">{fmtDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowActions actions={actionsFor(u)} label={`Thao tác với ${u.email}`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataPager
              page={list.page}
              pageCount={list.pageCount}
              pageSize={list.pageSize}
              shown={list.filtered.length}
              onPage={list.setPage}
              onPageSize={list.setPageSize}
              unit="tài khoản"
            />
          </>
        )}
      </TableShell>

      {/* Detail sheet */}
      <Sheet open={Boolean(detailId)} onOpenChange={(v) => !v && setDetailId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[480px]">
          <SheetHeader>
            <SheetTitle>Chi tiết tài khoản</SheetTitle>
            <SheetDescription>Thông tin, vai trò, mua hàng và ví của khách.</SheetDescription>
          </SheetHeader>
          <div className="space-y-5 px-4 pb-6">
            {detailFetcher.state === 'loading' && !detail ? (
              <div className="space-y-3" aria-busy="true">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="h-14 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
                ))}
              </div>
            ) : !detail ? (
              <EmptyBlock
                title={detailFetcher.data?.detailError || 'Không tải được thông tin tài khoản'}
                action={
                  detailId ? (
                    <Button
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => detailFetcher.load(`/admin/users?index&detail=${encodeURIComponent(detailId)}`)}
                    >
                      Thử lại
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16">
                    {detail.user.avatar && <AvatarImage src={detail.user.avatar} alt="" />}
                    <AvatarFallback className="bg-vca-50 text-vca-700 text-lg font-semibold dark:bg-white/10 dark:text-white">
                      {initials(detail.user.name, detail.user.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 space-y-1">
                    <div className="text-text-main truncate text-[16px] font-bold">{detail.user.name || '—'}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RolePill role={detail.user.role} roles={roles} />
                      {statusBadge(detail.user.status)}
                    </div>
                  </div>
                </div>

                <dl className="border-line grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 rounded-2xl border p-4 text-[13px]">
                  <dt className="text-[#7a8196]">Email</dt>
                  <dd className="text-text-main break-all">{detail.user.email}</dd>
                  <dt className="text-[#7a8196]">Số điện thoại</dt>
                  <dd className="text-text-main">{detail.user.phone || '—'}</dd>
                  <dt className="text-[#7a8196]">Địa chỉ</dt>
                  <dd className="text-text-main">{detail.user.detailedAddress || 'Chưa cập nhật'}</dd>
                  <dt className="text-[#7a8196]">Ngày tạo</dt>
                  <dd className="text-text-main">{fmtDate(detail.user.createdAt, true)}</dd>
                  <dt className="text-[#7a8196]">Cập nhật gần nhất</dt>
                  <dd className="text-text-main">{fmtDate(detail.user.updatedAt, true)}</dd>
                  {detail.user.status === 'LOCKED' && (
                    <>
                      <dt className="text-[#7a8196]">Khoá lúc</dt>
                      <dd className="text-text-main">{fmtDate(detail.user.lockedAt, true)}</dd>
                    </>
                  )}
                </dl>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Số đơn hàng', value: String(detail.orderCount) },
                    { label: 'Đã chi (đã thanh toán)', value: formatVnd(detail.totalSpent) },
                    { label: 'Số dư ví', value: formatVnd(detail.user.walletBalance) },
                  ].map((s) => (
                    <div key={s.label} className="border-line rounded-2xl border p-3">
                      <div className="text-[11.5px] text-[#7a8196]">{s.label}</div>
                      <div className="text-text-main mt-1 text-[14px] font-bold tabular-nums">{s.value}</div>
                    </div>
                  ))}
                </div>

                <DetailList title="Đơn hàng gần đây" empty="Chưa có đơn hàng">
                  {detail.recentOrders.map((o) => {
                    const m = orderStatusMeta(o.status);
                    return (
                      <li key={o.id} className="flex items-center justify-between gap-2 py-2">
                        <span className="text-text-main font-medium">#{o.orderNumber}</span>
                        <StatusBadge status={o.status} tone={m.tone} label={m.label} />
                        <span className="text-text-main tabular-nums">{formatVnd(o.total)}</span>
                      </li>
                    );
                  })}
                </DetailList>

                <DetailList title="Nạp ví gần đây" empty="Chưa nạp ví lần nào">
                  {detail.topups.map((t) => {
                    const m = TOPUP_STATUS_META[t.status] ?? { label: t.status, tone: 'neutral' as const };
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                        <span className="text-text-main flex items-center gap-1.5">
                          <Wallet className="h-3.5 w-3.5 text-[#8a91a5]" /> {t.code}
                        </span>
                        <StatusBadge status={t.status} tone={m.tone} label={m.label} />
                        <span className="text-text-main tabular-nums">{formatVnd(t.amount)}</span>
                      </li>
                    );
                  })}
                </DetailList>

                <DetailList title="Lần mở túi mù gần đây" empty="Chưa mở túi mù">
                  {detail.pulls.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="text-text-main truncate">{p.cardName}</span>
                      <span className="text-[12px] text-[#7a8196]">{RARITY_META[p.cardRarity]?.label ?? p.cardRarity}</span>
                      <span className="text-[12px] text-[#7a8196] tabular-nums">{fmtDate(p.createdAt)}</span>
                    </li>
                  ))}
                </DetailList>

                {detailRow && (
                  <div className="border-line flex flex-wrap gap-2 border-t pt-4">
                    {actionsFor(detailRow)
                      .filter((a) => a.label !== 'Xem chi tiết')
                      .map((a) => (
                        <Button
                          key={a.label}
                          type="button"
                          variant="outline"
                          onClick={a.onSelect}
                          className={`rounded-xl ${a.destructive ? 'text-red-600 hover:text-red-700' : ''}`}
                        >
                          {a.icon}
                          {a.label}
                        </Button>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Change role */}
      <Dialog open={Boolean(roleTarget)} onOpenChange={(v) => !v && setRoleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Đổi vai trò</DialogTitle>
            <DialogDescription>
              {roleTarget?.name || roleTarget?.email} sẽ được đăng xuất và nhận vai trò mới ở lần đăng nhập tới. Bạn chỉ cấp được
              vai trò ngang hoặc thấp hơn vai trò của mình.
            </DialogDescription>
          </DialogHeader>
          <Select value={nextRole} onValueChange={setNextRole}>
            <SelectTrigger className="h-10 rounded-xl" aria-label="Vai trò mới">
              <SelectValue placeholder="Chọn vai trò" />
            </SelectTrigger>
            <SelectContent>
              {roles
                .filter((r) => pickable.includes(r.slug))
                .map((r) => (
                  <SelectItem key={r.slug} value={r.slug}>
                    {roleLabel(r.slug, r.name)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-xl" onClick={() => setRoleTarget(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              className="bg-vca-900 hover:bg-vca-800 rounded-xl text-white"
              disabled={busy || !nextRole || nextRole === (roleTarget?.role ?? 'user')}
              onClick={() => roleTarget && submit({ intent: 'role', id: roleTarget.id, role: nextRole })}
            >
              {busy ? 'Đang lưu…' : 'Lưu vai trò'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="Xoá tài khoản?"
        description={`Tài khoản ${deleteTarget?.email ?? ''} sẽ bị đăng xuất và không đăng nhập được nữa. Lịch sử đơn hàng vẫn được giữ lại.`}
        confirmLabel="Xoá tài khoản"
        variant="destructive"
        loading={busy}
        onConfirm={() => void (deleteTarget && submit({ intent: 'delete', id: deleteTarget.id }))}
      />

      <ConfirmDialog
        open={Boolean(lockTarget)}
        onOpenChange={(v) => !v && setLockTarget(null)}
        title={lockTarget?.status === 'LOCKED' ? 'Mở khoá tài khoản?' : 'Khoá tài khoản?'}
        description={
          lockTarget?.status === 'LOCKED'
            ? `Cho phép ${lockTarget?.email} đăng nhập lại.`
            : `${lockTarget?.email ?? ''} sẽ bị đăng xuất và không thể đăng nhập cho tới khi được mở khoá.`
        }
        confirmLabel={lockTarget?.status === 'LOCKED' ? 'Mở khoá' : 'Khoá tài khoản'}
        variant={lockTarget?.status === 'LOCKED' ? 'default' : 'destructive'}
        loading={busy}
        onConfirm={() => void (lockTarget && submit({ intent: 'lock', id: lockTarget.id, locked: lockTarget.status !== 'LOCKED' }))}
      />
      {!isSuperadmin(actor.role) && (
        <p className="text-[12px] text-[#9aa1b3]">Khoá / mở khoá tài khoản do quản trị hệ thống thực hiện.</p>
      )}
    </div>
  );
}

function DetailList({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section>
      <h3 className="text-text-main mb-1 text-[13px] font-semibold">{title}</h3>
      {children.length === 0 ? (
        <p className="rounded-xl bg-[#fafbfd] px-3 py-3 text-[12.5px] text-[#9aa1b3] dark:bg-white/[0.03]">{empty}</p>
      ) : (
        <ul className="divide-line divide-y text-[13px]">{children}</ul>
      )}
    </section>
  );
}
