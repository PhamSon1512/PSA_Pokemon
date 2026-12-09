import type { OrderDetailData } from './OrderDetailView';
import { useEffect } from 'react';
import { useFetcher } from 'react-router';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { Skeleton } from '~/components/ui/skeleton';
import { OrderDetailView } from './OrderDetailView';

/** Right-side quick view of one order. Loads /admin/orders/:id loader data. */
export function OrderDetailSheet({
  orderId,
  orderNumber,
  onOpenChange,
}: {
  orderId: string | null;
  orderNumber?: string;
  onOpenChange: (open: boolean) => void;
}) {
  const fetcher = useFetcher<{ order?: OrderDetailData; error?: string }>();

  useEffect(() => {
    if (orderId) fetcher.load(`/admin/orders/${orderId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const order = fetcher.data?.order && fetcher.data.order.id === orderId ? fetcher.data.order : null;
  const loading = !order && fetcher.state !== 'idle';
  const failed = !order && fetcher.state === 'idle' && fetcher.data !== undefined;

  return (
    <Sheet open={!!orderId} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto bg-[#f6f7fa] p-0 sm:max-w-[560px] dark:bg-[#0f1318]">
        <SheetHeader className="border-line sticky top-0 z-10 border-b bg-white px-5 py-4 dark:border-white/10 dark:bg-[#171c22]">
          <SheetTitle className="text-[16px] font-bold">Đơn hàng #{order?.orderNumber ?? orderNumber ?? ''}</SheetTitle>
          <SheetDescription className="text-[12.5px]">Xem nhanh và xử lý đơn mà không rời danh sách.</SheetDescription>
        </SheetHeader>
        <div className="p-4">
          {order ? (
            <OrderDetailView order={order} compact />
          ) : loading || !fetcher.data ? (
            <div className="space-y-3" role="status" aria-label="Đang tải chi tiết đơn">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-40 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : failed ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="mx-auto mb-2 h-6 w-6" />
              Không tải được chi tiết đơn hàng.
              <div className="mt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer rounded-xl"
                  onClick={() => orderId && fetcher.load(`/admin/orders/${orderId}`)}
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Thử lại
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
