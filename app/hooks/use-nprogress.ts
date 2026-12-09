import { useEffect } from 'react';
import { useFetchers, useNavigation, useRevalidator } from 'react-router';
import NProgress from 'nprogress';

NProgress.configure({ showSpinner: false, trickleSpeed: 120, minimum: 0.12 });

/** Top progress bar for page navigation, form submits, fetchers and revalidation after a mutation. */
export function useNProgress() {
  const navigation = useNavigation();
  const fetchers = useFetchers();
  const revalidator = useRevalidator();
  const busy = navigation.state !== 'idle' || revalidator.state !== 'idle' || fetchers.some((f) => f.state !== 'idle');

  useEffect(() => {
    // Short actions finish before the bar would be noticed: show it only if still busy after 150ms.
    if (!busy) {
      NProgress.done();
      return;
    }
    const t = setTimeout(() => NProgress.start(), 150);
    return () => clearTimeout(t);
  }, [busy]);
}
