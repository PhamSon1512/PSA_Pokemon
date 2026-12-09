import { Link } from 'react-router';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react';

type Props = {
  label: string;
  value: string;
  change: number | null;
  previousLabel: string;
  previousValue: string;
  hint?: string;
  to: string;
  icon: React.ReactNode;
};

/** One key figure: big number, period comparison (icon + sign + words, never color alone), links to its list. */
export function KpiCard({ label, value, change, previousLabel, previousValue, hint, to, icon }: Props) {
  let delta: React.ReactNode;
  if (change === null) {
    delta = (
      <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300">
        <ArrowUpRight className="h-3 w-3" /> Mới phát sinh
      </span>
    );
  } else if (Math.abs(change) < 0.5) {
    delta = (
      <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
        <Minus className="h-3 w-3" /> Không đổi
      </span>
    );
  } else {
    const up = change > 0;
    const Icon = up ? ArrowUpRight : ArrowDownRight;
    delta = (
      <span
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
          up
            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
            : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
        }`}
      >
        <Icon className="h-3 w-3" />
        {up ? 'Tăng' : 'Giảm'} {Math.abs(change).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}%
      </span>
    );
  }

  return (
    <Link
      to={to}
      className="group border-line hover:border-vca-400/50 focus-visible:ring-vca-500 flex flex-col rounded-2xl border bg-white p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:outline-none dark:border-white/10 dark:bg-[#171c22]"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-muted-foreground flex items-center gap-2 text-sm font-semibold">
          <span className="text-vca-500 dark:text-vca-300">{icon}</span>
          {label}
        </span>
        <ArrowRight className="text-muted-foreground h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <div className="text-2xl font-black tracking-tight text-gray-900 tabular-nums dark:text-white">{value}</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold">
        {delta}
        <span className="text-muted-foreground font-medium">
          {previousLabel}: <span className="tabular-nums">{previousValue}</span>
        </span>
      </div>
      {hint && <div className="text-muted-foreground mt-1.5 text-xs">{hint}</div>}
    </Link>
  );
}
