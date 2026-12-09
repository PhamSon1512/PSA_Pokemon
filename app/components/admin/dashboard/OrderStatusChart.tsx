import type { ChartConfig } from '~/components/ui/chart';
import { ShoppingBag } from 'lucide-react';
import { Bar, BarChart, LabelList, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip } from '~/components/ui/chart';
import { ORDER_STATUS_LABELS, ORDER_STATUS_ORDER } from './format';

const config = {
  n: { label: 'Số đơn', theme: { light: '#257de0', dark: '#338ced' } },
} satisfies ChartConfig;

function StatusTooltip({ active, payload }: { active?: boolean; payload?: any[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as { label: string; n: number };
  return (
    <div className="border-line rounded-xl border bg-white px-3 py-2 text-xs shadow-lg dark:border-white/10 dark:bg-[#11161c]">
      <span className="font-bold text-gray-900 dark:text-white">{p.label}</span>: {p.n.toLocaleString('vi-VN')} đơn
    </div>
  );
}

/** Single series (one hue, no legend — the heading names it); counts written at the bar ends. */
export function OrderStatusChart({ rows, periodLabel }: { rows: { status: string; n: number }[]; periodLabel: string }) {
  const byStatus = new Map(rows.map((r) => [r.status, r.n]));
  const data = ORDER_STATUS_ORDER.map((s) => ({ status: s, label: ORDER_STATUS_LABELS[s] ?? s, n: byStatus.get(s) ?? 0 }));
  const total = data.reduce((s, d) => s + d.n, 0);

  if (total === 0) {
    return (
      <div className="text-muted-foreground flex h-[260px] flex-col items-center justify-center rounded-xl border border-dashed text-center text-sm dark:border-white/10">
        <ShoppingBag className="mb-2 h-8 w-8 opacity-40" />
        Chưa có đơn hàng nào trong {periodLabel}.
      </div>
    );
  }

  return (
    <>
      <p className="text-muted-foreground mb-2 text-sm">
        {total.toLocaleString('vi-VN')} đơn trong {periodLabel}
        {byStatus.get('PENDING') ? `, ${byStatus.get('PENDING')} đơn đang chờ xác nhận` : ''}.
      </p>
      <ChartContainer config={config} className="aspect-auto h-[250px] w-full">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 36, left: 0, bottom: 0 }} accessibilityLayer>
          <XAxis type="number" hide domain={[0, 'dataMax']} allowDecimals={false} />
          <YAxis type="category" dataKey="label" width={104} tickLine={false} axisLine={false} />
          <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={<StatusTooltip />} />
          <Bar dataKey="n" fill="var(--color-n)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
            <LabelList dataKey="n" position="right" className="fill-foreground text-xs font-semibold" />
          </Bar>
        </BarChart>
      </ChartContainer>
    </>
  );
}
