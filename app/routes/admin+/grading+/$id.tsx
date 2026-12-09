import type { Route } from './+types/$id';
import type { GradingIntentResult } from '~/.server/services/grading.service';
import type { GradingStatusCode } from '~/components/admin/grading/grading-status';
import { useEffect, useState } from 'react';
import { data, isRouteErrorResponse, Link, useFetcher, useNavigate, useRouteError } from 'react-router';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  Clock,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Pencil,
  Save,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { getAdminSubmissionDetail, handleGradingAdminIntent } from '~/.server/services/grading.service';
import {
  CARD_LANGUAGES,
  GRADE_OPTIONS,
  GRADING_CLOSED,
  gradingEventLabel,
  gradingStatusHint,
  gradingStatusLabel,
  gradingStatusTone,
  NEXT_STEP_LABEL,
  nextGradingStep,
  serviceLevelLabel,
} from '~/components/admin/grading/grading-status';
import { StatusChangeDialog } from '~/components/admin/grading/StatusChangeDialog';
import { Panel } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { CurrencyInput } from '~/components/ui/currency-input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const submission = await getAdminSubmissionDetail(getDb(context), params.id);
  if (!submission) throw new Response('Không tìm thấy hồ sơ', { status: 404, statusText: 'Không tìm thấy hồ sơ thẩm định' });
  return { submission };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const form = await request.formData();
  form.set('id', params.id);
  const ip = request.headers.get('cf-connecting-ip');
  const { status, body } = await handleGradingAdminIntent(db, user, form, (a) =>
    recordAuditLog(db as any, { actorId: user.id, actorEmail: user.email, resource: 'grading_submissions', ip, ...a }),
  );
  return data<GradingIntentResult>(body, { status });
}

export const meta: Route.MetaFunction = () => [{ title: 'Chi tiết hồ sơ thẩm định — VCA TCG Admin' }];

const fmtDateTime = (v: string | Date | null | undefined) =>
  v
    ? new Date(v).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
const langLabel = (v: string) => CARD_LANGUAGES.find((l) => l.value === v)?.label ?? v;

function parsePayload(p: string | null): Record<string, any> {
  if (!p) return {};
  try {
    return JSON.parse(p) ?? {};
  } catch {
    return {};
  }
}

export default function AdminGradingDetailPage({ loaderData }: Route.ComponentProps) {
  const { submission: s } = loaderData as unknown as { submission: any };
  const navigate = useNavigate();
  const fetcher = useFetcher<GradingIntentResult>();
  const gradeFetcher = useFetcher<GradingIntentResult>();
  const [fee, setFee] = useState<number | undefined>(s.serviceFee ?? undefined);
  const [feePaid, setFeePaid] = useState<boolean>(!!s.feePaid);
  const [statusOpen, setStatusOpen] = useState(false);
  const [preset, setPreset] = useState<GradingStatusCode | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    setFee(s.serviceFee ?? undefined);
    setFeePaid(!!s.feePaid);
  }, [s.serviceFee, s.feePaid]);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (res.ok) {
      toast.success(res.message);
      setStatusOpen(false);
      setDialogError(null);
      if (res.deleted) navigate('/admin/grading');
    } else if (res.intent === 'status' && statusOpen) {
      setDialogError(res.message);
    } else {
      toast.error(res.message);
      setDeleteOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  useEffect(() => {
    if (gradeFetcher.state !== 'idle' || !gradeFetcher.data) return;
    if (gradeFetcher.data.ok) toast.success(gradeFetcher.data.message);
    else toast.error(gradeFetcher.data.message);
  }, [gradeFetcher.state, gradeFetcher.data]);

  const busy = fetcher.state !== 'idle';
  const items: any[] = s.items ?? [];
  const graded = items.filter((i) => i.itemGrade).length;
  const ungraded = items.length - graded;
  const next = nextGradingStep(s.status);
  const blockedReason =
    next === 'CERTIFIED' && ungraded > 0
      ? `Còn ${ungraded} thẻ chưa chấm điểm`
      : next === 'GRADED' && ungraded > 0
        ? `Chấm đủ ${items.length} thẻ để hoàn tất (còn ${ungraded})`
        : null;
  const overdue = s.slaDeadline && new Date(s.slaDeadline).getTime() < Date.now() && !GRADING_CLOSED.includes(s.status);
  const feeDirty = (fee ?? null) !== (s.serviceFee ?? null) || feePaid !== !!s.feePaid;
  const gradeLocked = (it: any) => !!it.certNumber;
  const pendingGrade = (itemId: string) => gradeFetcher.state !== 'idle' && gradeFetcher.formData?.get('itemId') === itemId;

  const openStatus = (p: GradingStatusCode | null) => {
    setDialogError(null);
    setPreset(p);
    setStatusOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Button variant="outline" size="icon" asChild className="shrink-0 rounded-xl">
            <Link to="/admin/grading" aria-label="Về danh sách hồ sơ">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-text-main text-[20px] font-bold">Hồ sơ #{s.submissionNo}</h1>
              <StatusBadge status={s.status} label={gradingStatusLabel(s.status)} tone={gradingStatusTone(s.status)} />
              {overdue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                  <AlertCircle className="h-3 w-3" /> Quá hạn xử lý
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] text-[#7a8196]">{gradingStatusHint(s.status)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => openStatus(null)} className="rounded-xl">
            <ArrowRightLeft className="mr-1.5 h-4 w-4" /> Đổi trạng thái
          </Button>
          {next && (
            <div className="flex flex-col items-end">
              <Button
                type="button"
                disabled={busy || !!blockedReason}
                onClick={() => openStatus(next)}
                className={cn(
                  'rounded-xl font-semibold text-white',
                  next === 'CERTIFIED' || next === 'COMPLETED'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950',
                )}
              >
                {NEXT_STEP_LABEL[next] ?? gradingStatusLabel(next)}
              </Button>
              {blockedReason && <span className="mt-1 text-[11.5px] text-amber-700">{blockedReason}</span>}
            </div>
          )}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon" aria-label="Thao tác khác" className="rounded-xl">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[180px] rounded-xl p-1">
              <DropdownMenuItem
                className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-[13px]"
                onSelect={() => navigate(`/admin/grading/${s.id}/edit`)}
              >
                <Pencil className="h-4 w-4" /> Sửa hồ sơ
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {s.status !== 'CANCELLED' && (
                <DropdownMenuItem
                  className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-[13px] text-red-600 focus:bg-red-50 focus:text-red-700"
                  onSelect={() => openStatus('CANCELLED')}
                >
                  <Ban className="h-4 w-4" /> Huỷ hồ sơ…
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-[13px] text-red-600 focus:bg-red-50 focus:text-red-700"
                onSelect={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" /> Xoá hồ sơ
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {s.status === 'REJECTED' && s.rejectReason && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <span className="font-semibold">Lý do từ chối:</span> {s.rejectReason}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel
            title={`Thẻ cần thẩm định (${items.length})`}
            description={items.length ? `Đã chấm ${graded}/${items.length} thẻ` : undefined}
            actions={
              <Button type="button" variant="outline" size="sm" asChild className="rounded-lg">
                <Link to={`/admin/grading/${s.id}/edit`}>
                  <Pencil className="mr-1 h-3.5 w-3.5" /> Sửa danh sách thẻ
                </Link>
              </Button>
            }
          >
            {items.length === 0 ? (
              <div className="border-line rounded-xl border border-dashed px-4 py-8 text-center text-[13px] text-[#7a8196]">
                Hồ sơ chưa có thẻ nào.{' '}
                <Link to={`/admin/grading/${s.id}/edit`} className="text-vca-700 font-semibold hover:underline">
                  Thêm thẻ
                </Link>
              </div>
            ) : (
              <ul className="divide-line divide-y">
                {items.map((it, idx) => (
                  <li key={it.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-text-main font-semibold">
                        <span className="mr-1.5 text-[12px] font-normal text-[#9aa1b3] tabular-nums">{idx + 1}.</span>
                        {it.cardName}
                      </p>
                      <p className="text-[12px] text-[#7a8196]">
                        {[it.setName, it.cardNumber ? `#${it.cardNumber}` : null, langLabel(it.language), it.year, it.rarity]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {it.conditionNotes && <p className="text-[12px] text-[#9aa1b3]">Tình trạng: {it.conditionNotes}</p>}
                      {it.certNumber && (
                        <a
                          href={`/verify/${it.certNumber}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 hover:underline"
                        >
                          Mã chứng nhận {it.certNumber} <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {pendingGrade(it.id) && <Loader2 className="h-4 w-4 animate-spin text-[#8a91a5]" />}
                      <label className="sr-only" htmlFor={`grade-${it.id}`}>
                        Điểm của thẻ {it.cardName}
                      </label>
                      <select
                        id={`grade-${it.id}`}
                        value={it.itemGrade ?? ''}
                        disabled={gradeLocked(it)}
                        title={gradeLocked(it) ? 'Thẻ đã cấp chứng nhận, không đổi điểm được' : undefined}
                        onChange={(e) =>
                          gradeFetcher.submit({ intent: 'grade', itemId: it.id, grade: e.target.value }, { method: 'post' })
                        }
                        className={cn(
                          'focus:border-vca-500/50 h-9 w-40 cursor-pointer rounded-xl border bg-white px-2.5 text-[13px] outline-none disabled:cursor-not-allowed disabled:opacity-70 dark:bg-white/[0.03]',
                          it.itemGrade
                            ? 'border-emerald-300 font-semibold text-emerald-800 dark:text-emerald-300'
                            : 'border-line text-[#7a8196]',
                        )}
                      >
                        <option value="">Chưa chấm</option>
                        {GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Lịch sử xử lý">
            {(s.events ?? []).length === 0 ? (
              <p className="text-[13px] text-[#7a8196]">Chưa có hoạt động nào.</p>
            ) : (
              <ol className="border-line relative space-y-4 border-l pl-5">
                {s.events.map((ev: any) => {
                  const p = parsePayload(ev.payload);
                  const detail =
                    ev.eventType === 'fee_set'
                      ? `${Number(p.serviceFee ?? 0).toLocaleString('vi-VN')} ₫${p.feePaid === true ? ' · đã thu' : p.feePaid === false ? ' · chưa thu' : ''}`
                      : ev.eventType === 'grade_set'
                        ? `${p.cardName ?? 'Thẻ'}: ${p.grade ?? 'bỏ điểm'}`
                        : [
                            p.note,
                            p.rejectReason && p.rejectReason !== p.note ? p.rejectReason : null,
                            p.trackingCode ? `Mã vận đơn ${p.trackingCode}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');
                  return (
                    <li key={ev.id} className="relative">
                      <span className="bg-vca-500 absolute top-1.5 -left-[25px] h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#171c22]" />
                      <p className="text-text-main text-[13px] font-semibold">{gradingEventLabel(ev.eventType)}</p>
                      {detail && <p className="text-[12.5px] text-[#4b5164] dark:text-gray-300">{detail}</p>}
                      <p className="text-[11.5px] text-[#9aa1b3]">
                        {fmtDateTime(ev.createdAt)} · {ev.actorName ?? (ev.actorRole === 'admin' ? 'Quản trị viên' : 'Khách hàng')}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>

        <aside className="space-y-5">
          <Panel title="Khách hàng">
            <dl className="space-y-2.5 text-[13px]">
              <div>
                <dt className="text-[12px] text-[#7a8196]">Người liên hệ</dt>
                <dd className="text-text-main font-semibold">{s.contactName}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-[#7a8196]">Điện thoại · Email</dt>
                <dd className="text-text-main">
                  <a href={`tel:${s.contactPhone}`} className="hover:underline">
                    {s.contactPhone}
                  </a>
                  {s.contactEmail ? ` · ${s.contactEmail}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[#7a8196]">Địa chỉ gửi trả</dt>
                <dd className="text-text-main">{s.shippingAddress}</dd>
              </div>
              {s.customer && (
                <div>
                  <dt className="text-[12px] text-[#7a8196]">Tài khoản</dt>
                  <dd className="text-text-main">
                    {s.customer.fullName || s.customer.name} · {s.customer.email}
                  </dd>
                </div>
              )}
              {s.customerNote && (
                <div>
                  <dt className="text-[12px] text-[#7a8196]">Yêu cầu của khách</dt>
                  <dd className="text-text-main whitespace-pre-line">{s.customerNote}</dd>
                </div>
              )}
              {s.notes && (
                <div>
                  <dt className="text-[12px] text-[#7a8196]">Ghi chú nội bộ</dt>
                  <dd className="text-text-main whitespace-pre-line">{s.notes}</dd>
                </div>
              )}
            </dl>
          </Panel>

          <Panel title="Phí thẩm định" description={`Gói ${serviceLevelLabel(s.serviceLevel)}`}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetcher.submit({ intent: 'fee', serviceFee: String(fee ?? 0), feePaid: String(feePaid) }, { method: 'post' });
              }}
              className="space-y-3"
            >
              <label htmlFor="gr-fee" className="sr-only">
                Phí thẩm định
              </label>
              <CurrencyInput id="gr-fee" value={fee} onChange={setFee} className="h-10 rounded-xl" />
              <label className="text-text-main flex cursor-pointer items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={feePaid}
                  onChange={(e) => setFeePaid(e.target.checked)}
                  className="accent-vca-700 h-4 w-4"
                />
                Khách đã thanh toán phí
              </label>
              {s.feePaidAt && s.feePaid && <p className="text-[12px] text-[#7a8196]">Thu lúc {fmtDateTime(s.feePaidAt)}</p>}
              <Button type="submit" variant="outline" disabled={busy || !feeDirty} className="w-full rounded-xl">
                {busy && fetcher.formData?.get('intent') === 'fee' ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-4 w-4" />
                )}
                {feeDirty ? 'Lưu phí' : 'Phí đã lưu'}
              </Button>
            </form>
          </Panel>

          <Panel title="Mốc thời gian">
            <dl className="space-y-2 text-[13px]">
              {[
                ['Tạo hồ sơ', s.createdAt],
                ['Khách gửi', s.submittedAt],
                ['Nhận thẻ', s.receivedAt],
                ['Hạn xử lý', s.slaDeadline],
                ['Hoàn tất', s.completedAt],
              ].map(([label, v]) => (
                <div key={label as string} className="flex justify-between gap-3">
                  <dt className="text-[#7a8196]">{label as string}</dt>
                  <dd
                    className={cn(
                      'text-text-main text-right tabular-nums',
                      label === 'Hạn xử lý' && overdue && 'font-semibold text-red-600',
                    )}
                  >
                    {fmtDateTime(v as any)}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between gap-3">
                <dt className="text-[#7a8196]">Mã vận đơn</dt>
                <dd className="text-text-main text-right">{s.trackingCode || '—'}</dd>
              </div>
            </dl>
            {!s.slaDeadline && (
              <p className="mt-3 flex items-center gap-1.5 text-[12px] text-[#9aa1b3]">
                <Clock className="h-3.5 w-3.5" /> Hạn xử lý bắt đầu tính khi xác nhận đã nhận thẻ.
              </p>
            )}
          </Panel>
        </aside>
      </div>

      <StatusChangeDialog
        open={statusOpen}
        onOpenChange={setStatusOpen}
        submissionNo={s.submissionNo}
        current={s.status}
        preset={preset}
        trackingCode={s.trackingCode}
        ungradedCount={ungraded}
        busy={busy}
        serverError={dialogError}
        onSubmit={(v) => fetcher.submit({ intent: 'status', ...v }, { method: 'post' })}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(o) => !busy && setDeleteOpen(o)}
        title={`Xoá hồ sơ #${s.submissionNo}?`}
        description={`Hồ sơ của ${s.contactName} (${items.length} thẻ) sẽ biến mất khỏi danh sách và khỏi tài khoản của khách. Mã chứng nhận đã cấp (nếu có) vẫn tra cứu được. Nếu chỉ muốn dừng xử lý, hãy chọn “Huỷ hồ sơ”.`}
        confirmLabel="Xoá hồ sơ"
        cancelLabel="Giữ lại"
        loading={busy}
        onConfirm={() => fetcher.submit({ intent: 'delete' }, { method: 'post' })}
      />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không mở được hồ sơ thẩm định.</p>
      <p className="mt-1 opacity-80">
        {isRouteErrorResponse(error) ? error.statusText || String(error.data) : 'Vui lòng thử lại sau ít phút.'}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <Button type="button" variant="outline" className="cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
          Tải lại
        </Button>
        <Button asChild className="rounded-xl">
          <Link to="/admin/grading">Về danh sách</Link>
        </Button>
      </div>
    </div>
  );
}
