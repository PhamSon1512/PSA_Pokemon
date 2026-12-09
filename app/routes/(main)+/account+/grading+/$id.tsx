import type { Route } from './+types/$id';
import { useState } from 'react';
import { Link, useRevalidator } from 'react-router';
import { Award, ChevronLeft, ShieldCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { getSubmissionDetail } from '~/.server/services/grading.service';
import { getWalletBalance } from '~/.server/services/wallet.service';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { StatusBadge } from '~/components/ui/status-badge';
import { PayWithWalletButton } from '~/components/wallet/PayWithWalletButton';
import { apiErrorMessage, http } from '~/lib/http';
import { isAdminRole } from '~/lib/roles';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context);
  const submission = await getSubmissionDetail(db, params.id, user.id, isAdminRole(user.role));
  if (!submission) throw new Response('Không tìm thấy hồ sơ thẩm định', { status: 404 });
  const walletBalance = await getWalletBalance(db as any, user.id).catch(() => 0);
  return Response.json({ submission, walletBalance }, headers ? { headers } : undefined);
}

export default function AccountGradingDetailPage({ loaderData }: Route.ComponentProps) {
  const { submission, walletBalance } = loaderData as unknown as { submission: any; walletBalance: number };
  const revalidator = useRevalidator();
  const [cancelOpen, setCancelOpen] = useState(false);

  const canCancel = ['DRAFT', 'SUBMITTED'].includes(submission.status);

  const handleCancel = async () => {
    try {
      await http.post(`/api/grading/submissions/${submission.id}/cancel`, {});
      toast.success('Đã hủy hồ sơ thẩm định');
      setCancelOpen(false);
      revalidator.revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể hủy hồ sơ'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="rounded-xl">
          <Link to="/account/grading">
            <ChevronLeft className="mr-1 h-4 w-4" /> Hồ sơ của tôi
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          <StatusBadge status={submission.status} />
          {canCancel && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(true)}
              className="rounded-xl border-red-200 text-red-600"
            >
              <XCircle className="mr-1.5 h-4 w-4" /> Hủy hồ sơ
            </Button>
          )}
        </div>
      </div>

      <div className="border-line rounded-2xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
        <h2 className="text-vca-950 text-xl font-bold dark:text-white">Hồ sơ #{submission.submissionNo}</h2>
        <div className="text-muted-foreground mt-2 flex flex-wrap gap-4 text-xs">
          <span>
            Người gửi: {submission.contactName} ({submission.contactPhone})
          </span>
          {submission.serviceFee != null && (
            <span>
              Phí thẩm định: <strong className="text-brand-dark">{submission.serviceFee.toLocaleString('vi-VN')} ₫</strong>
            </span>
          )}
        </div>

        {submission.serviceFee != null &&
          submission.serviceFee > 0 &&
          !submission.feePaid &&
          !['CANCELLED', 'REJECTED'].includes(submission.status) && (
            <div className="mt-4">
              <PayWithWalletButton
                kind="grading"
                id={submission.id}
                amount={submission.serviceFee}
                balance={walletBalance}
                label={`Thanh toán phí thẩm định bằng ví`}
                onPaid={() => revalidator.revalidate()}
              />
            </div>
          )}
        {submission.feePaid && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700">
            Đã thanh toán phí thẩm định
          </div>
        )}

        <div className="mt-6 space-y-3">
          <h3 className="text-muted-foreground text-sm font-bold uppercase">Danh sách thẻ ({submission.items?.length || 0})</h3>
          {submission.items?.map((item: any) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 dark:border-white/10"
            >
              <div>
                <div className="font-bold dark:text-white">{item.cardName}</div>
                <div className="text-muted-foreground text-xs">
                  {item.setName} {item.cardNumber ? `#${item.cardNumber}` : ''} • {item.language}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {item.itemGrade && (
                  <span className="bg-vca-100 text-vca-800 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-black">
                    <Award className="h-3.5 w-3.5" /> {item.itemGrade}
                  </span>
                )}
                {item.certNumber && (
                  <Button variant="outline" size="sm" asChild className="rounded-xl text-xs font-bold">
                    <Link to={`/verify/${item.certNumber}`}>
                      <ShieldCheck className="mr-1 h-3.5 w-3.5 text-emerald-600" /> #{item.certNumber}
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Hủy hồ sơ thẩm định?"
        description="Bạn có chắc chắn muốn hủy hồ sơ này?"
        confirmLabel="Xác nhận hủy"
        variant="destructive"
        onConfirm={handleCancel}
      />
    </div>
  );
}
