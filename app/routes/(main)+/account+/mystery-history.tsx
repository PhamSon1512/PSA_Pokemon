import type { Route } from './+types/mystery-history';
import { Link } from 'react-router';
import { History } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { listMyPulls } from '~/.server/services/mystery.service';
import { Button } from '~/components/ui/button';
import { EmptyBlock, ListPager, ListSearch, TableShell, useListControls } from '~/components/ui/list-controls';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { formatBps, RARITY_META } from '~/lib/mystery';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const data = await listMyPulls(getDb(context) as any, user.id, { limit: 200 });
  return Response.json(data, headers ? { headers } : undefined);
}

export const meta: Route.MetaFunction = () => [{ title: 'Lịch sử quay — VCA TCG' }];

export default function MysteryHistoryPage({ loaderData }: Route.ComponentProps) {
  const { items, total } = loaderData as unknown as { items: any[]; total: number };
  const spent = items.reduce((s, p) => s + p.pricePaid, 0);
  const list = useListControls(items, (p) => [p.cardName, p.packName, RARITY_META[p.cardRarity]?.label, p.id.slice(-8)]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold tracking-[0.2em] text-[#a17b3b] uppercase">Nhật ký mở túi</div>
          <h2 className="font-serif text-2xl dark:text-white">Lịch sử quay</h2>
          <p className="text-muted-foreground text-sm">
            {total.toLocaleString('vi-VN')} lượt mở{items.length < total ? ` (hiển thị ${items.length} gần nhất)` : ''} · tổng chi{' '}
            {formatVnd(spent)}
          </p>
        </div>
        <Button asChild variant="outline" className="rounded-xl">
          <Link to="/">Quay lại khám phá</Link>
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyBlock
          icon={<History className="h-5 w-5" />}
          title="Chưa có lượt mở nào"
          hint="Mỗi lần mở túi, kết quả và tỷ lệ tại thời điểm quay sẽ được lưu ở đây."
          action={
            <Button asChild className="rounded-xl">
              <Link to="/">Mở túi đầu tiên</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm tên thẻ, túi, mã lượt" />
          <TableShell>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kết quả</TableHead>
                  <TableHead>Túi mù</TableHead>
                  <TableHead>Thời gian</TableHead>
                  <TableHead className="text-right">Tỷ lệ lúc quay</TableHead>
                  <TableHead className="text-right">Chi phí</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.pageItems.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-[13px] text-[#7a8196]">
                      Không có lượt mở khớp &ldquo;{list.query}&rdquo;
                    </TableCell>
                  </TableRow>
                )}
                {list.pageItems.map((p) => {
                  const color = RARITY_META[p.cardRarity]?.color;
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span
                            className="bg-vca-900 h-[50px] w-9 shrink-0 overflow-hidden rounded-[5px]"
                            style={{ boxShadow: `0 0 0 1.5px ${color ?? 'transparent'}` }}
                          >
                            {p.cardImageUrl && (
                              <img
                                src={String(p.cardImageUrl).replace(/_hires\.png$/, '.png')}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="text-text-main max-w-[200px] truncate text-[13.5px] font-semibold">{p.cardName}</div>
                            <div className="text-[11.5px]" style={{ color }}>
                              {RARITY_META[p.cardRarity]?.label}
                              <span className="ml-2 font-mono text-[10.5px] text-[#9aa1b3]">#{p.id.slice(-8).toUpperCase()}</span>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-[13px] text-[#5f6a80] dark:text-gray-400">
                        <span className="block max-w-[200px] truncate">{p.packName}</span>
                      </TableCell>
                      <TableCell className="text-[12.5px] text-[#7a8196] tabular-nums">
                        {new Date(p.createdAt).toLocaleString('vi-VN')}
                      </TableCell>
                      <TableCell className="text-right text-[13px] tabular-nums">{formatBps(p.rateBps)}</TableCell>
                      <TableCell className="text-right text-[13px] font-semibold tabular-nums">{formatVnd(p.pricePaid)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableShell>
          <ListPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            unit="lượt mở"
          />
        </div>
      )}
    </div>
  );
}
