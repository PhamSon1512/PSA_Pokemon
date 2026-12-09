import type { Route } from './+types/_layout';
import type { SiteSettings } from '~/.server/services/settings.service';
import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { getDb } from '~/.server/db';
import { hasSession } from '~/.server/guard';
import { getAutoloadSettings, parseSiteSettings } from '~/.server/services/settings.service';
import { FloatingActions } from '~/components/layout/FloatingActions';
import { Footer } from '~/components/layout/Footer';
import { Header } from '~/components/layout/Header';
import { RouteError } from '~/components/RouteError';
import { isChristmasSeason } from '~/components/xmas/decor';
import { Snowfall } from '~/components/xmas/Snowfall';
import { logout, restoreFromStorage, store } from '~/lib/store';

const SNOW_KEY = 'vca_snow';

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = getDb(context);
  // Structured settings (the flat autoload map used to be passed straight through, so every
  // `settings.site.*` / `settings.chat.*` read was undefined and admin edits never showed).
  const settings = parseSiteSettings(await getAutoloadSettings(db));
  const mode = settings.features.xmas;
  // Decided on the server so SSR and hydration agree on the decorations.
  return {
    settings,
    xmas: mode === 'on' || (mode === 'auto' && isChristmasSeason()),
    signedIn: await hasSession(request, context),
  };
}

export default function MainLayout({ loaderData }: Route.ComponentProps) {
  const { settings, xmas, signedIn } = loaderData as unknown as { settings: SiteSettings; xmas: boolean; signedIn: boolean };

  // On a full page load the server knows whether the session cookies exist (they are HttpOnly):
  // drop a remembered user whose session is gone, so the header doesn't show a stale account.
  useEffect(() => {
    restoreFromStorage();
    if (store.user && !signedIn) logout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Snow is on by default in season; a visitor who turns it off keeps it off.
  const [snowOn, setSnowOn] = useState(false);
  useEffect(() => {
    if (xmas) setSnowOn(localStorage.getItem(SNOW_KEY) !== 'off');
  }, [xmas]);
  const toggleSnow = useCallback(() => {
    setSnowOn((on) => {
      localStorage.setItem(SNOW_KEY, on ? 'off' : 'on');
      return !on;
    });
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <Header settings={settings} xmas={xmas} />
      <main className="flex-1">
        <Outlet context={{ settings, xmas }} />
      </main>
      <Footer settings={settings} xmas={xmas} />
      <FloatingActions settings={settings} snow={xmas ? { on: snowOn, toggle: toggleSnow } : undefined} />
      {xmas && <Snowfall enabled={snowOn} />}
    </div>
  );
}

export function ErrorBoundary() {
  return <RouteError />;
}
