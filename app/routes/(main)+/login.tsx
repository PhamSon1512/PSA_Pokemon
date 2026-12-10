import type { Route } from './+types/login';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { useSnapshot } from 'valtio';
import xior from 'xior';
import { hasSession } from '~/.server/guard';
import { AuthShell } from '~/components/auth/AuthShell';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { isAdminRole } from '~/lib/roles';
import { login, logout, restoreFromStorage, store } from '~/lib/store';
import { rememberPendingVerification } from '~/lib/verify-email';

export async function loader({ request, context }: Route.LoaderArgs) {
  return { signedIn: await hasSession(request, context) };
}

export default function LoginPage({ loaderData }: Route.ComponentProps) {
  const { signedIn } = loaderData;
  const navigate = useNavigate();
  const snap = useSnapshot(store);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const validate = (v: { email: string; password: string }) => {
    const next: { email?: string; password?: string } = {};
    const id = v.email.trim();
    if (!id) next.email = 'Vui lòng nhập email hoặc số điện thoại';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(id) && !/^0\d{9,10}$/.test(id))
      next.email = 'Email hoặc số điện thoại chưa đúng định dạng';
    if (!v.password) next.password = 'Vui lòng nhập mật khẩu';
    else if (v.password.length > 128) next.password = 'Mật khẩu tối đa 128 ký tự';
    return next;
  };

  // Already signed in → leave the login page. A remembered user without a server session is stale.
  // (Auth cookies are HttpOnly: the loader tells us whether the session exists.)
  // Runs on arrival only: after a successful submit, handleSubmit navigates by itself.
  useEffect(() => {
    restoreFromStorage();
    const remembered = store.user;
    if (!remembered) return;
    if (signedIn) navigate(isAdminRole(remembered.role) ? '/admin' : '/', { replace: true });
    else logout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate({ email, password });
    setErrors(found);
    if (found.email || found.password) {
      document.getElementById(found.email ? 'email' : 'password')?.focus();
      return;
    }
    setSubmitting(true);

    try {
      const res = await xior.post('/api/auth/login', { email, password });

      toast.success('Đăng nhập thành công');

      const user = res.data?.user || res.data;

      const isUserAdmin = isAdminRole(user.role);

      // Update global state & localStorage synchronously
      login({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar || '',
      });

      const target = isUserAdmin ? '/admin' : '/';
      navigate(target, { replace: true });
    } catch (err: any) {
      const data = err?.response?.data;
      // Right password, email not confirmed: a fresh code is already on its way.
      if (data?.code === 'EMAIL_NOT_VERIFIED' && data?.email) {
        rememberPendingVerification(data.email, Number(data.retryAfter) || 60);
        toast.info('Tài khoản chưa xác thực email. Nhập mã 6 số VCA vừa gửi nhé');
        navigate('/xac-thuc-email');
        return;
      }
      const msg =
        data?.error?.message ||
        (typeof data?.error === 'string' ? data.error : null) ||
        data?.message ||
        'Email/số điện thoại hoặc mật khẩu không đúng';
      toast.error(err?.response?.status === 429 ? 'Bạn thử quá nhiều lần, vui lòng đợi một chút rồi thử lại' : msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Chào mừng bạn trở lại"
      subtitle="Đăng nhập để mở túi, xem bộ sưu tập và theo dõi đơn giao thẻ."
      footer={
        <>
          Lần đầu đến với VCA?{' '}
          <Link to="/register" className="text-vca-700 dark:text-gold-300 font-semibold hover:underline">
            Tạo tài khoản miễn phí
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">
            Email hoặc số điện thoại{' '}
            <span className="text-ruby-500" aria-hidden>
              *
            </span>
          </Label>
          <Input
            id="email"
            type="text"
            autoComplete="username"
            placeholder="ban@email.com"
            value={email}
            maxLength={254}
            required
            aria-required
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors((x) => ({ ...x, email: undefined }));
            }}
            onBlur={() => email && setErrors((x) => ({ ...x, email: validate({ email, password: 'x' }).email }))}
            className="h-11 rounded-xl"
          />
          {errors.email && (
            <p id="email-error" role="alert" className="text-ruby-600 dark:text-ruby-300 text-[12.5px]">
              {errors.email}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">
              Mật khẩu{' '}
              <span className="text-ruby-500" aria-hidden>
                *
              </span>
            </Label>
            <Link
              to="/quen-mat-khau"
              state={{ email: email.trim() }}
              className="text-vca-700 dark:text-gold-300 text-[12.5px] font-semibold hover:underline"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              value={password}
              maxLength={128}
              required
              aria-required
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'password-error' : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((x) => ({ ...x, password: undefined }));
              }}
              className="h-11 rounded-xl pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.password && (
            <p id="password-error" role="alert" className="text-ruby-600 dark:text-ruby-300 text-[12.5px]">
              {errors.password}
            </p>
          )}
        </div>

        <Button
          type="submit"
          disabled={submitting}
          className="bg-vca-900 hover:bg-vca-800 h-11 w-full rounded-xl font-semibold text-white shadow-md"
        >
          {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </Button>
        <p className="text-[12px] text-[#7a8196]">
          <span className="text-ruby-500">*</span> Thông tin bắt buộc
        </p>
      </form>
    </AuthShell>
  );
}

export const meta = () => [{ title: 'Đăng nhập — VCA TCG' }];
