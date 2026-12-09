import * as React from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip';

type AppTooltipProps = {
  /** Tooltip text (action name, optionally with shortcut). */
  content: React.ReactNode;
  children: React.ReactElement;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Hover delay in ms. */
  delayDuration?: number;
};

/**
 * Project tooltip: replaces the browser-native `title=` attribute.
 * Built on the Radix tooltip primitive (arrow, collision-aware, keyboard-focus friendly).
 * Icon-only triggers must still carry their own `aria-label`.
 */
export function AppTooltip({ content, children, side = 'left', delayDuration = 250 }: AppTooltipProps) {
  return (
    <Tooltip delayDuration={delayDuration}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={6}>
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
