import { useState } from 'react';
import { Link } from 'react-router';
import { Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { http } from '~/lib/http';
import { formatVnd } from '~/lib/wallet';

interface PayWithWalletButtonProps {
  kind: 'order' | 'grading';
  id: string;
  amount: number;
  /** Current wallet balance (from the loader). */
  balance: number;
  label?: string;
  onPaid?: () => void;
}

export function PayWithWalletButton({ kind, id, amount, balance, label, onPaid }: PayWithWalletButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const enough = balance >= amount;

  const pay = async () => {
    setBusy(true);
    try {
      await http.post(`/api/wallet/pay/${kind}/${id}`, {});
      toast.success(`Đã thanh toán ${formatVnd(amount)} bằng ví VCA`);
      setOpen(false);
      onPaid?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Thanh toán bằng ví thất bại');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#d1aa5f]/50 bg-[#f6f4ef] px-4 py-3 text-sm dark:bg-white/5">
      <Wallet className="h-4 w-4 text-[#957134]" />
      <span className="flex-1">
        Số dư ví: <b>{formatVnd(balance)}</b>
        {!enough && <span className="ml-1 text-red-600">(thiếu {formatVnd(amount - balance)})</span>}
      </span>
      {enough ? (
        <Button type="button" size="sm" onClick={() => setOpen(true)} className="rounded-xl font-bold">
          {label ?? `Thanh toán ${formatVnd(amount)} bằng ví`}
        </Button>
      ) : (
        <Button asChild type="button" size="sm" variant="outline" className="rounded-xl font-bold">
          <Link to="/account/wallet">Nạp thêm tiền</Link>
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Thanh toán bằng ví VCA?"
        description={`Ví sẽ bị trừ ${formatVnd(amount)}. Số dư còn lại: ${formatVnd(balance - amount)}.`}
        confirmLabel="Thanh toán"
        variant="default"
        loading={busy}
        onConfirm={pay}
      />
    </div>
  );
}
