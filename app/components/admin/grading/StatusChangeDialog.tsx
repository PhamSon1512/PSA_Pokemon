import type { GradingStatusCode } from './grading-status';
import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { FieldError, FieldLabel } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';
import {
  GRADING_STATUSES,
  gradingStatusHint,
  gradingStatusLabel,
  gradingStatusTone,
  isBackwardMove,
  noteRequiredFor,
} from './grading-status';

export type StatusChangeInput = { toStatus: GradingStatusCode; note: string; trackingCode: string };

const fieldCls =
  'w-full rounded-xl border border-line bg-white px-3 text-[13.5px] text-text-main outline-none transition focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 aria-[invalid=true]:border-red-400 dark:bg-white/[0.03]';

/**
 * Move a submission to any status. Backward moves, cancel and reject require a reason;
 * the dialog stays open and keeps the input when the server refuses.
 */
export function StatusChangeDialog({
  open,
  onOpenChange,
  submissionNo,
  current,
  preset,
  trackingCode: initialTracking,
  ungradedCount = 0,
  busy,
  serverError,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  submissionNo: string;
  current: string;
  preset?: GradingStatusCode | null;
  trackingCode?: string | null;
  ungradedCount?: number;
  busy?: boolean;
  serverError?: string | null;
  onSubmit: (v: StatusChangeInput) => void;
}) {
  const [to, setTo] = useState<GradingStatusCode | ''>('');
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTo(preset ?? '');
    setNote('');
    setTracking(initialTracking ?? '');
    setTried(false);
  }, [open, preset, initialTracking]);

  const needNote = !!to && noteRequiredFor(current, to);
  const backward = !!to && isBackwardMove(current, to);
  const showTracking = to === 'RECEIVED' || to === 'RETURNING';
  const errors: Record<string, string> = {};
  if (!to) errors.to = 'Chọn trạng thái mới';
  if (needNote && !note.trim())
    errors.note =
      to === 'CANCELLED'
        ? 'Ghi lý do huỷ để khách hiểu'
        : to === 'REJECTED'
          ? 'Ghi lý do từ chối để khách hiểu'
          : 'Ghi lý do chuyển lùi trạng thái';
  if (to === 'CERTIFIED' && ungradedCount > 0)
    errors.to = `Còn ${ungradedCount} thẻ chưa chấm điểm — chấm đủ rồi mới cấp chứng nhận được`;

  const submit = () => {
    setTried(true);
    if (Object.keys(errors).length || !to) return;
    onSubmit({ toStatus: to, note: note.trim(), trackingCode: tracking.trim() });
  };

  const destructive = to === 'CANCELLED' || to === 'REJECTED';
  const options = GRADING_STATUSES.filter((s) => s !== current);

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Đổi trạng thái hồ sơ #{submissionNo}</DialogTitle>
          <DialogDescription>
            Hiện tại:{' '}
            <StatusBadge
              status={current}
              label={gradingStatusLabel(current)}
              tone={gradingStatusTone(current)}
              className="align-middle"
            />
            . Khách sẽ nhận thông báo về thay đổi này.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel htmlFor="gs-to" required>
              Chuyển sang
            </FieldLabel>
            <select
              id="gs-to"
              autoFocus
              value={to}
              onChange={(e) => setTo(e.target.value as GradingStatusCode)}
              aria-invalid={tried && !!errors.to}
              className={cn(fieldCls, 'h-10 cursor-pointer')}
            >
              <option value="">— Chọn trạng thái —</option>
              {options.map((s) => (
                <option key={s} value={s}>
                  {gradingStatusLabel(s)}
                  {isBackwardMove(current, s) ? ' (lùi lại)' : ''}
                </option>
              ))}
            </select>
            {to && !errors.to && <p className="mt-1 text-[12px] text-[#7a8196]">{gradingStatusHint(to)}</p>}
            <FieldError>{tried ? errors.to : undefined}</FieldError>
          </div>

          {(backward || destructive) && (
            <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {to === 'CANCELLED'
                  ? 'Huỷ hồ sơ: hồ sơ dừng xử lý. Bạn vẫn có thể mở lại sau bằng cách đổi trạng thái.'
                  : to === 'REJECTED'
                    ? 'Từ chối hồ sơ: khách sẽ thấy lý do bạn ghi bên dưới.'
                    : current === 'CERTIFIED' || current === 'RETURNING' || current === 'COMPLETED'
                      ? 'Chuyển lùi sau khi đã cấp chứng nhận: các mã chứng nhận đã cấp vẫn giữ nguyên trên trang tra cứu.'
                      : 'Bạn đang chuyển lùi trạng thái. Lý do sẽ được lưu vào lịch sử hồ sơ.'}
              </span>
            </div>
          )}

          {showTracking && (
            <div>
              <FieldLabel htmlFor="gs-tracking" hint="(không bắt buộc)">
                Mã vận đơn
              </FieldLabel>
              <input
                id="gs-tracking"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="Ví dụ: GHN123456789"
                className={cn(fieldCls, 'h-10')}
              />
            </div>
          )}

          <div>
            <FieldLabel
              htmlFor="gs-note"
              required={needNote}
              hint={needNote ? undefined : '(không bắt buộc)'}
              count={note.length}
              max={500}
            >
              {needNote ? 'Lý do' : 'Ghi chú gửi khách'}
            </FieldLabel>
            <textarea
              id="gs-note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={tried && !!errors.note}
              placeholder={needNote ? 'Ví dụ: Khách yêu cầu chấm lại thẻ số 2' : 'Ví dụ: Đã nhận đủ 3 thẻ, tình trạng tốt'}
              className={cn(fieldCls, 'resize-y py-2.5')}
            />
            <FieldError>{tried ? errors.note : undefined}</FieldError>
          </div>

          {serverError && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300"
            >
              {serverError}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)} className="rounded-xl">
              Đóng
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className={cn(
                'rounded-xl font-semibold text-white',
                destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950',
              )}
            >
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {to === 'CANCELLED'
                ? 'Huỷ hồ sơ'
                : to === 'REJECTED'
                  ? 'Từ chối hồ sơ'
                  : to === 'CERTIFIED'
                    ? 'Cấp chứng nhận'
                    : 'Đổi trạng thái'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
