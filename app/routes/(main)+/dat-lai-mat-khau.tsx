import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Circle, Eye, EyeOff, KeyRound, Link2Off, Loader2, ShieldCheck } from 'lucide-react';
import xior from 'xior';
import { AuthShell } from '~/components/auth/AuthShell';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { cn } from '~/lib/utils';
import { apiErrorText } from '~/lib/verify-email';

export const meta = () => [
  { title: 'Đặt lại mật khẩu — VCA TCG' },
  { name: 'robots', content: 'noindex' },
  // The token is in the URL on arrival: never pass it on to another site.
  { name: 'referrer', content: 'no-referrer' },
];

const RULES = [
  { label: 'Ít nhất 8 ký tự', test: (v: string) => v.length >= 8 },
  { label: 'Có chữ thường (a–z)', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Có chữ hoa (A–Z)', test: (v: string) => /[A-Z]/.test(v) },
];

type Phase = 'checking' | 'invalid' | 'form' | 'done';

/**
 * Forgot password, step 2: the page the mailed link opens.
 * States: checking → invalid (expired / used: offer a new link) | form → saving → done (go sign in).
 * The token leaves the address bar as soon as it is read, so it is not left in history or screenshots.
 */
export default function ResetPasswordPage() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [token, setToken] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') ?? '';
    window.history.replaceState(null, '', window.location.pathname);
    if (!t) {
      setPhase('invalid');
      return;
    }
    setToken(t);
    xior
      .get('/api/auth/reset-password', { params: { token: t } })
      .then((res) => {
        if (res.data?.valid) {
          setMaskedEmail(res.data.email ?? '');
          setPhase('form');
        } else setPhase('invalid');
      })
      .catch(() => setPhase('invalid'));
  }, []);

  useEffect(() => {
    if (phase === 'form') passwordRef.current?.focus();
    if (phase === 'done') doneRef.current?.focus();
  }, [phase]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const failed = RULES.find((r) => !r.test(password));
    const next: typeof errors = {};
    if (!password) next.password = 'Nhập mật khẩu mới';
    else if (failed) next.password = `Mật khẩu chưa đạt: ${failed.label.toLowerCase()}`;
    if (!next.password && confirm !== password) next.confirm = confirm ? 'Mật khẩu nhập lại không khớp' : 'Nhập lại mật khẩu mới';
    setErrors(next);
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();

    setSaving(true);
    try {
      await xior.post('/api/auth/reset-password', { token, password, confirmPassword: confirm });
      setPhase('done');
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === 'RESET_TOKEN_INVALID') {
        setPhase('invalid');
        return;
      }
      const msg =
        err?.response?.status === 429
          ? 'Bạn thử quá nhanh, đợi một chút rồi thử lại'
          : apiErrorText(err, 'Chưa đặt lại được, bạn thử lại nhé');
      if (data?.field === 'confirmPassword') {
        setErrors({ confirm: msg });
        confirmRef.current?.focus();
      } else if (data?.field === 'password') {
        setErrors({ password: msg });
        passwordRef.current?.focus();
      } else setErrors({ form: msg });
    } finally {
      setSaving(false);
    }
  };

  if (phase === 'checking') {
    return (
      <AuthShell title="Đặt lại mật khẩu" subtitle="Đang kiểm tra liên kết của bạn…">
        <div className="flex items-center gap-3 text-[14px] text-[#5d6680] dark:text-[#b9c5dd]" role="status">
          <Loader2 className="h-5 w-5 animate-spin" /> Đang kiểm tra liên kết…
        </div>
      </AuthShell>
    );
  }

  if (phase === 'invalid') {
    return (
      <AuthShell
        title="Liên kết không còn hiệu lực"
        subtitle="Liên kết đã hết hạn, đã được dùng hoặc chưa đầy đủ."
        footer={<SignInLink />}
      >
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 dark:border-amber-400/30 dark:bg-amber-400/10">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-400/20 dark:text-amber-200">
            <Link2Off className="h-5 w-5" />
          </span>
          <p className="text-[14px] leading-relaxed text-amber-950 dark:text-amber-50">
            Vì an toàn, mỗi liên kết chỉ dùng được một lần và hết hạn sau 30 phút. Nếu bạn đã yêu cầu nhiều lần, chỉ email mới nhất
            còn dùng được.
          </p>
        </div>
        <Button asChild className="bg-vca-900 hover:bg-vca-800 mt-6 h-12 w-full rounded-xl text-[15px] font-semibold text-white">
          <Link to="/quen-mat-khau">Gửi liên kết mới</Link>
        </Button>
      </AuthShell>
    );
  }

  if (phase === 'done') {
    return (
      <AuthShell title="Đã đặt lại mật khẩu" subtitle="Tài khoản của bạn đã an toàn với mật khẩu mới.">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-300/70 bg-emerald-50 p-4 dark:border-emerald-400/30 dark:bg-emerald-400/10">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="text-[14px] leading-relaxed text-emerald-950 dark:text-emerald-50">
            <h2 ref={doneRef} tabIndex={-1} className="font-semibold outline-none">
              Mật khẩu mới đã được lưu
            </h2>
            <p className="mt-0.5">
              Mọi thiết bị đang đăng nhập đã được đăng xuất. VCA cũng đã gửi email xác nhận thay đổi cho bạn.
            </p>
          </div>
        </div>
        <Button asChild className="bg-vca-900 hover:bg-vca-800 mt-6 h-12 w-full rounded-xl text-[15px] font-semibold text-white">
          <Link to="/login" replace>
            Đăng nhập với mật khẩu mới
          </Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Tạo mật khẩu mới" subtitle="Chọn mật khẩu bạn chưa dùng ở VCA và ở các trang khác." footer={<SignInLink />}>
      {maskedEmail && (
        <div className="border-gold-300/60 dark:border-gold-300/30 mb-6 flex items-center gap-3 rounded-2xl border bg-[#fbf8f1] p-3.5 dark:bg-white/[0.04]">
          <span className="bg-vca-900 text-gold-300 grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <KeyRound className="h-4.5 w-4.5" />
          </span>
          <p className="min-w-0 text-[14px] text-[#5d6680] dark:text-[#b9c5dd]">
            Tài khoản <strong className="text-vca-950 font-semibold dark:text-white">{maskedEmail}</strong>
          </p>
        </div>
      )}
      <form onSubmit={submit} noValidate className="space-y-5">
        {/* Lets password managers file the new password under the right account. */}
        <input type="text" name="username" autoComplete="username" value={maskedEmail} readOnly hidden />
        <div className="space-y-2">
          <Label htmlFor="new-password">Mật khẩu mới</Label>
          <div className="relative">
            <Input
              ref={passwordRef}
              id="new-password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              maxLength={128}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={cn('pw-rules', errors.password && 'pw-error')}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password || errors.form) setErrors((x) => ({ ...x, password: undefined, form: undefined }));
              }}
              className="h-12 rounded-xl pr-11"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={show}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer p-1"
            >
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.password && (
            <p id="pw-error" role="alert" className="text-ruby-600 dark:text-ruby-300 text-[13px] font-medium">
              {errors.password}
            </p>
          )}
          <ul id="pw-rules" className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1" aria-label="Yêu cầu mật khẩu">
            {RULES.map((r) => {
              const ok = r.test(password);
              return (
                <li
                  key={r.label}
                  className={cn(
                    'flex items-center gap-1.5 text-[12.5px]',
                    ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#7a8196] dark:text-[#98a3bd]',
                  )}
                >
                  {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                  <span>
                    {r.label}
                    <span className="sr-only">{ok ? ': đạt' : ': chưa đạt'}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Nhập lại mật khẩu mới</Label>
          <Input
            ref={confirmRef}
            id="confirm-password"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirm}
            maxLength={128}
            aria-invalid={Boolean(errors.confirm)}
            aria-describedby={errors.confirm ? 'confirm-error' : undefined}
            onChange={(e) => {
              setConfirm(e.target.value);
              if (errors.confirm) setErrors((x) => ({ ...x, confirm: undefined }));
            }}
            className="h-12 rounded-xl"
          />
          {errors.confirm && (
            <p id="confirm-error" role="alert" className="text-ruby-600 dark:text-ruby-300 text-[13px] font-medium">
              {errors.confirm}
            </p>
          )}
        </div>
        {errors.form && (
          <p
            role="alert"
            className="text-ruby-600 dark:text-ruby-300 rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] font-medium dark:bg-red-500/10"
          >
            {errors.form}
          </p>
        )}
        <Button
          type="submit"
          aria-busy={saving}
          className="bg-vca-900 hover:bg-vca-800 h-12 w-full rounded-xl text-[15px] font-semibold text-white"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Đang lưu…
            </>
          ) : (
            'Lưu mật khẩu mới'
          )}
        </Button>
        <p className="text-[12.5px] leading-relaxed text-[#7a8196] dark:text-[#98a3bd]">
          Sau khi lưu, mọi thiết bị đang đăng nhập sẽ được đăng xuất để bảo vệ tài khoản.
        </p>
      </form>
    </AuthShell>
  );
}

function SignInLink() {
  return (
    <>
      Nhớ ra mật khẩu?{' '}
      <Link to="/login" className="text-vca-700 dark:text-gold-300 font-semibold hover:underline">
        Đăng nhập
      </Link>
    </>
  );
}
