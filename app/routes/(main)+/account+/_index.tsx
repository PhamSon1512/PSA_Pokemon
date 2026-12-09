import type { ReactNode } from 'react';
import type { Route } from './+types/_index';
import { useRef, useState } from 'react';
import { useRevalidator } from 'react-router';
import { Camera, Eye, EyeOff, KeyRound, Loader2, Lock, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { getMyProfile } from '~/.server/services/auth.service';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { UserAvatar } from '~/components/ui/user-avatar';
import { http } from '~/lib/http';
import { login as setStoreUser, store } from '~/lib/store';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const profile = await getMyProfile(getDb(context) as any, user.id);
  return Response.json({ profile }, headers ? { headers } : undefined);
}

export const meta: Route.MetaFunction = () => [{ title: 'Hồ sơ — VCA TCG' }];

type Profile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string | null;
  detailedAddress: string | null;
  role: string | null;
};

type FieldKey = 'name' | 'detailedAddress' | 'avatar' | 'currentPassword' | 'newPassword' | 'confirmPassword';
type Errors = Partial<Record<FieldKey, string>>;

const PW_RULES = (v: string) =>
  v.length < 8
    ? 'Mật khẩu phải có ít nhất 8 ký tự'
    : !/[a-z]/.test(v)
      ? 'Mật khẩu cần ít nhất 1 chữ thường'
      : !/[A-Z]/.test(v)
        ? 'Mật khẩu cần ít nhất 1 chữ hoa'
        : undefined;

/** Pull `{message, field}` out of either error shape the API returns. */
function readApiError(err: any): { message: string; field?: string } {
  const data = err?.response?.data;
  if (data?.error && typeof data.error === 'object') return { message: data.error.message, field: data.error.field || undefined };
  if (typeof data?.error === 'string') return { message: data.error, field: data.field };
  return { message: 'Không lưu được, vui lòng thử lại' };
}

export default function ProfilePage({ loaderData }: Route.ComponentProps) {
  const { profile } = loaderData as { profile: Profile };
  const revalidator = useRevalidator();

  const [name, setName] = useState(profile.name);
  const [address, setAddress] = useState(profile.detailedAddress ?? '');
  const [avatar, setAvatar] = useState(profile.avatar ?? '');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const infoDirty =
    name.trim() !== profile.name || address.trim() !== (profile.detailedAddress ?? '') || avatar !== (profile.avatar ?? '');
  const pwTouched = !!(pw.currentPassword || pw.newPassword || pw.confirmPassword);
  const dirty = infoDirty || pwTouched;

  function validate(): Errors {
    const e: Errors = {};
    const n = name.trim();
    if (n.length < 2) e.name = 'Họ và tên phải có ít nhất 2 ký tự';
    else if (n.length > 80) e.name = 'Họ và tên tối đa 80 ký tự';
    else if (/[0-9<>{}]/.test(n)) e.name = 'Họ và tên không được chứa số hoặc ký tự đặc biệt';
    if (address.trim().length > 255) e.detailedAddress = 'Địa chỉ tối đa 255 ký tự';
    if (pwTouched) {
      if (!pw.currentPassword) e.currentPassword = 'Vui lòng nhập mật khẩu hiện tại';
      const rule = PW_RULES(pw.newPassword);
      if (!pw.newPassword) e.newPassword = 'Vui lòng nhập mật khẩu mới';
      else if (rule) e.newPassword = rule;
      else if (pw.newPassword === pw.currentPassword) e.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại';
      if (!pw.confirmPassword) e.confirmPassword = 'Vui lòng nhập lại mật khẩu mới';
      else if (pw.confirmPassword !== pw.newPassword) e.confirmPassword = 'Mật khẩu nhập lại không khớp';
    }
    return e;
  }

  async function onPickFile(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrors((x) => ({ ...x, avatar: 'Chỉ nhận ảnh JPG, PNG hoặc WEBP' }));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrors((x) => ({ ...x, avatar: 'Ảnh tối đa 2MB' }));
      return;
    }
    setUploading(true);
    setErrors((x) => ({ ...x, avatar: undefined }));
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await http.post<{ url: string }>('/api/auth/me/avatar', form);
      setAvatar(res.data.url);
    } catch (err) {
      setErrors((x) => ({ ...x, avatar: readApiError(err).message }));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      const first = Object.keys(e)[0];
      document.getElementById(`pf-${first}`)?.focus();
      return;
    }
    if (!dirty) {
      toast.info('Chưa có thay đổi nào để lưu');
      return;
    }
    setSaving(true);
    const done: string[] = [];
    try {
      if (infoDirty) {
        const res = await http.patch<Profile>('/api/auth/me', {
          name: name.trim(),
          detailedAddress: address.trim(),
          avatar,
        });
        const p = res.data;
        if (store.user) setStoreUser({ ...store.user, name: p.name, avatar: p.avatar ?? undefined });
        done.push('thông tin');
      }
      if (pwTouched) {
        await http.post('/api/auth/change-password', pw);
        setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
        done.push('mật khẩu');
      }
      toast.success(`Đã lưu ${done.join(' và ')}`);
      revalidator.revalidate();
    } catch (err) {
      const { message, field } = readApiError(err);
      if (field && ['name', 'detailedAddress', 'avatar', 'currentPassword', 'newPassword', 'confirmPassword'].includes(field)) {
        setErrors({ [field]: message });
        document.getElementById(`pf-${field}`)?.focus();
      }
      toast.error(done.length ? `Đã lưu ${done.join(' và ')}, nhưng: ${message}` : message);
      if (done.length) revalidator.revalidate();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-[720px]">
      <div className="mb-7">
        <h2 className="text-vca-950 text-xl font-bold dark:text-white">Hồ sơ</h2>
        <p className="text-muted-foreground mt-1 text-sm">Cập nhật thông tin hiển thị và mật khẩu đăng nhập của bạn</p>
      </div>

      <Section icon={<UserRound className="h-4 w-4" />} title="Thông tin cá nhân">
        <div className="mb-6 flex items-center gap-5">
          <div className="relative">
            <UserAvatar key={avatar} name={name} src={avatar} className="h-20 w-20 text-[26px] shadow-inner" />
            {uploading && (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45">
                <Loader2 className="h-6 w-6 animate-spin text-white" />
              </span>
            )}
          </div>
          <div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                id="pf-avatar"
              >
                <Camera className="h-4 w-4" /> {avatar ? 'Đổi ảnh đại diện' : 'Tải ảnh đại diện'}
              </Button>
              {avatar && (
                <Button type="button" variant="ghost" size="sm" disabled={uploading} onClick={() => setAvatar('')}>
                  <Trash2 className="h-4 w-4" /> Gỡ ảnh
                </Button>
              )}
            </div>
            <p className="text-muted-foreground mt-2 text-xs">JPG, PNG hoặc WEBP, tối đa 2MB</p>
            {errors.avatar && (
              <p className="text-destructive mt-1 text-xs" role="alert">
                {errors.avatar}
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => onPickFile(e.target.files?.[0])}
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="name" label="Họ và tên" error={errors.name} className="sm:col-span-2">
            <Input
              id="pf-name"
              value={name}
              maxLength={80}
              autoComplete="name"
              aria-invalid={!!errors.name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
              }}
              className="h-11"
            />
          </Field>
          <ReadOnly label="Email" value={profile.email} />
          <ReadOnly label="Số điện thoại" value={profile.phone} />
          <p className="text-muted-foreground -mt-2 text-xs sm:col-span-2">
            Email và số điện thoại dùng để đăng nhập nên không tự đổi được. Liên hệ VCA nếu cần đổi.
          </p>
          <Field
            id="detailedAddress"
            label="Địa chỉ nhận thẻ"
            hint="Không bắt buộc"
            error={errors.detailedAddress}
            className="sm:col-span-2"
          >
            <Input
              id="pf-detailedAddress"
              value={address}
              maxLength={255}
              autoComplete="street-address"
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
              aria-invalid={!!errors.detailedAddress}
              onChange={(e) => {
                setAddress(e.target.value);
                if (errors.detailedAddress) setErrors((x) => ({ ...x, detailedAddress: undefined }));
              }}
              className="h-11"
            />
          </Field>
        </div>
      </Section>

      <Section
        icon={<KeyRound className="h-4 w-4" />}
        title="Đổi mật khẩu"
        hint="Để trống cả ba ô nếu không muốn đổi. Đổi xong, các thiết bị khác sẽ phải đăng nhập lại."
        action={
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-semibold"
            aria-pressed={showPw}
          >
            {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          </button>
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {(
            [
              ['currentPassword', 'Mật khẩu hiện tại', 'current-password', 'sm:col-span-2'],
              ['newPassword', 'Mật khẩu mới', 'new-password', ''],
              ['confirmPassword', 'Nhập lại mật khẩu mới', 'new-password', ''],
            ] as const
          ).map(([key, label, ac, cls]) => (
            <Field key={key} id={key} label={label} error={errors[key]} className={cls}>
              <Input
                id={`pf-${key}`}
                type={showPw ? 'text' : 'password'}
                value={pw[key]}
                maxLength={128}
                autoComplete={ac}
                aria-invalid={!!errors[key]}
                onChange={(e) => {
                  setPw((x) => ({ ...x, [key]: e.target.value }));
                  if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
                }}
                className="h-11"
              />
            </Field>
          ))}
          <p className="text-muted-foreground -mt-2 text-xs sm:col-span-2">Ít nhất 8 ký tự, có chữ hoa và chữ thường</p>
        </div>
      </Section>

      <div className="border-line flex items-center justify-end gap-3 border-t pt-6">
        {dirty && !saving && <span className="text-muted-foreground mr-auto text-xs">Bạn có thay đổi chưa lưu</span>}
        <Button type="submit" disabled={saving || uploading} className="h-11 min-w-[160px]">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
          {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
        </Button>
      </div>
    </form>
  );
}

function Section({
  icon,
  title,
  hint,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mb-8">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-bold">
            <span className="bg-brand-soft text-brand-dark grid h-7 w-7 place-items-center rounded-lg">{icon}</span>
            {title}
          </h3>
          {hint && <p className="text-muted-foreground mt-1.5 text-xs">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={`pf-${id}`} className="mb-1.5 flex items-baseline justify-between text-[13px] font-semibold">
        {label}
        {hint && <span className="text-muted-foreground text-[11px] font-normal">{hint}</span>}
      </label>
      {children}
      {error && (
        <p className="text-destructive mt-1.5 text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold">
        {label} <Lock className="text-muted-foreground h-3 w-3" aria-label="Không sửa được" />
      </div>
      <div className="border-line flex h-11 items-center rounded-md border bg-[#f6f7fa] px-3 text-sm text-[#565d68] dark:bg-white/5">
        {value}
      </div>
    </div>
  );
}
