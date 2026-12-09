import type { Route } from './+types/_index';
import type { RowAction } from '~/components/admin/kit';
import { useEffect, useMemo, useState } from 'react';
import { data, redirect, useFetcher, useRevalidator } from 'react-router';
import { KeyRound, Lock, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { enforce, ensurePolicies } from '~/.server/rbac';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { ensurePermissionCatalog } from '~/.server/services/rbac-seed.service';
import { deleteStaffRole, listRolesForMatrix, saveStaffRole } from '~/.server/services/role.service';
import { CountedTextarea, FieldError, FieldLabel, RowActions, SelectBox, slugifyVi } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Input } from '~/components/ui/input';
import { EmptyBlock } from '~/components/ui/list-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { ACTION_LABELS, ACTION_ORDER, ADMIN_MODULES, ALL_CELLS, cellKey, pairsForCells, summarizeCells } from '~/lib/rbac-catalog';
import { isAdminRole, roleLabel } from '~/lib/roles';

type RoleRow = Awaited<ReturnType<typeof listRolesForMatrix>>[number];

/** Admins and superadmins manage staff roles; custom staff never reach this page. */
async function requireRoleManager(request: Request, context: Route.LoaderArgs['context']) {
  const session = await requireAdminSession(request, context);
  if (!isAdminRole(session.user.role)) throw redirect('/admin');
  return session;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user } = await requireRoleManager(request, context);
  const db = getDb(context);
  await ensurePermissionCatalog(db);
  await ensurePolicies(db);
  const roles = await listRolesForMatrix(db);
  // Cells the actor may hand out = cells whose every permission the actor holds.
  const grantable = ALL_CELLS.filter((c) =>
    pairsForCells([c]).every((p) => enforce(user.role, p.resource.replace(/\/\*$/, ''), p.action)),
  );
  return { roles, grantable, actorRole: user.role };
}

type ActionBody =
  | { intent: 'save'; mode: 'create' | 'update'; slug: string; name: string; description?: string; cells: string[] }
  | { intent: 'delete'; slug: string; moveUsers?: boolean };

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireRoleManager(request, context);
  const db = getDb(context);
  const body = (await request.json().catch(() => null)) as ActionBody | null;
  if (!body || typeof body.slug !== 'string') return data({ ok: false, error: 'Yêu cầu không hợp lệ' }, { status: 400 });
  const ip = request.headers.get('cf-connecting-ip');
  try {
    if (body.intent === 'save') {
      const cells = Array.isArray(body.cells) ? body.cells.map(String) : [];
      const saved = await saveStaffRole(db, user.role, {
        mode: body.mode === 'update' ? 'update' : 'create',
        slug: body.slug,
        name: String(body.name ?? ''),
        description: body.description,
        cells,
      });
      await recordAuditLog(db as any, {
        actorId: user.id,
        actorEmail: user.email,
        action: body.mode === 'update' ? 'role.updated' : 'role.created',
        resource: 'roles',
        resourceId: saved.slug,
        summary: `${body.mode === 'update' ? 'Cập nhật' : 'Tạo'} vai trò "${saved.name}" (${summarizeCells(cells) || 'không có quyền'})`,
        metadata: { cells },
        ip,
      });
      return { ok: true, message: body.mode === 'update' ? 'Đã lưu vai trò' : 'Đã tạo vai trò', slug: saved.slug };
    }
    if (body.intent === 'delete') {
      const res = await deleteStaffRole(db, user.role, body.slug, { moveUsers: Boolean(body.moveUsers) });
      await recordAuditLog(db as any, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'role.deleted',
        resource: 'roles',
        resourceId: body.slug,
        summary: `Xoá vai trò "${res.name}"${res.moved ? `, chuyển ${res.moved} tài khoản về Khách hàng` : ''}`,
        ip,
      });
      return { ok: true, message: res.moved ? `Đã xoá vai trò, ${res.moved} tài khoản chuyển về Khách hàng` : 'Đã xoá vai trò' };
    }
    return data({ ok: false, error: 'Thao tác không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' && err.statusCode < 500 ? err.statusCode : 500;
    return data(
      {
        ok: false,
        error: status === 500 ? 'Có lỗi xảy ra, vui lòng thử lại' : String(err.message),
        field: err?.context?.field as string | undefined,
      },
      { status },
    );
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Vai trò & Phân quyền — VCA TCG Admin' }];

type Editor = {
  mode: 'create' | 'update' | 'view';
  slug: string;
  name: string;
  description: string;
  cells: Set<string>;
  slugEdited: boolean;
};

const emptyEditor = (): Editor => ({ mode: 'create', slug: '', name: '', description: '', cells: new Set(), slugEdited: false });

export default function AdminRolesPage({ loaderData }: Route.ComponentProps) {
  const { roles, grantable } = loaderData as unknown as { roles: RoleRow[]; grantable: string[]; actorRole: string };
  const revalidator = useRevalidator();
  const fetcher = useFetcher<{ ok: boolean; message?: string; error?: string; field?: string }>();
  const busy = fetcher.state !== 'idle';

  const [editor, setEditor] = useState<Editor | null>(null);
  const [errors, setErrors] = useState<{ name?: string; slug?: string; form?: string }>({});
  const [template, setTemplate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);
  const grantSet = useMemo(() => new Set(grantable), [grantable]);

  const custom = roles.filter((r) => !r.builtin);
  const builtin = ['superadmin', 'admin', 'user'].map((s) => roles.find((r) => r.slug === s)).filter(Boolean) as RoleRow[];

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.ok) {
      toast.success(fetcher.data.message || 'Đã lưu');
      setEditor(null);
      setDeleteTarget(null);
      revalidator.revalidate();
    } else {
      const msg = fetcher.data.error || 'Không lưu được';
      if (fetcher.data.field === 'slug' || fetcher.data.field === 'name') setErrors({ [fetcher.data.field]: msg });
      else if (editor) setErrors({ form: msg });
      toast.error(msg);
    }
  }, [fetcher.state, fetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setErrors({});
    setTemplate('');
    setEditor(emptyEditor());
  };
  const openRole = (r: RoleRow) => {
    setErrors({});
    setTemplate('');
    setEditor({
      mode: r.builtin ? 'view' : 'update',
      slug: r.slug,
      name: r.name,
      description: r.description ?? '',
      cells: new Set(r.cells),
      slugEdited: true,
    });
  };

  const readOnly = editor?.mode === 'view';
  const setCells = (fn: (s: Set<string>) => void) =>
    setEditor((e) => {
      if (!e) return e;
      const next = new Set(e.cells);
      fn(next);
      return { ...e, cells: next };
    });
  const toggleCell = (c: string) => setCells((s) => (s.has(c) ? s.delete(c) : s.add(c)));
  const moduleCells = (key: string) =>
    ACTION_ORDER.filter((a) => ADMIN_MODULES.find((m) => m.key === key)?.actions[a])
      .map((a) => cellKey(key, a))
      .filter((c) => grantSet.has(c));
  const toggleGroup = (cells: string[]) =>
    setCells((s) => {
      const all = cells.every((c) => s.has(c));
      cells.forEach((c) => (all ? s.delete(c) : s.add(c)));
    });

  const applyTemplate = (slug: string) => {
    setTemplate(slug);
    const r = roles.find((x) => x.slug === slug);
    if (!r) return;
    setCells((s) => {
      s.clear();
      r.cells.filter((c) => grantSet.has(c)).forEach((c) => s.add(c));
    });
  };

  const save = () => {
    if (!editor || readOnly) return;
    const name = editor.name.trim();
    const slug = editor.slug.trim();
    const next: typeof errors = {};
    if (name.length < 2) next.name = 'Nhập tên vai trò (ít nhất 2 ký tự)';
    if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(slug)) next.slug = 'Mã chỉ gồm chữ thường không dấu, số, dấu gạch (2–48 ký tự)';
    else if (['superadmin', 'admin', 'user'].includes(slug)) next.slug = 'Mã này dành cho vai trò mặc định, hãy chọn mã khác';
    else if (editor.mode === 'create' && roles.some((r) => r.slug === slug)) next.slug = 'Mã vai trò này đã có, hãy đổi mã khác';
    setErrors(next);
    if (Object.keys(next).length) return;
    fetcher.submit(
      { intent: 'save', mode: editor.mode, slug, name, description: editor.description.trim(), cells: [...editor.cells] } as any,
      { method: 'post', encType: 'application/json' },
    );
  };

  const roleActions = (r: RoleRow): RowAction[] =>
    r.builtin
      ? [{ label: 'Xem quyền', icon: <KeyRound className="h-4 w-4" />, onSelect: () => openRole(r) }]
      : [
          { label: 'Sửa vai trò', icon: <Pencil className="h-4 w-4" />, onSelect: () => openRole(r) },
          {
            label: 'Xoá vai trò',
            icon: <Trash2 className="h-4 w-4" />,
            destructive: true,
            separated: true,
            onSelect: () => setDeleteTarget(r),
          },
        ];

  const RoleCard = ({ r }: { r: RoleRow }) => (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openRole(r)}
      onKeyDown={(e) => e.key === 'Enter' && openRole(r)}
      className="group border-line hover:border-vca-500/40 flex cursor-pointer items-start justify-between gap-3 rounded-2xl border bg-white p-4 transition hover:shadow-xs dark:border-white/10 dark:bg-[#171c22]"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="text-vca-700 dark:text-gold-300 h-4 w-4" />
          <span className="text-text-main font-semibold">{r.builtin ? roleLabel(r.slug) : r.name}</span>
          {r.builtin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-white/5 dark:text-gray-300">
              <Lock className="h-3 w-3" /> Mặc định
            </span>
          )}
        </div>
        <p className="text-[12.5px] text-[#7a8196]">
          {r.slug === 'superadmin'
            ? 'Nhà phát triển: toàn quyền, cấu hình hệ thống. Chỉ cấp bằng script.'
            : r.slug === 'admin'
              ? 'Vận hành website: toàn quyền trừ khu vực hệ thống.'
              : r.slug === 'user'
                ? 'Khách mua hàng, không vào được trang quản trị.'
                : r.description || summarizeCells(r.cells) || 'Chưa có quyền nào'}
        </p>
        <p className="flex items-center gap-1 text-[12px] text-[#9aa1b3]">
          <Users className="h-3 w-3" /> {r.userCount} tài khoản
          {!r.builtin && r.cells.length > 0 && <> · {r.cells.length} quyền</>}
        </p>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <RowActions actions={roleActions(r)} label={`Thao tác với vai trò ${r.name}`} />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-text-main text-xl font-bold">Vai trò &amp; Phân quyền</h1>
          <p className="text-[13px] text-[#7a8196]">
            Tạo vai trò cho nhân viên (kho, chăm sóc khách, thẩm định…) và chọn những mục họ được xem hoặc thao tác.
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="bg-vca-900 hover:bg-vca-800 rounded-xl font-semibold text-white">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm vai trò
        </Button>
      </div>

      <section className="space-y-3">
        <h2 className="text-[13px] font-semibold text-[#6b7287]">Vai trò nhân viên</h2>
        {custom.length === 0 ? (
          <EmptyBlock
            icon={<KeyRound className="h-5 w-5" />}
            title="Chưa có vai trò nhân viên nào"
            hint="Ví dụ: “Nhân viên kho” chỉ xem và cập nhật đơn hàng, giao thẻ."
            action={
              <Button type="button" variant="outline" className="rounded-xl" onClick={openCreate}>
                <Plus className="mr-1.5 h-4 w-4" /> Tạo vai trò đầu tiên
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {custom.map((r) => (
              <RoleCard key={r.slug} r={r} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-[13px] font-semibold text-[#6b7287]">Vai trò mặc định (không sửa được)</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {builtin.map((r) => (
            <RoleCard key={r.slug} r={r} />
          ))}
        </div>
      </section>

      <Sheet open={Boolean(editor)} onOpenChange={(v) => !v && !busy && setEditor(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[760px]">
          <SheetHeader>
            <SheetTitle>
              {editor?.mode === 'create'
                ? 'Thêm vai trò nhân viên'
                : editor?.mode === 'update'
                  ? 'Sửa vai trò'
                  : `Quyền của vai trò ${roleLabel(editor?.slug)}`}
            </SheetTitle>
            <SheetDescription>
              {readOnly
                ? 'Vai trò mặc định của hệ thống, chỉ xem.'
                : 'Tích chọn những mục nhân viên được xem, thêm, sửa hoặc xoá. Bạn chỉ cấp được quyền mà chính bạn đang có.'}
            </SheetDescription>
          </SheetHeader>
          {editor && (
            <div className="space-y-5 px-4 pb-4">
              {!readOnly && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="role-name" required count={editor.name.length} max={60}>
                      Tên vai trò
                    </FieldLabel>
                    <Input
                      id="role-name"
                      value={editor.name}
                      maxLength={60}
                      placeholder="VD: Nhân viên kho"
                      aria-invalid={Boolean(errors.name) || undefined}
                      onChange={(e) => {
                        const name = e.target.value;
                        setErrors((x) => ({ ...x, name: undefined }));
                        setEditor((ed) =>
                          ed ? { ...ed, name, slug: ed.mode === 'create' && !ed.slugEdited ? slugifyVi(name) : ed.slug } : ed,
                        );
                      }}
                      className="h-10 rounded-xl"
                    />
                    <FieldError>{errors.name}</FieldError>
                  </div>
                  <div>
                    <FieldLabel
                      htmlFor="role-slug"
                      hint={editor.mode === 'create' ? '(tự tạo từ tên)' : '(không đổi được sau khi tạo)'}
                    >
                      Mã vai trò
                    </FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="role-slug"
                        value={editor.slug}
                        readOnly={editor.mode !== 'create' || !editor.slugEdited}
                        maxLength={48}
                        aria-invalid={Boolean(errors.slug) || undefined}
                        onChange={(e) => {
                          setErrors((x) => ({ ...x, slug: undefined }));
                          setEditor((ed) => (ed ? { ...ed, slug: e.target.value.toLowerCase() } : ed));
                        }}
                        className={`h-10 rounded-xl font-mono text-[13px] ${editor.mode !== 'create' || !editor.slugEdited ? 'bg-[#f5f6fa] text-[#6b7287] dark:bg-white/5' : ''}`}
                      />
                      {editor.mode === 'create' && (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 rounded-xl"
                          onClick={() =>
                            setEditor((ed) =>
                              ed ? { ...ed, slugEdited: !ed.slugEdited, slug: ed.slugEdited ? slugifyVi(ed.name) : ed.slug } : ed,
                            )
                          }
                        >
                          {editor.slugEdited ? 'Tự động' : 'Sửa'}
                        </Button>
                      )}
                    </div>
                    <FieldError>{errors.slug}</FieldError>
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel htmlFor="role-desc">Mô tả</FieldLabel>
                    <CountedTextarea
                      id="role-desc"
                      rows={2}
                      max={200}
                      value={editor.description}
                      placeholder="VD: Đóng gói, cập nhật trạng thái đơn và giao thẻ"
                      onChange={(v) => setEditor((ed) => (ed ? { ...ed, description: v } : ed))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel hint="(tích sẵn quyền giống vai trò đã chọn, bạn sửa lại được)">Bắt đầu từ vai trò</FieldLabel>
                    <Select value={template} onValueChange={applyTemplate}>
                      <SelectTrigger className="h-10 rounded-xl sm:w-72" aria-label="Bắt đầu từ vai trò">
                        <SelectValue placeholder="Chọn vai trò mẫu (không bắt buộc)" />
                      </SelectTrigger>
                      <SelectContent>
                        {roles
                          .filter((r) => r.slug !== 'superadmin' && r.slug !== editor.slug)
                          .map((r) => (
                            <SelectItem key={r.slug} value={r.slug}>
                              {r.builtin ? roleLabel(r.slug) : r.name}
                              {r.slug === 'admin' ? ' (tất cả quyền)' : r.slug === 'user' ? ' (không quyền nào)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {editor.slug === 'superadmin' || editor.slug === 'admin' ? (
                <p className="border-line rounded-2xl border bg-[#fafbfd] p-4 text-[13px] text-[#565d68] dark:bg-white/[0.03] dark:text-gray-300">
                  {editor.slug === 'superadmin'
                    ? 'Toàn quyền, gồm cả cấu hình hệ thống, vai trò và nhật ký hệ thống.'
                    : 'Toàn quyền ở mọi mục bên dưới. Không vào được cấu hình hệ thống và nhật ký hệ thống.'}
                </p>
              ) : editor.slug === 'user' ? (
                <p className="border-line rounded-2xl border bg-[#fafbfd] p-4 text-[13px] text-[#565d68] dark:bg-white/[0.03] dark:text-gray-300">
                  Khách hàng chỉ mua hàng, nạp ví, mở túi mù trên website. Không vào được trang quản trị.
                </p>
              ) : (
                <div className="border-line overflow-hidden rounded-2xl border">
                  <table className="w-full text-[13px]">
                    <thead className="border-line border-b bg-[#fafbfd] text-[12px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Mục quản trị</th>
                        {ACTION_ORDER.map((a) => {
                          const col = ADMIN_MODULES.filter((m) => m.actions[a])
                            .map((m) => cellKey(m.key, a))
                            .filter((c) => grantSet.has(c));
                          return (
                            <th key={a} className="w-20 px-2 py-2.5 text-center">
                              <div className="flex flex-col items-center gap-1">
                                {ACTION_LABELS[a]}
                                {!readOnly && col.length > 0 && (
                                  <SelectBox
                                    label={`Chọn cả cột ${ACTION_LABELS[a]}`}
                                    checked={col.every((c) => editor.cells.has(c))}
                                    indeterminate={col.some((c) => editor.cells.has(c))}
                                    onChange={() => toggleGroup(col)}
                                  />
                                )}
                              </div>
                            </th>
                          );
                        })}
                        <th className="w-24 px-2 py-2.5 text-center">Cả nhóm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-line divide-y">
                      {ADMIN_MODULES.map((m) => {
                        const row = moduleCells(m.key);
                        return (
                          <tr key={m.key} className="hover:bg-[#f7f8fb] dark:hover:bg-white/[0.03]">
                            <td className="px-4 py-2.5">
                              <div className="text-text-main font-semibold">{m.label}</div>
                              <div className="text-[12px] text-[#9aa1b3]">{m.hint}</div>
                            </td>
                            {ACTION_ORDER.map((a) => {
                              const c = cellKey(m.key, a);
                              if (!m.actions[a]) {
                                return (
                                  <td key={a} className="text-center text-[#c4c8d3]" title="Mục này không có thao tác này">
                                    —
                                  </td>
                                );
                              }
                              const allowed = grantSet.has(c);
                              return (
                                <td key={a} className="text-center">
                                  <input
                                    type="checkbox"
                                    aria-label={`${m.label}: ${ACTION_LABELS[a]}`}
                                    checked={editor.cells.has(c)}
                                    disabled={readOnly || !allowed}
                                    title={!allowed ? 'Bạn không có quyền này nên không cấp được' : undefined}
                                    onChange={() => toggleCell(c)}
                                    className="border-line accent-vca-700 h-4 w-4 cursor-pointer rounded disabled:cursor-not-allowed disabled:opacity-40"
                                  />
                                </td>
                              );
                            })}
                            <td className="text-center">
                              {!readOnly && row.length > 0 && (
                                <SelectBox
                                  label={`Chọn cả nhóm ${m.label}`}
                                  checked={row.every((c) => editor.cells.has(c))}
                                  indeterminate={row.some((c) => editor.cells.has(c))}
                                  onChange={() => toggleGroup(row)}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {!readOnly &&
                editor.cells.size > 0 &&
                [...editor.cells].some((c) => !c.endsWith(':view') && !editor.cells.has(c.replace(/:\w+$/, ':view'))) && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                    Lưu ý: có mục được Thêm/Sửa/Xoá nhưng chưa được Xem — nhân viên sẽ không mở được trang đó. Nên tích thêm cột
                    “Xem”.
                  </p>
                )}
              {!readOnly && editor.cells.size === 0 && (
                <p className="text-[12.5px] text-[#7a8196]">
                  Chưa chọn quyền nào: tài khoản giữ vai trò này sẽ không vào được trang quản trị.
                </p>
              )}
              <FieldError>{errors.form}</FieldError>
            </div>
          )}
          <SheetFooter className="border-line flex-row justify-end gap-2 border-t">
            <Button type="button" variant="outline" className="rounded-xl" onClick={() => setEditor(null)} disabled={busy}>
              {readOnly ? 'Đóng' : 'Huỷ'}
            </Button>
            {!readOnly && (
              <Button
                type="button"
                className="bg-vca-900 hover:bg-vca-800 rounded-xl font-semibold text-white"
                onClick={save}
                disabled={busy}
              >
                {busy ? 'Đang lưu…' : editor?.mode === 'create' ? 'Tạo vai trò' : 'Lưu thay đổi'}
              </Button>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title={`Xoá vai trò “${deleteTarget?.name ?? ''}”?`}
        description={
          deleteTarget && deleteTarget.userCount > 0
            ? `Đang có ${deleteTarget.userCount} tài khoản giữ vai trò này. Khi xoá, các tài khoản đó sẽ chuyển về Khách hàng, bị đăng xuất và mất quyền vào trang quản trị.`
            : 'Vai trò sẽ bị xoá vĩnh viễn. Không có tài khoản nào đang giữ vai trò này.'
        }
        confirmLabel={
          deleteTarget && deleteTarget.userCount > 0 ? `Chuyển ${deleteTarget.userCount} tài khoản & xoá` : 'Xoá vai trò'
        }
        variant="destructive"
        loading={busy}
        onConfirm={() =>
          void (
            deleteTarget &&
            fetcher.submit({ intent: 'delete', slug: deleteTarget.slug, moveUsers: deleteTarget.userCount > 0 } as any, {
              method: 'post',
              encType: 'application/json',
            })
          )
        }
      />
    </div>
  );
}
