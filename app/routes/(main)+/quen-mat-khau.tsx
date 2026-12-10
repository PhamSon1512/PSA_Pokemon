import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowLeft, Loader2, MailCheck, MailWarning, RotateCw } from 'lucide-react';
import xior from 'xior';
import { AuthShell } from '~/components/auth/AuthShell';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { apiErrorText } from '~/lib/verify-email';

export const meta = () => [{ title: 'Quên mật khẩu — VCA TCG' }, { name: 'robots', content: 'noindex' }];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^(\+?84|0)\d{9,10}$/;

function validate(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Nhập email hoặc số điện thoại đã đăng ký';
  if (v.includes('@') ? !EMAIL_RE.test(v) : !PHONE_RE.test(v.replace(/[\s.-]/g, ''))) {
    return 'Email hoặc số điện thoại chưa đúng định dạng';
  }
  return null;
}

/**
 * Forgot password, step 1: ask for the email (or phone), mail a reset link.
 * States: form → sending → sent (resend after a countdown, or use another address).
 * The answer is the same whether or not an account exists, so the copy says "if … is registered".
 */
export default function ForgotPasswordPage() {
  const location = useLocation();
  // The login page hands over what was typed there through router state, never the URL.
  const handed = (location.state as { email?: string } | null)?.email ?? '';
  const [value, setValue] = useState(handed);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sentTo) headingRef.current?.focus();
  }, [sentTo]);

  const send = async (target: string, isResend = false) => {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await xior.post('/api/auth/forgot-password', { email: target.trim() });
      setSentTo(target.trim());
      setResendAt(Date.now() + (Number(res.data?.retryAfter) || 60) * 1000);
      setNow(Date.now());
      if (isResend) setNotice('Đã gửi lại liên kết. Liên kết cũ không còn dùng được.');
    } catch (err: any) {
      const msg =
        err?.response?.status === 429
          ? 'Bạn yêu cầu quá nhanh, đợi một chút rồi thử lại'
          : apiErrorText(err, 'Chưa gửi được yêu cầu, bạn thử lại nhé');
      if (isResend) setNotice(msg);
      else {
        setError(msg);
        inputRef.current?.focus();
      }
    } finally {
      setSending(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const problem = validate(value);
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    void send(value);
  };

  if (sentTo) {
    return (
      <AuthShell
        title="Kiểm tra hộp thư của bạn"
        subtitle="Liên kết đặt lại mật khẩu đang trên đường tới."
        footer={<BackToLogin />}
      >
        <div className="border-gold-300/60 dark:border-gold-300/30 flex items-start gap-3 rounded-2xl border bg-[#fbf8f1] p-4 dark:bg-white/[0.04]">
          <span className="bg-vca-900 text-gold-300 grid h-10 w-10 shrink-0 place-items-center rounded-full">
            <MailCheck className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 text-[14px] leading-relaxed">
            <p ref={headingRef} tabIndex={-1} className="text-vca-950 outline-none dark:text-white">
              Nếu <strong className="font-semibold break-all">{sentTo}</strong> đã đăng ký tài khoản VCA, bạn sẽ nhận được email kèm
              liên kết đặt lại mật khẩu trong ít phút.
            </p>
            <p className="mt-1 text-[12.5px] text-[#5d6680] dark:text-[#b9c5dd]">
              Liên kết có hiệu lực 30 phút và chỉ dùng được một lần.
            </p>
          </div>
        </div>

        <ol className="text-vca-950 mt-6 space-y-3 text-[14px] dark:text-white">
          {[
            'Mở email “Đặt lại mật khẩu tài khoản VCA TCG”',
            'Bấm nút “Đặt lại mật khẩu” trong email',
            'Tạo mật khẩu mới rồi đăng nhập lại',
          ].map((step, i) => (
            <li key={step} className="flex items-start gap-3">
              <span className="bg-vca-900/[0.06] text-vca-800 dark:text-gold-300 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold dark:bg-white/10">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>

        <div
          role="note"
          className="mt-6 flex gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 px-3.5 py-3 text-left text-[13px] leading-relaxed text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"
        >
          <MailWarning className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
          <p>
            <strong className="font-bold">Không thấy email?</strong> Kiểm tra thư mục{' '}
            <strong className="font-bold">Spam / Thư rác</strong> hoặc <strong className="font-bold">Quảng cáo</strong>, tìm người
            gửi <strong className="font-bold">“VCA TCG”</strong>. Nếu thấy, bấm “Không phải thư rác” để lần sau mail vào thẳng hộp
            thư.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
          <span className="text-[#5d6680] dark:text-[#b9c5dd]">Vẫn chưa nhận được?</span>
          {wait > 0 ? (
            <span className="text-[#5d6680] tabular-nums dark:text-[#b9c5dd]">Gửi lại sau {wait} giây</span>
          ) : (
            <button
              type="button"
              onClick={() => void send(sentTo, true)}
              disabled={sending}
              className="text-vca-700 dark:text-gold-300 inline-flex items-center gap-1.5 font-semibold hover:underline disabled:opacity-60"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />} Gửi lại liên kết
            </button>
          )}
        </div>
        <p className="mt-2 min-h-[20px] text-[13px] text-[#5d6680] dark:text-[#b9c5dd]" aria-live="polite">
          {notice}
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[#7a8196] dark:text-[#98a3bd]">
          Nhập nhầm địa chỉ?{' '}
          <button
            type="button"
            onClick={() => {
              setSentTo(null);
              setNotice(null);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            className="text-vca-700 dark:text-gold-300 font-semibold hover:underline"
          >
            Dùng email khác
          </button>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Quên mật khẩu?"
      subtitle="Nhập email hoặc số điện thoại đã đăng ký, VCA sẽ gửi liên kết để bạn tạo mật khẩu mới."
      footer={<BackToLogin />}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="forgot-email">Email hoặc số điện thoại</Label>
          <Input
            ref={inputRef}
            id="forgot-email"
            type="text"
            inputMode="email"
            autoComplete="username"
            autoFocus
            placeholder="ban@email.com"
            value={value}
            maxLength={254}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'forgot-error' : 'forgot-hint'}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            className="h-12 rounded-xl"
          />
          {error ? (
            <p id="forgot-error" role="alert" className="text-ruby-600 dark:text-ruby-300 text-[13px] font-medium">
              {error}
            </p>
          ) : (
            <p id="forgot-hint" className="text-[12.5px] text-[#7a8196] dark:text-[#98a3bd]">
              Liên kết sẽ được gửi tới email của tài khoản.
            </p>
          )}
        </div>
        <Button
          type="submit"
          aria-busy={sending}
          className="bg-vca-900 hover:bg-vca-800 h-12 w-full rounded-xl text-[15px] font-semibold text-white"
        >
          {sending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Đang gửi…
            </>
          ) : (
            'Gửi liên kết đặt lại'
          )}
        </Button>
      </form>
    </AuthShell>
  );
}

function BackToLogin() {
  return (
    <Link to="/login" className="text-vca-700 dark:text-gold-300 inline-flex items-center gap-1.5 font-semibold hover:underline">
      <ArrowLeft className="h-4 w-4" /> Quay lại đăng nhập
    </Link>
  );
}
