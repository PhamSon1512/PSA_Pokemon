import type { AppLoadContext } from 'react-router';
import type { SiteFeatures } from './services/settings.service';
import { redirect } from 'react-router';
import { getDb } from './db';
import { getAutoloadSettings, parseSiteSettings } from './services/settings.service';

type PageFeature = 'shop' | 'grading';

/** Feature flags from the cached autoload settings (60s TTL, invalidated on save in this isolate). */
export async function getFeatures(db: Parameters<typeof getAutoloadSettings>[0]): Promise<SiteFeatures> {
  return parseSiteSettings(await getAutoloadSettings(db)).features;
}

/** Page guard: a switched-off area sends visitors back to the home page (spec 5.4 §1). */
export async function requireFeature(context: AppLoadContext, feature: PageFeature): Promise<void> {
  const features = await getFeatures(getDb(context));
  if (!features[feature]) throw redirect('/');
}
