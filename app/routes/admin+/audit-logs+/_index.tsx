import type { Route } from './+types/_index';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { History, Search } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireSuperadminSession } from '~/.server/guard';
import { listAuditLogs } from '~/.server/services/audit-log.service';
import { useDebounced } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireSuperadminSession(request, context);
  const url = new URL(request.url);
  const resource = url.searchParams.get('resource') ?? 'all';
  const search = url.searchParams.get('q') ?? '';
  const cursor = url.searchParams.get('cursor') ?? undefined;

  const db = getDb(context);
  const { items, nextCursor } = await listAuditLogs(db, { resource, search, cursor, limit: 40 });
  return { items, nextCursor, filters: { resource, search } };
}

export const meta: Route.MetaFunction = () => [{ title: 'Nhật ký Hệ thống — VCA TCG Admin' }];

export default function AdminAuditLogsPage({ loaderData }: Route.ComponentProps) {
  const { items, nextCursor, filters } = loaderData as unknown as {
    items: any[];
    nextCursor: string | null;
    filters: { resource: string; search: string };
  };
  const [searchParams, setSearchParams] = useSearchParams();

  const updateFilter = (key: string, val: string) => {
    const next = new URLSearchParams(searchParams);
    next.delete('cursor');
    if (!val || val === 'all') next.delete(key);
    else next.set(key, val);
    setSearchParams(next);
  };

  // Automatic search: debounce typing, then replace `q` in the URL (no history spam) and restart paging.
  const [query, setQuery] = useState(filters.search);
  const debouncedQuery = useDebounced(query.trim(), 300);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (debouncedQuery === (searchParams.get('q') ?? '')) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('cursor');
        if (debouncedQuery) next.set('q', debouncedQuery);
        else next.delete('q');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery]);

  return (
    <div className="space-y-5">
      <div className="border-line flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
        <div className="relative w-full sm:w-72">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm hành động, mô tả, ID..."
            aria-label="Tìm trong nhật ký"
            className="rounded-xl pl-9"
          />
        </div>

        <Select value={filters.resource} onValueChange={(v) => updateFilter('resource', v)}>
          <SelectTrigger className="w-[190px] rounded-xl">
            <SelectValue placeholder="Phân hệ" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tất cả phân hệ</SelectItem>
            <SelectItem value="orders">Đơn hàng</SelectItem>
            <SelectItem value="grading_submissions">Thẩm định</SelectItem>
            <SelectItem value="users">Người dùng</SelectItem>
            <SelectItem value="roles">Vai trò RBAC</SelectItem>
            <SelectItem value="settings">Cài đặt &amp; thanh toán</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs dark:border-white/10 dark:bg-[#171c22]">
        {items.length === 0 ? (
          <div className="text-muted-foreground py-16 text-center text-sm">
            <History className="mx-auto mb-3 h-10 w-10 opacity-40" />
            {filters.search || filters.resource !== 'all'
              ? 'Không tìm thấy nhật ký phù hợp. Thử từ khóa khác hoặc chọn "Tất cả phân hệ".'
              : 'Chưa có nhật ký hoạt động nào.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground border-b bg-gray-50 text-xs font-bold uppercase dark:border-white/10 dark:bg-white/5">
                <tr>
                  <th className="px-5 py-3.5">Thời gian</th>
                  <th className="px-5 py-3.5">Hành động</th>
                  <th className="px-5 py-3.5">Chi tiết</th>
                  <th className="px-5 py-3.5">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-white/10">
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/70 dark:hover:bg-white/5">
                    <td className="text-muted-foreground px-5 py-3.5 text-xs whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-900/30 dark:text-amber-300">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium dark:text-white">{log.summary}</td>
                    <td className="text-muted-foreground px-5 py-3.5 text-xs">{log.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {nextCursor && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.set('cursor', nextCursor);
              setSearchParams(next);
            }}
            className="rounded-xl font-bold"
          >
            Xem thêm nhật ký
          </Button>
        </div>
      )}
    </div>
  );
}
