/** Hand-off from sign-up / sign-in to the verify screen. Session-only: never in the URL. */
const KEY = 'vca_verify_email';

export type PendingVerification = { email: string; resendAt: number };

export function rememberPendingVerification(email: string, retryAfterSeconds = 60) {
  try {
    const value: PendingVerification = { email, resendAt: Date.now() + Math.max(0, retryAfterSeconds) * 1000 };
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* private mode: the screen asks for the email instead */
  }
}

export function readPendingVerification(): PendingVerification | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as PendingVerification;
    return typeof v?.email === 'string' && v.email ? v : null;
  } catch {
    return null;
  }
}

export function clearPendingVerification() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Server error text, whatever shape the API used. */
export function apiErrorText(err: any, fallback: string): string {
  const data = err?.response?.data;
  return data?.error?.message || (typeof data?.error === 'string' ? data.error : null) || data?.message || fallback;
}
