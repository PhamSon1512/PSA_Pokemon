import * as React from 'react';
import { XIcon } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-[#0a1428]/55 backdrop-blur-[2px]',
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const { frame, body } = splitDialogClasses(className);
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      {/* Frame (fixed, never scrolls) holds the close button; the body inside scrolls, and a
          DialogHeader in it sticks to the top: title and X stay visible however far one scrolls. */}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          'bg-background data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 border-vca-900/[0.06] fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-2xl border shadow-[0_30px_80px_-20px_rgba(13,33,73,0.45)] duration-200 outline-none sm:max-w-lg dark:border-white/10 dark:bg-[#111a2d]',
          frame,
        )}
        {...props}
      >
        <div
          data-slot="dialog-body"
          className={cn(
            'grid min-h-0 flex-1 gap-4 overflow-y-auto overscroll-contain bg-inherit p-6',
            // Default padding: the header also covers the top padding, so once stuck it keeps its
            // breathing room. Dialogs with their own padding lay out their header themselves.
            !/(^|\s)(\S*:)?-?p[xytblr]?-/.test(body) &&
              '[&>[data-slot=dialog-header]]:-top-6 [&>[data-slot=dialog-header]]:-mt-6 [&>[data-slot=dialog-header]]:-mb-3 [&>[data-slot=dialog-header]]:pt-6 [&>[data-slot=dialog-header]]:pb-3',
            body,
          )}
        >
          {children}
        </div>
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="ring-offset-background focus:ring-ring absolute top-3 right-3 z-20 grid h-8 w-8 place-items-center rounded-full bg-black/[0.04] opacity-80 transition hover:bg-black/[0.08] hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none dark:bg-white/10 dark:hover:bg-white/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Đóng</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/**
 * Callers style DialogContent as one box. Box-level utilities (size, radius, background, border,
 * shadow, position) go to the fixed frame; layout ones (padding, gap, grid/flex, overflow) to the
 * scrolling body.
 */
const FRAME_UTILITY =
  /^-?(max-w|min-w|w|max-h|min-h|h|size|rounded|bg|border|shadow|ring|inset|top|left|right|bottom|z|translate|fixed|absolute|duration|animate|outline|text|font|leading|tracking|isolate)(-|$)/;
export function splitDialogClasses(className?: string) {
  const frame: string[] = [];
  const body: string[] = [];
  for (const token of (className ?? '').split(/\s+/).filter(Boolean)) {
    // Utility name without variants ("sm:dark:max-w-lg" → "max-w-lg"), ignoring ":" inside [..].
    // Variants aimed at the frame's own children (e.g. "[&>button]:hidden" for the close button).
    if (/^\[&>/.test(token)) {
      frame.push(token);
      continue;
    }
    const base = token.replace(/^(?:[^[\]:]*(?:\[[^\]]*\])?[^[\]:]*:)+/, '').replace(/^!/, '');
    (FRAME_UTILITY.test(base) ? frame : body).push(token);
  }
  return { frame: frame.join(' '), body: body.join(' ') };
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      // Sticky inside the scrolling body; pr leaves room for the close button.
      className={cn(
        !className?.includes('sr-only') && 'sticky top-0 z-10 bg-inherit pr-9',
        'flex flex-col gap-2 text-center sm:text-left',
        className,
      )}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean;
}) {
  return (
    <div data-slot="dialog-footer" className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props}>
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-lg leading-none font-semibold', className)} {...props} />
  );
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
