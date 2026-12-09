import type { ChartConfig } from '~/components/ui/chart';
import { useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip } from '~/components/ui/chart';
import { formatVnd, formatVndShort } from './format';

export type RevenuePoint = { key: string; label: string; title: string; sales: number; mystery: number; fees: number };

// Categorical slots 1–3 of the validated data palette (light / dark steps). Light-mode orange & aqua
// sit under 3:1 on white, so the chart ships a legend, a text summary and a table view.
const config = {
  sales: { label: 'Bán hàng', theme: { light: '#257de0', dark: '#338ced' } },
  mystery: { label: 'Túi mù', theme: { light: '#f47230', dark: '#e76624' } },
  fees: { label: 'Phí dịch vụ', theme: { light: '#00b894', dark: '#00a888' } },
} satisfies ChartConfig;

const KEYS = ['sales', 'mystery', 'fees'] as const;

function RevenueTooltip({ active, payload }: { active?: boolean; payload?: any[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as RevenuePoint;
  const total = p.sales + p.mystery + p.fees;
  return (
    <div className="border-line min-w-[190px] rounded-xl border bg-white px-3 py-2 text-xs shadow-lg dark:border-white/10 dark:bg-[#11161c]">
      <div className="mb-1.5 font-bold text-gray-900 dark:text-white">{p.title}</div>
      {KEYS.map((k) => (
        <div key={k} className="flex items-center justify-between gap-4 py-0.5">
          <span className="text-muted-foreground flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: `var(--color-${k})` }} />
            {config[k].label}
          </span>
          <span className="font-semibold text-gray-900 tabular-nums dark:text-white">{formatVnd(p[k])}</span>
        </div>
      ))}
      <div className="border-line mt-1.5 flex justify-between border-t pt-1.5 font-bold text-gray-900 dark:border-white/10 dark:text-white">
        <span>Tổng</span>
        <span className="tabular-nums">{formatVnd(total)}</span>
      </div>
    </div>
  );
}

export function RevenueChart({ data, periodLabel }: { data: RevenuePoint[]; periodLabel: string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const totals = KEYS.reduce(
    (acc, k) => ({ ...acc, [k]: data.reduce((s, d) => s + d[k], 0) }),
    {} as Record<(typeof KEYS)[number], number>,
  );
  const grand = totals.sales + totals.mystery + totals.fees;
  const pct = (v: number) => (grand ? Math.round((v / grand) * 100) : 0);
  const best = data.reduce<RevenuePoint | null>(
    (b, d) => (d.sales + d.mystery + d.fees > (b ? b.sales + b.mystery + b.fees : 0) ? d : b),
    null,
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {grand > 0 ? (
            <>
              Tổng <b className="text-gray-900 dark:text-white">{formatVnd(grand)}</b> trong {periodLabel}: bán hàng{' '}
              {pct(totals.sales)}%, túi mù {pct(totals.mystery)}%, phí dịch vụ {pct(totals.fees)}%.
              {best && <> Cao nhất: {best.title.toLowerCase()}.</>}
            </>
          ) : (
            <>Chưa có doanh thu trong {periodLabel}.</>
          )}
        </p>
        {grand > 0 && (
          <div
            className="border-line inline-flex rounded-lg border p-0.5 dark:border-white/10"
            role="group"
            aria-label="Kiểu hiển thị"
          >
            <button
              type="button"
              onClick={() => setView('chart')}
              aria-pressed={view === 'chart'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${view === 'chart' ? 'bg-vca-50 text-vca-700 dark:bg-white/10 dark:text-white' : 'text-muted-foreground'}`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Biểu đồ
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              aria-pressed={view === 'table'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${view === 'table' ? 'bg-vca-50 text-vca-700 dark:bg-white/10 dark:text-white' : 'text-muted-foreground'}`}
            >
              <Table2 className="h-3.5 w-3.5" /> Bảng số liệu
            </button>
          </div>
        )}
      </div>

      {grand === 0 ? (
        <div className="text-muted-foreground flex h-[260px] flex-col items-center justify-center rounded-xl border border-dashed text-center text-sm dark:border-white/10">
          <BarChart3 className="mb-2 h-8 w-8 opacity-40" />
          Doanh thu từ đơn hàng, túi mù và phí dịch vụ sẽ hiện ở đây khi có giao dịch.
          <span className="mt-1 text-xs">Thử chọn khoảng thời gian dài hơn ở góc trên.</span>
        </div>
      ) : view === 'chart' ? (
        <ChartContainer
          config={config}
          className="aspect-auto h-[280px] w-full [--viz-surface:#ffffff] dark:[--viz-surface:#171c22]"
        >
          <BarChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              domain={[0, 'auto']}
              tickFormatter={(v: number) => formatVndShort(v)}
              label={{ value: '₫', position: 'insideTopLeft', offset: 0, className: 'fill-muted-foreground text-[10px]' }}
            />
            <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={<RevenueTooltip />} />
            <ChartLegend verticalAlign="bottom" content={<ChartLegendContent />} />
            {KEYS.map((k, i) => (
              <Bar
                key={k}
                dataKey={k}
                stackId="rev"
                fill={`var(--color-${k})`}
                stroke="var(--viz-surface)"
                strokeWidth={1}
                radius={i === KEYS.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={36}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ChartContainer>
      ) : (
        <div className="max-h-[280px] overflow-auto rounded-xl border dark:border-white/10">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground sticky top-0 bg-gray-50 text-xs font-bold dark:bg-[#1d232b]">
              <tr>
                <th className="px-3 py-2 text-left">Thời gian</th>
                {KEYS.map((k) => (
                  <th key={k} className="px-3 py-2 text-right">
                    {config[k].label}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Tổng</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums dark:divide-white/10">
              {data.map((d) => (
                <tr key={d.key}>
                  <td className="px-3 py-1.5">{d.title}</td>
                  {KEYS.map((k) => (
                    <td key={k} className="px-3 py-1.5 text-right">
                      {d[k] ? formatVnd(d[k]) : '—'}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right font-bold">{formatVnd(d.sales + d.mystery + d.fees)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
