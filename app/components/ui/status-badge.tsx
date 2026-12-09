import * as React from 'react';
import { cn } from '~/lib/utils';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: string;
  type?: 'general' | 'category' | 'badge';
  /** Optional explicit tone; when omitted the legacy ACTIVE/CONFIRMED/DELIVERED → success rule applies. */
  tone?: StatusTone;
  /** Optional display label; defaults to the legacy Vietnamese mapping or the raw status. */
  label?: string;
}

const TONE_CLASSES: Record<StatusTone, { box: string; dot: string }> = {
  success: {
    box: 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
    dot: 'bg-emerald-500',
  },
  warning: {
    box: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
    dot: 'bg-amber-500',
  },
  danger: {
    box: 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20',
    dot: 'bg-red-500',
  },
  info: {
    box: 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
    dot: 'bg-sky-500',
  },
  neutral: {
    box: 'bg-gray-100 text-gray-700 border border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700',
    dot: 'bg-gray-400',
  },
};

export function StatusBadge({ status, type = 'general', tone, label, className, ...props }: StatusBadgeProps) {
  const isOk = status === 'ACTIVE' || status === 'CONFIRMED' || status === 'DELIVERED';
  const resolvedTone: StatusTone = tone ?? (isOk ? 'success' : 'neutral');
  const resolvedLabel =
    label ?? (status === 'ACTIVE' ? 'Hoạt động' : status === 'INACTIVE' ? 'Tạm dừng' : status === 'DRAFT' ? 'Bản nháp' : status);
  const classes = TONE_CLASSES[resolvedTone];

  return (
    <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium', classes.box, className)} {...props}>
      <span className={cn('mr-1.5 h-1.5 w-1.5 rounded-full', classes.dot)} />
      {resolvedLabel}
    </span>
  );
}
