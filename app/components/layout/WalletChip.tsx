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

/**
 * Wallet balance for the signed-in customer, fetched on mount, after each navigation, when the tab
 * regains focus and on WALLET_CHANGED_EVENT, so it never stays stale after a pull or a top-up.
 */
export function useWalletBalance() {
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

  return { balance, failed };
}

/** Balance card for the mobile menu: full amount, top-up and wallet history. */
export function WalletPanel({ onNavigate }: { onNavigate?: () => void }) {
  const { balance, failed } = useWalletBalance();
  return (
    <div className="border-gold-300/50 rounded-2xl border bg-gradient-to-br from-[#0f2350] to-[#0a1838] p-4 text-white shadow-[0_12px_28px_-16px_rgba(13,33,73,0.8)]">
      <div className="flex items-center gap-3">
        <span className="text-vca-950 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#efd9a4] via-[#d9b56a] to-[#b98f44]">
          <Wallet className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <div className="text-gold-300 text-[10px] font-semibold tracking-[0.16em] uppercase">Số dư ví VCA</div>
          <div className="mt-1 text-[19px] leading-none font-bold tabular-nums" aria-live="polite">
            {balance != null ? (
              formatVnd(balance)
            ) : failed ? (
              <span className="text-[14px] font-semibold text-white/60">Không tải được</span>
            ) : (
              <span className="inline-block h-4 w-28 animate-pulse rounded bg-white/15 align-middle" />
            )}
          </div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link
          to="/account/wallet?nap=1"
          onClick={onNavigate}
          className="bg-gold-300 text-vca-950 hover:bg-gold-200 flex h-10 items-center justify-center gap-1.5 rounded-xl text-[13px] font-bold transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          Nạp tiền
        </Link>
        <Link
          to="/account/wallet"
          onClick={onNavigate}
          className="flex h-10 items-center justify-center rounded-xl bg-white/10 text-[13px] font-semibold ring-1 ring-white/15 transition-colors hover:bg-white/15"
        >
          Lịch sử ví
        </Link>
      </div>
    </div>
  );
}

/** Header balance + quick top-up. */
export function WalletChip() {
  const { balance, failed } = useWalletBalance();

  const full = balance == null ? '' : formatVnd(balance);

  // One capsule in the site's navy + gold: balance (full amount, never abbreviated) and the top-up action.
  return (
    <div className="border-gold-300/60 flex h-11 items-center gap-1 rounded-full border bg-gradient-to-b from-white to-[#fbf6ea] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_8px_18px_-12px_rgba(13,33,73,0.45)] dark:border-white/10 dark:from-white/[0.07] dark:to-white/[0.02] dark:shadow-none">
      <AppTooltip content="Xem ví và lịch sử giao dịch" side="bottom">
        <Link
          to="/account/wallet"
          aria-label={full ? `Ví VCA, số dư ${full}` : 'Ví VCA'}
          className="hover:bg-vca-900/[0.04] focus-visible:ring-vca-500 flex h-full items-center gap-2.5 rounded-full pr-1 pl-0 transition-colors focus-visible:ring-2 focus-visible:outline-none sm:pr-3 dark:hover:bg-white/5"
        >
          <span className="text-vca-950 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#efd9a4] via-[#d9b56a] to-[#b98f44] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_2px_6px_-2px_rgba(185,143,68,0.7)]">
            <Wallet className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="hidden flex-col leading-none sm:flex">
            <span className="text-gold-600 dark:text-gold-300 mb-1 text-[9.5px] font-semibold tracking-[0.16em] uppercase xl:hidden 2xl:block">
              Số dư ví
            </span>
            <span
              className="text-vca-950 min-w-[84px] text-[14px] font-bold whitespace-nowrap tabular-nums dark:text-white"
              aria-live="polite"
            >
              {balance != null ? (
                full
              ) : failed ? (
                <span className="text-[12.5px] font-semibold text-[#7a8196]">Không tải được</span>
              ) : (
                <span className="bg-vca-900/10 inline-block h-3.5 w-24 animate-pulse rounded align-middle dark:bg-white/10" />
              )}
            </span>
          </span>
        </Link>
      </AppTooltip>
      <Link
        to="/account/wallet?nap=1"
        aria-label="Nạp tiền vào ví"
        className={cn(
          // Phones: the capsule shrinks to the wallet button, top-up sits on the wallet page.
          'bg-vca-900 hover:bg-vca-800 focus-visible:ring-gold-300 group hidden h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap text-white transition-all focus-visible:ring-2 focus-visible:outline-none sm:flex sm:px-3.5',
          'shadow-[inset_0_0_0_1px_rgba(226,196,131,0.4),0_6px_14px_-6px_rgba(13,33,73,0.65)] hover:shadow-[inset_0_0_0_1px_rgba(226,196,131,0.7),0_8px_18px_-6px_rgba(13,33,73,0.7)]',
          'dark:bg-gold-300 dark:text-vca-950 dark:hover:bg-gold-200',
        )}
      >
        <Plus
          className="text-gold-300 dark:text-vca-950 h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-90"
          strokeWidth={2.8}
        />
        <span className="xl:hidden 2xl:inline">Nạp tiền</span>
      </Link>
    </div>
  );
}
