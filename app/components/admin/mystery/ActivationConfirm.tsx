import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { http } from '~/lib/http';

export interface ActivationTarget {
  pack: { id: string; name: string; status: string };
  /** ACTIVE = put on sale, INACTIVE = pause. */
  to: 'ACTIVE' | 'INACTIVE';
  /** The pack currently on sale (other than this one). It is paused automatically. */
  activeOther: { id: string; name: string } | null;
}

/**
 * Confirms putting a pack on sale / pausing it. Only one pack is on sale at a time:
 * the server pauses the current one in the same transaction and the dialog says so first.
 */
export function ActivationConfirm({
  target,
  onClose,
  onDone,
}: {
  target: ActivationTarget | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const activating = target?.to === 'ACTIVE';
  const name = target?.pack.name ?? '';

  return (
    <ConfirmDialog
      open={Boolean(target)}
      onOpenChange={(v) => !v && !busy && onClose()}
      variant={activating ? 'default' : 'destructive'}
      loading={busy}
      title={activating ? `Mở bán "${name}"?` : `Tạm dừng bán "${name}"?`}
      description={
        activating ? (
          target?.activeOther ? (
            <>
              Đợt <b className="text-text-main">“{target.activeOther.name}”</b> đang bán sẽ bị tắt. Mỗi lúc chỉ bán một đợt; trang
              chủ sẽ chuyển sang “{name}” ngay.
            </>
          ) : (
            <>“{name}” sẽ hiện ở trang chủ và khách mở được ngay (trong thời gian bán nếu có đặt).</>
          )
        ) : (
          <>Khách sẽ không mở được túi này nữa. Thẻ khách đã trúng và lịch sử vẫn được giữ. Bạn có thể mở bán lại bất cứ lúc nào.</>
        )
      }
      confirmLabel={activating ? 'Mở bán' : 'Tạm dừng bán'}
      cancelLabel="Huỷ"
      onConfirm={async () => {
        if (!target) return;
        setBusy(true);
        try {
          const res = await http.patch<{ pausedPacks?: { name: string }[] }>(`/api/admin/mystery-packs/${target.pack.id}`, {
            status: target.to,
          });
          const paused = res.data?.pausedPacks ?? [];
          toast.success(
            activating
              ? `Đã mở bán "${name}"${paused.length ? `. Đã tắt ${paused.map((p) => `"${p.name}"`).join(', ')}` : ''}`
              : `Đã tạm dừng bán "${name}"`,
          );
          onClose();
          onDone();
        } catch (err: any) {
          toast.error(err?.response?.data?.error || err?.message || 'Chưa đổi được trạng thái, bạn thử lại nhé');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
