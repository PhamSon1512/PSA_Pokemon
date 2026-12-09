import type { Route } from './+types/grading';
import { Link } from 'react-router';
import { Award, FileCheck2, Plus, ShieldCheck } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { listUserSubmissions } from '~/.server/services/grading.service';
import { Button } from '~/components/ui/button';
import { ListPager, ListSearch, useListControls } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context);
  const submissions = await listUserSubmissions(db, user.id);
  return Response.json({ submissions }, headers ? { headers } : undefined);
}

export default function AccountGradingPage({ loaderData }: Route.ComponentProps) {
  const { submissions } = loaderData as unknown as { submissions: any[] };
  const list = useListControls(submissions, (x: any) => [
    x.submissionNo,
    x.status,
    new Date(x.createdAt).toLocaleDateString('vi-VN'),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-vca-950 text-xl font-bold dark:text-white">Hồ sơ thẩm định của tôi</h2>
        <Button asChild size="sm" className="bg-brand hover:bg-brand-dark rounded-xl font-bold text-white">
          <Link to="/grading/submit">
            <Plus className="mr-1.5 h-4 w-4" /> Gửi thẻ thẩm định
          </Link>
        </Button>
      </div>

      {submissions.length === 0 ? (
        <div className="border-line flex flex-col items-center justify-center rounded-2xl border border-dashed bg-white p-12 text-center dark:border-white/10 dark:bg-[#171c22]">
          <ShieldCheck className="text-muted-foreground mb-3 h-10 w-10 opacity-50" />
          <p className="text-muted-foreground text-sm">Bạn chưa gửi hồ sơ thẩm định nào.</p>
          <Button asChild className="bg-brand hover:bg-brand-dark mt-4 rounded-xl font-bold text-white">
            <Link to="/grading/submit">Tạo hồ sơ thẩm định đầu tiên</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm mã hồ sơ, trạng thái, ngày" />
          {list.filtered.length === 0 && (
            <p className="rounded-2xl bg-[#f7f8fb] p-8 text-center text-[13px] text-[#7a8196] dark:bg-white/[0.03]">
              Không có hồ sơ khớp &ldquo;{list.query}&rdquo;
            </p>
          )}
          {list.pageItems.map((sub: any) => (
            <Link
              key={sub.id}
              to={`/account/grading/${sub.id}`}
              className="border-line hover:border-brand/40 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs transition-all dark:border-white/10 dark:bg-[#171c22]"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-black dark:text-white">#{sub.submissionNo}</span>
                  <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
                    {sub.itemCount} thẻ
                  </span>
                </div>
                <div className="text-muted-foreground mt-1 text-xs">Tạo lúc {new Date(sub.createdAt).toLocaleString('vi-VN')}</div>
              </div>
              <div className="flex items-center gap-3">
                {sub.serviceFee != null && (
                  <span className="text-sm font-bold dark:text-white">{sub.serviceFee.toLocaleString('vi-VN')} ₫</span>
                )}
                <StatusBadge status={sub.status} />
              </div>
            </Link>
          ))}
          <ListPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            unit="hồ sơ"
          />
        </div>
      )}
    </div>
  );
}
