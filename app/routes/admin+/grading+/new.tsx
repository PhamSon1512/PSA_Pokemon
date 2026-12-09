import type { Route } from './+types/new';
import type { SubmissionDraft } from '~/components/admin/grading/grading-status';
import type { SubmissionActionResult } from '~/components/admin/grading/SubmissionForm';
import { data } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminCreateSubmission, searchGradingCustomers } from '~/.server/services/grading.service';
import { parseSubmissionDraft } from '~/components/admin/grading/grading-status';
import { SubmissionForm } from '~/components/admin/grading/SubmissionForm';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const url = new URL(request.url);
  // Customer picker (also used by the edit page): /admin/grading/new?customers=<term>
  if (url.searchParams.has('customers')) {
    const customers = await searchGradingCustomers(getDb(context), url.searchParams.get('customers') ?? '');
    return { customers };
  }
  return { customers: null };
}

export async function action({ request, context }: Route.ActionArgs) {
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
    const res = await adminCreateSubmission(db, user.id, draft);
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'GRADING_CREATED',
      resource: 'grading_submissions',
      resourceId: res.id,
      summary: `Tạo hồ sơ thẩm định #${res.submissionNo} thay khách ${draft.contactName} (${draft.items.length} thẻ)`,
      ip: request.headers.get('cf-connecting-ip'),
    });
    return data<SubmissionActionResult>({ ok: true, id: res.id, message: `Đã tạo hồ sơ #${res.submissionNo}` });
  } catch (e: any) {
    return data<SubmissionActionResult>(
      { ok: false, message: e?.message || 'Không tạo được hồ sơ' },
      { status: e?.statusCode ?? 500 },
    );
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Tạo hồ sơ thẩm định — VCA TCG Admin' }];

const EMPTY: SubmissionDraft = {
  userId: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  shippingAddress: '',
  customerNote: '',
  notes: '',
  serviceLevel: 'STANDARD',
  serviceFee: null,
  feePaid: false,
  trackingCode: '',
  initialStatus: 'SUBMITTED',
  items: [],
};

export default function AdminGradingNewPage() {
  return <SubmissionForm mode="create" initial={EMPTY} initialCustomer={null} cancelTo="/admin/grading" />;
}
