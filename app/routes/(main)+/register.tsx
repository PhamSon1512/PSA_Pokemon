import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useForm } from '@mantine/form';
import { CheckCircle2, Eye, EyeOff, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import xior from 'xior';
import { AuthShell } from '~/components/auth/AuthShell';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { rememberPendingVerification } from '~/lib/verify-email';

export default function RegisterPage() {
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const form = useForm({
    initialValues: {
      name: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
    validate: {
      name: (value) => {
        if (value.trim().length < 2) return 'Họ và tên phải có ít nhất 2 ký tự';
        if (value.trim().length > 100) return 'Họ và tên tối đa 100 ký tự';
        if (/[0-9<>{}]/.test(value)) return 'Họ và tên không được chứa số hoặc ký tự đặc biệt';
        return null;
      },
      email: (value) => {
        const v = value.trim();
        if (!v) return 'Vui lòng nhập email';
        if (v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Email không hợp lệ';
        return null;
      },
      phone: (value) => {
        if (!value) return 'Vui lòng nhập số điện thoại';
        if (!/^\d+$/.test(value)) return 'Số điện thoại chỉ được chứa số';
        if (!/^0\d{9,10}$/.test(value)) return 'Số điện thoại gồm 10–11 số và bắt đầu bằng 0';
        return null;
      },
      password: (value) => {
        if (value.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự';
        if (value.length > 128) return 'Mật khẩu tối đa 128 ký tự';
        if (!/[a-z]/.test(value)) return 'Mật khẩu phải chứa ít nhất 1 chữ thường';
        if (!/[A-Z]/.test(value)) return 'Mật khẩu phải chứa ít nhất 1 chữ hoa';
        return null;
      },
      confirmPassword: (value, values) => (value !== values.password ? 'Mật khẩu xác nhận không khớp' : null),
    },
  });

  const [submitting, setSubmitting] = useState(false);
  const handleSubmit = form.onSubmit(
    async (values) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        const email = values.email.trim().toLowerCase();
        const res = await xior.post('/api/auth/register', {
          email,
          password: values.password,
          name: values.name.trim(),
          phone: values.phone,
        });
        if (res.data?.verificationRequired) {
          // Step 2: the code VCA just mailed. Email travels in sessionStorage, never in the URL.
          rememberPendingVerification(email, Number(res.data.retryAfter) || 60);
          navigate('/xac-thuc-email');
          return;
        }
        toast.success('Tạo tài khoản thành công. Đăng nhập để bắt đầu nhé!');
        navigate('/login');
      } catch (err: any) {
        const data = err?.response?.data;
        const msg =
          data?.error?.message ||
          (typeof data?.error === 'string' ? data.error : null) ||
          data?.message ||
          'Chưa tạo được tài khoản, bạn thử lại nhé';
        if (data?.error?.field && data.error.field in form.values) form.setFieldError(data.error.field, msg);
        toast.error(err?.response?.status === 429 ? 'Bạn thao tác quá nhanh, vui lòng đợi một chút rồi thử lại' : msg);
      } finally {
        setSubmitting(false);
      }
    },
    // Move focus to the first field that needs attention.
    (errs) => {
      const first = ['name', 'phone', 'email', 'password', 'confirmPassword'].find((k) => errs[k]);
      if (first) document.getElementById(first)?.focus();
    },
  );

  // Ngăn chặn extension (trình quản lý mật khẩu) hoặc autofill tự động lock scroll của trang
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'style' || mutation.attributeName === 'data-scroll-locked') {
          if (document.body.style.overflow === 'hidden' || document.body.hasAttribute('data-scroll-locked')) {
            document.body.style.overflow = '';
            document.body.style.pointerEvents = '';
            document.body.removeAttribute('data-scroll-locked');
          }
        }
      });
    });

    observer.observe(document.body, { attributes: true });

    // Cleanup if there are residual locks
    document.body.style.overflow = '';
    document.body.style.pointerEvents = '';
    document.body.removeAttribute('data-scroll-locked');

    return () => observer.disconnect();
  }, []);

  return (
    <AuthShell
      wide
      title="Tạo tài khoản VCA"
      subtitle="Miễn phí, chưa đến một phút. Địa chỉ nhận thẻ bạn chỉ cần điền khi tạo đơn giao."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link to="/login" className="text-vca-700 dark:text-gold-300 font-semibold hover:underline">
            Đăng nhập
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">
                Họ và tên <span className="text-red-500">*</span>
              </Label>
              <Input
                id="name"
                autoComplete="name"
                {...form.getInputProps('name')}
                onChange={(e) => form.setFieldValue('name', e.target.value.replace(/[0-9]/g, ''))}
                className="h-11 rounded-xl"
              />
              {form.errors.name && <p className="text-destructive text-[0.75rem]">{form.errors.name}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">
                Số điện thoại <span className="text-red-500">*</span>
              </Label>
              <Input
                id="phone"
                type="tel"
                autoComplete="tel"
                maxLength={11}
                {...form.getInputProps('phone')}
                onChange={(e) => form.setFieldValue('phone', e.target.value.replace(/\D/g, ''))}
                className="h-11 rounded-xl"
              />
              {form.errors.phone && <p className="text-destructive text-[0.75rem]">{form.errors.phone}</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">
              Email <span className="text-red-500">*</span>
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              {...form.getInputProps('email')}
              className="h-11 rounded-xl"
            />
            {form.errors.email && <p className="text-destructive text-[0.75rem]">{form.errors.email}</p>}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="password">
                Mật khẩu <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  {...form.getInputProps('password')}
                  className="h-11 rounded-xl pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {form.errors.password && <p className="text-destructive text-[0.75rem]">{form.errors.password}</p>}

              <div className="mt-2 space-y-1.5">
                <div
                  className={`flex items-center gap-1.5 text-[0.75rem] ${form.values.password.length >= 8 ? 'text-green-600' : 'text-[#8b8f9c]'}`}
                >
                  {form.values.password.length >= 8 ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  Ít nhất 8 ký tự
                </div>
                <div
                  className={`flex items-center gap-1.5 text-[0.75rem] ${/[a-z]/.test(form.values.password) ? 'text-green-600' : 'text-[#8b8f9c]'}`}
                >
                  {/[a-z]/.test(form.values.password) ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  Có ít nhất 1 chữ thường
                </div>
                <div
                  className={`flex items-center gap-1.5 text-[0.75rem] ${/[A-Z]/.test(form.values.password) ? 'text-green-600' : 'text-[#8b8f9c]'}`}
                >
                  {/[A-Z]/.test(form.values.password) ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  Có ít nhất 1 chữ hoa
                </div>
                <div
                  className={`flex items-center gap-1.5 text-[0.75rem] ${form.values.password && form.values.password === form.values.confirmPassword ? 'text-green-600' : 'text-[#8b8f9c]'}`}
                >
                  {form.values.password && form.values.password === form.values.confirmPassword ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <XCircle size={14} />
                  )}
                  Xác nhận mật khẩu trùng khớp
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">
                Xác nhận mật khẩu <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  {...form.getInputProps('confirmPassword')}
                  className="h-11 rounded-xl pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {form.errors.confirmPassword && <p className="text-destructive text-[0.75rem]">{form.errors.confirmPassword}</p>}
            </div>
          </div>
        </div>

        <Button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="bg-vca-900 hover:bg-vca-800 h-11 w-full rounded-xl font-semibold text-white shadow-md"
        >
          {submitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </Button>
        <p className="-mt-3 text-[12px] text-[#7a8196]">
          <span className="text-red-500">*</span> Thông tin bắt buộc
        </p>
      </form>
    </AuthShell>
  );
}

export const meta = () => [{ title: 'Đăng ký tài khoản — VCA TCG' }];
