import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { AppTooltip } from './app-tooltip';
import { Button } from './button';

export function ModeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full opacity-50">
        <Sun className="h-[1.1rem] w-[1.1rem]" />
        <span className="sr-only">Chuyển đổi giao diện</span>
      </Button>
    );
  }

  const cycleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  const label =
    theme === 'dark'
      ? 'Giao diện tối · bấm để theo hệ thống'
      : theme === 'light'
        ? 'Giao diện sáng · bấm để chuyển tối'
        : 'Theo hệ thống · bấm để chuyển sáng';

  return (
    <AppTooltip content={label} side="bottom">
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        onClick={cycleTheme}
        className="hover:bg-vca-50 focus-visible:ring-vca-500/40 h-9 w-9 rounded-full transition-colors focus-visible:ring-2 dark:hover:bg-white/10"
      >
        {theme === 'dark' ? (
          <Moon className="text-brand-dark h-[1.1rem] w-[1.1rem]" />
        ) : theme === 'light' ? (
          <Sun className="text-brand-dark h-[1.1rem] w-[1.1rem]" />
        ) : (
          <Monitor className="text-brand-dark h-[1.1rem] w-[1.1rem]" />
        )}
      </Button>
    </AppTooltip>
  );
}
