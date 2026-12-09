import type { Route } from './+types/_index';
import type { GeneralSettingsErrors, GeneralSettingsInput } from '~/lib/general-settings';
import { data } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { getAllSettings, getSiteSettings, updateSettingsMap } from '~/.server/services/settings.service';
import { validateGeneralSettings } from '~/lib/general-settings';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const site = await getSiteSettings(getDb(context));
  const initial: GeneralSettingsInput = {
    name: site.site.name,
    tagline: site.site.tagline,
    description: site.site.description,
    logoUrl: site.site.logoUrl,
    email: site.footer.email,
    address: site.footer.address,
    social: site.social,
  };
  return data({ initial, domain: site.site.domain }, headers ? { headers } : undefined);
}

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  let input: GeneralSettingsInput;
  try {
    input = JSON.parse(String((await request.formData()).get('payload') ?? ''));
  } catch {
    return data(
      { ok: false as const, errors: {} as GeneralSettingsErrors, message: 'Dữ liệu gửi lên không hợp lệ' },
      { status: 400 },
    );
  }
  const { updates, errors } = validateGeneralSettings(input);
  if (Object.keys(errors).length) {
    return data({ ok: false as const, errors, message: 'Vui lòng sửa các ô báo lỗi' }, { status: 400 });
  }
  const db = getDb(context);
  const before = await getAllSettings(db);
  // social.* keys are always written once so a blank value means "hidden" (not "fall back to old keys").
  const changed = Object.entries(updates).filter(([k, v]) => before[k] === undefined || before[k] !== v);
  if (changed.length) {
    // updateSettingsMap invalidates the 60s autoload cache, so public pages show the change right away.
    await updateSettingsMap(db, Object.fromEntries(changed));
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'SETTINGS_UPDATED',
      resource: 'settings',
      summary: `Cập nhật cài đặt chung: ${changed.map(([k]) => k).join(', ')}`,
      metadata: Object.fromEntries(changed.map(([k, v]) => [k, { from: before[k] ?? null, to: v }])),
      ip: request.headers.get('cf-connecting-ip'),
    });
  }
  return data({
    ok: true as const,
    errors: {} as GeneralSettingsErrors,
    message: changed.length ? 'Đã lưu cài đặt chung. Trang công khai đã cập nhật.' : 'Không có thay đổi nào',
  });
}
