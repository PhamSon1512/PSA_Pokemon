import type { Route } from './+types/$id_.edit';
import type { SubmissionDraft } from '~/components/admin/grading/grading-status';
import type { SubmissionActionResult } from '~/components/admin/grading/SubmissionForm';
import { data, isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminUpdateSubmission, getAdminSubmissionDetail } from '~/.server/services/grading.service';
import { parseSubmissionDraft } from '~/components/admin/grading/grading-status';
import { SubmissionForm } from '~/components/admin/grading/SubmissionForm';
import { Button } from '~/components/ui/button';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const sub = await getAdminSubmissionDetail(getDb(context), params.id);
  if (!sub) throw new Response('Không tìm thấy hồ sơ', { status: 404, statusText: 'Không tìm thấy hồ sơ thẩm định' });
  const draft: SubmissionDraft = {
    userId: sub.userId,
    contactName: sub.contactName,
    contactPhone: sub.contactPhone,
    contactEmail: sub.contactEmail ?? '',
    shippingAddress: sub.shippingAddress,
    customerNote: sub.customerNote ?? '',
    notes: sub.notes ?? '',
    serviceLevel: sub.serviceLevel ?? 'STANDARD',
    serviceFee: sub.serviceFee ?? null,
    feePaid: !!sub.feePaid,
    trackingCode: sub.trackingCode ?? '',
    items: sub.items.map((i: any) => ({
      id: i.id,
      cardName: i.cardName,
      setName: i.setName,
      cardNumber: i.cardNumber ?? '',
      language: i.language ?? 'Japanese',
      year: i.year ?? '',
      rarity: i.rarity ?? '',
      conditionNotes: i.conditionNotes ?? '',
      frontImageKey: i.frontImageKey ?? null,
      backImageKey: i.backImageKey ?? null,
    })),
  };
  return {
    id: sub.id,
    submissionNo: sub.submissionNo,
    draft,
    customer: sub.customer ? { ...sub.customer, detailedAddress: null } : null,
    lockedItemIds: sub.items.filter((i: any) => i.certNumber).map((i: any) => i.id as string),
  };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const form = await request.formData();
  let draft: SubmissionDraft;
  try {
    draft = parseSubmissionDraft(JSON.parse(String(form.get('payload') ?? '')));
  } catch {
    return data<SubmissionActionResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const db = getDb(context);
  try {
    const res = await adminUpdateSubmission(db, params.id, user.id, draft);
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'GRADING_UPDATED',
      resource: 'grading_submissions',
      resourceId: params.id,
      summary: `Sửa hồ sơ thẩm định #${res?.submissionNo ?? params.id}`,
      ip: request.headers.get('cf-connecting-ip'),
    });
    return data<SubmissionActionResult>({ ok: true, id: params.id, message: 'Đã lưu thay đổi hồ sơ' });
  } catch (e: any) {
    return data<SubmissionActionResult>(
      { ok: false, message: e?.message || 'Không lưu được hồ sơ' },
      { status: e?.statusCode ?? 500 },
    );
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Sửa hồ sơ thẩm định — VCA TCG Admin' }];

export default function AdminGradingEditPage({ loaderData }: Route.ComponentProps) {
  const { id, submissionNo, draft, customer, lockedItemIds } = loaderData;
  return (
    <SubmissionForm
      key={id}
      mode="edit"
      initial={draft}
      initialCustomer={customer}
      lockedItemIds={lockedItemIds}
      submissionNo={submissionNo}
      cancelTo={`/admin/grading/${id}`}
    />
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không mở được hồ sơ.</p>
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
