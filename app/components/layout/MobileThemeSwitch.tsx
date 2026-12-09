import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '~/lib/utils';

const OPTIONS = [
  { value: 'light', label: 'Sáng', Icon: Sun },
  { value: 'dark', label: 'Tối', Icon: Moon },
  { value: 'system', label: 'Theo máy', Icon: Monitor },
] as const;

/** Three-way theme picker for the mobile menu: every choice visible, the current one pressed. */
export function MobileThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current = mounted ? (theme ?? 'system') : null;

  return (
    <div role="group" aria-label="Giao diện" className="space-y-1.5">
      <span className="block text-[11px] font-semibold tracking-[0.12em] text-[#7a8196] uppercase dark:text-white/50">
        Giao diện
      </span>
      <div className="bg-vca-900/[0.05] grid grid-cols-3 gap-1 rounded-xl p-1 dark:bg-white/[0.06]">
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={current === value}
            onClick={() => setTheme(value)}
            className={cn(
              'flex h-8 items-center justify-center gap-1 rounded-lg text-[12.5px] font-semibold transition-colors',
              current === value
                ? 'text-vca-950 bg-white shadow-[0_1px_3px_rgba(13,33,73,0.15)] dark:bg-white/15 dark:text-white'
                : 'hover:text-vca-900 text-[#5b6478] dark:text-white/60 dark:hover:text-white',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
