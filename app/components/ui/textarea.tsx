import * as React from 'react';
import { cn } from '~/lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input placeholder:text-muted-foreground dark:bg-input/30 selection:bg-vca-500 flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-colors outline-none selection:text-white disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'hover:border-vca-500 hover:bg-vca-500/5 dark:hover:bg-vca-500/10',
        'focus:border-vca-500 focus-visible:border-vca-500 focus-visible:ring-vca-500/20 focus-visible:ring-[3px]',
        'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
