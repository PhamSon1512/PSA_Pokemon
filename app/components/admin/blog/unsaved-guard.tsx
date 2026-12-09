import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';

/**
 * Warn before leaving a form with unsaved changes (in-app navigation + tab close/reload).
 * Call `allowNextNavigation()` right before navigating away after a successful save.
 */
export function useUnsavedGuard(dirty: boolean) {
  const skip = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !skip.current &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (skip.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const dialog = (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      title="Rời trang khi chưa lưu?"
      description="Những thay đổi bạn vừa nhập sẽ bị mất nếu rời trang bây giờ."
      confirmLabel="Bỏ thay đổi và rời trang"
      cancelLabel="Ở lại sửa tiếp"
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );

  return {
    dialog,
    allowNextNavigation: () => {
      skip.current = true;
    },
  };
}
