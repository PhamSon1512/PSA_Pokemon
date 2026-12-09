import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CheckCircle2, Loader2, MailCheck, MailWarning, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import xior from 'xior';
import { AuthShell } from '~/components/auth/AuthShell';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { isAdminRole } from '~/lib/roles';
import { login } from '~/lib/store';
import { cn } from '~/lib/utils';
import { apiErrorText, clearPendingVerification, readPendingVerification, rememberPendingVerification } from '~/lib/verify-email';

export const meta = () => [{ title: 'Xác thực email — VCA TCG' }, { name: 'robots', content: 'noindex' }];

const LEN = 6;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Sign-up step 2: the 6-digit code VCA mailed.
 * States: ready → verifying → (error: message under the boxes, boxes cleared, focus back on box 1) → done.
 * Resend waits out a countdown; the email is asked for only when the screen was opened without one.
 */
export default function VerifyEmailPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(''));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [done, setDone] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const pending = readPendingVerification();
    if (pending) {
      setEmail(pending.email);
      setResendAt(pending.resendAt);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && email) boxes.current[0]?.focus();
  }, [ready, email]);

  // Countdown tick only while a wait is running.
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const code = digits.join('');

  const submit = async (value = code) => {
    if (verifying || done) return;
    if (value.length !== LEN) {
      setError(`Nhập đủ ${LEN} chữ số trong email`);
      boxes.current[Math.min(value.length, LEN - 1)]?.focus();
      return;
    }
    setVerifying(true);
    setError(null);
    setNotice(null);
    try {
      const res = await xior.post('/api/auth/verify-email', { email, code: value });
      const user = res.data.user;
      setDone(true);
      clearPendingVerification();
      login({ id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar || '' });
      toast.success('Tài khoản đã được kích hoạt. Chào mừng bạn đến VCA!');
      setTimeout(() => navigate(isAdminRole(user.role) ? '/admin' : '/', { replace: true }), 900);
    } catch (err: any) {
      setError(
        err?.response?.status === 429
          ? 'Bạn thử quá nhanh, đợi một chút rồi nhập lại'
          : apiErrorText(err, 'Chưa xác thực được, bạn thử lại nhé'),
      );
      setDigits(Array(LEN).fill(''));
      boxes.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const setAt = (from: number, chars: string) => {
    const only = chars.replace(/\D/g, '');
    if (!only) return;
    const next = [...digits];
    for (let i = 0; i < only.length && from + i < LEN; i++) next[from + i] = only[i];
    setDigits(next);
    setError(null);
    const filled = next.join('');
    const nextEmpty = next.findIndex((d) => !d);
    if (nextEmpty === -1) {
      boxes.current[LEN - 1]?.blur();
      void submit(filled);
    } else {
      boxes.current[Math.max(nextEmpty, Math.min(from + only.length, LEN - 1))]?.focus();
    }
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[i]) next[i] = '';
      else if (i > 0) {
        next[i - 1] = '';
        boxes.current[i - 1]?.focus();
      }
      setDigits(next);
    } else if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < LEN - 1) boxes.current[i + 1]?.focus();
    else if (e.key === 'Enter') void submit();
  };

  const resend = async () => {
    if (resending || wait > 0) return;
    setResending(true);
    setError(null);
    try {
      const res = await xior.post('/api/auth/resend-code', { email });
      const retry = Number(res.data?.retryAfter) || 60;
      rememberPendingVerification(email, retry);
      setResendAt(Date.now() + retry * 1000);
      setNow(Date.now());
      setDigits(Array(LEN).fill(''));
      setNotice(`Đã gửi mã mới tới ${email}. Mã cũ không còn dùng được.`);
      boxes.current[0]?.focus();
    } catch (err: any) {
      setError(
        err?.response?.status === 429
          ? 'Bạn gửi lại quá nhiều lần, đợi một phút rồi thử lại'
          : apiErrorText(err, 'Chưa gửi lại được mã'),
      );
    } finally {
      setResending(false);
    }
  };

  const applyEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const v = emailDraft.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) {
      setEmailError('Nhập email bạn đã dùng để đăng ký');
      document.getElementById('verify-email-input')?.focus();
      return;
    }
    setEmail(v);
    setResendAt(0);
    setNotice('Bấm "Gửi lại mã" nếu bạn chưa có mã hoặc mã đã hết hạn.');
  };

  if (!ready)
    return (
      <AuthShell title="Xác thực email" subtitle="Đang tải…">
        {null}
      </AuthShell>
    );

  if (!email) {
    return (
      <AuthShell
        title="Xác thực email"
        subtitle="Nhập email bạn đã dùng để đăng ký, VCA sẽ gửi mã 6 số để kích hoạt tài khoản."
        footer={<HelpFooter />}
      >
        <form onSubmit={applyEmail} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="verify-email-input">Email đăng ký</Label>
            <Input
              id="verify-email-input"
              type="email"
              autoComplete="email"
              value={emailDraft}
              onChange={(e) => {
                setEmailDraft(e.target.value);
                setEmailError(null);
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'verify-email-error' : undefined}
              className="h-12 rounded-xl"
              placeholder="ban@email.com"
            />
            {emailError && (
              <p id="verify-email-error" role="alert" className="text-ruby-600 text-[13px] font-medium">
                {emailError}
              </p>
            )}
          </div>
          <Button type="submit" className="bg-vca-900 hover:bg-vca-800 h-12 w-full rounded-xl text-[15px] font-semibold text-white">
            Tiếp tục
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Xác thực email" subtitle="Bước cuối để kích hoạt tài khoản VCA của bạn." footer={<HelpFooter />}>
      <div className="border-gold-300/60 dark:border-gold-300/30 flex items-start gap-3 rounded-2xl border bg-[#fbf8f1] p-4 dark:bg-white/[0.04]">
        <span className="bg-vca-900 text-gold-300 grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <MailCheck className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 text-[14px] leading-relaxed">
          <p className="text-vca-950 dark:text-white">Mã 6 số đã được gửi tới</p>
          <p className="text-vca-950 truncate font-semibold dark:text-white" title={email}>
            {email}
          </p>
          <p className="mt-0.5 text-[12.5px] text-[#5d6680] dark:text-[#b9c5dd]">Mã có hiệu lực 10 phút.</p>
        </div>
      </div>

      <form
        className="mt-7"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={done}>
          <legend id="code-label" className="text-vca-950 mb-3 text-[14px] font-semibold dark:text-white">
            Nhập mã xác thực
          </legend>
          <div className="flex justify-between gap-2 sm:gap-3" role="group" aria-labelledby="code-label">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
                value={d}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={i === 0 ? LEN : 1}
                aria-label={`Chữ số ${i + 1} trên ${LEN}`}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'code-error' : undefined}
                onChange={(e) => setAt(i, e.target.value)}
                onKeyDown={(e) => onKeyDown(i, e)}
                onPaste={(e) => {
                  e.preventDefault();
                  setAt(0, e.clipboardData.getData('text'));
                }}
                onFocus={(e) => e.target.select()}
                className={cn(
                  'text-vca-950 h-14 w-full min-w-0 rounded-xl border-2 bg-white text-center font-mono text-[24px] font-bold transition-colors outline-none sm:h-16 sm:text-[28px] dark:bg-white/[0.06] dark:text-white',
                  'focus:border-vca-600 focus:ring-vca-600/15 focus:ring-4',
                  error ? 'border-ruby-500' : d ? 'border-gold-400' : 'border-vca-900/15 dark:border-white/15',
                  done && 'border-emerald-500',
                )}
              />
            ))}
          </div>
        </fieldset>

        <div className="mt-3 min-h-[22px]" aria-live="polite">
          {error ? (
            <p id="code-error" role="alert" className="text-ruby-600 text-[13.5px] font-medium">
              {error}
            </p>
          ) : done ? (
            <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Đã xác thực, đang đăng nhập…
            </p>
          ) : notice ? (
            <p className="text-[13.5px] text-[#5d6680] dark:text-[#b9c5dd]">{notice}</p>
          ) : null}
        </div>

        <Button
          type="submit"
          className="bg-vca-900 hover:bg-vca-800 mt-4 h-12 w-full rounded-xl text-[15px] font-semibold text-white"
          aria-busy={verifying}
        >
          {verifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Đang xác thực…
            </>
          ) : done ? (
            'Đã kích hoạt'
          ) : (
            'Xác thực và đăng nhập'
          )}
        </Button>
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
        <span className="text-[#5d6680] dark:text-[#b9c5dd]">Chưa nhận được mã?</span>
        {wait > 0 ? (
          <span className="text-[#5d6680] tabular-nums dark:text-[#b9c5dd]" aria-live="off">
            Gửi lại sau {wait} giây
          </span>
        ) : (
          <button
            type="button"
            onClick={resend}
            disabled={resending || done}
            className="text-vca-700 dark:text-gold-300 inline-flex items-center gap-1.5 font-semibold hover:underline disabled:opacity-60"
          >
            {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />} Gửi lại mã
          </button>
        )}
      </div>
      <div
        role="note"
        className="mt-3 flex gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 px-3.5 py-3 text-left text-[13px] leading-relaxed text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"
      >
        <MailWarning className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
        <p>
          <strong className="font-bold">Không thấy email?</strong> Hãy kiểm tra thư mục{' '}
          <strong className="font-bold">Spam / Thư rác</strong> hoặc <strong className="font-bold">Quảng cáo</strong>, tìm người gửi{' '}
          <strong className="font-bold">“VCA TCG”</strong>. Nếu thấy, bấm “Không phải thư rác” để lần sau mail vào thẳng hộp thư.
        </p>
      </div>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[#7a8196] dark:text-[#98a3bd]">
        Nhập sai email?{' '}
        <button
          type="button"
          onClick={() => {
            clearPendingVerification();
            setEmail('');
            setEmailDraft('');
            setDigits(Array(LEN).fill(''));
            setError(null);
            setNotice(null);
          }}
          className="text-vca-700 dark:text-gold-300 font-semibold hover:underline"
        >
          Dùng email khác
        </button>
      </p>
    </AuthShell>
  );
}

function HelpFooter() {
  return (
    <>
      Nhập sai email lúc đăng ký?{' '}
      <Link to="/register" className="text-vca-700 dark:text-gold-300 font-semibold hover:underline">
        Đăng ký lại
      </Link>{' '}
      ·{' '}
      <Link to="/login" className="text-vca-700 dark:text-gold-300 font-semibold hover:underline">
        Đăng nhập
      </Link>
    </>
  );
}
