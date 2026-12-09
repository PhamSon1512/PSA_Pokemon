import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Plus, Wallet } from 'lucide-react';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { http } from '~/lib/http';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

/** Fire after anything that changes the balance (open pack, pay, top-up) to refresh the header. */
export const WALLET_CHANGED_EVENT = 'vca:wallet-changed';
export function notifyWalletChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(WALLET_CHANGED_EVENT));
}

/** Compact header amount: full digits below 10 million, then "12,5 tr ₫" / "1,2 tỷ ₫". */
function shortVnd(n: number) {
  if (n < 10_000_000) return formatVnd(n);
  const fmt = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: v >= 100 ? 0 : 1 });
  if (n >= 1_000_000_000) return `${fmt(n / 1_000_000_000)} tỷ ₫`;
  return `${fmt(n / 1_000_000)} tr ₫`;
}

/**
 * Header balance + quick top-up. The balance is fetched on mount, after each navigation, when the
 * tab regains focus and on WALLET_CHANGED_EVENT, so it never stays stale after a pull or a top-up.
 */
export function WalletChip() {
  const { pathname } = useLocation();
  const [balance, setBalance] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await http.get<{ balance: number }>('/api/wallet');
      setBalance(Number(res.data?.balance) || 0);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, pathname]);

  useEffect(() => {
    const onVisible = () => !document.hidden && void load();
    window.addEventListener(WALLET_CHANGED_EVENT, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(WALLET_CHANGED_EVENT, load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const full = balance == null ? '' : formatVnd(balance);
  const label = failed && balance == null ? 'Ví VCA' : balance == null ? null : shortVnd(balance);

  return (
    <div
      className={cn(
        'border-line flex h-10 items-stretch overflow-hidden rounded-xl border bg-white shadow-[0_1px_0_rgba(13,33,73,0.04)] dark:border-white/10 dark:bg-white/[0.03]',
      )}
    >
      <AppTooltip content={full ? `Số dư ví: ${full}` : 'Ví VCA'} side="bottom">
        <Link
          to="/account/wallet"
          aria-label={full ? `Ví VCA, số dư ${full}` : 'Ví VCA'}
          className="hover:bg-vca-50 flex items-center gap-2 pr-2.5 pl-3 transition-colors dark:hover:bg-white/5"
        >
          <Wallet className="text-vca-700 dark:text-gold-300 h-4 w-4 shrink-0" strokeWidth={1.9} />
          <span
            className="text-vca-950 hidden text-[13px] font-bold whitespace-nowrap tabular-nums sm:inline dark:text-white"
            aria-live="polite"
          >
            {label ?? <span className="bg-vca-900/10 inline-block h-3 w-16 animate-pulse rounded align-middle dark:bg-white/10" />}
          </span>
        </Link>
      </AppTooltip>
      <AppTooltip content="Nạp tiền vào ví" side="bottom">
        <Link
          to="/account/wallet?nap=1"
          aria-label="Nạp tiền vào ví"
          className="bg-ruby-600 hover:bg-ruby-500 flex items-center gap-1 px-2.5 text-[12.5px] font-bold text-white transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          <span className="hidden xl:inline">Nạp</span>
        </Link>
      </AppTooltip>
    </div>
  );
}
