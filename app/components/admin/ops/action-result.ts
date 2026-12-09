/**
 * Shape returned by the ops admin page actions (deliveries, wallet top-ups, certificates).
 * Pure module: safe to import from both server actions and client components.
 */
export type OpsActionResult = {
  ok: boolean;
  message: string;
  /** Inline errors keyed by form field name. */
  fieldErrors?: Record<string, string>;
  /** Optional payload (e.g. id of the created row). */
  id?: string;
  /** For bulk actions: how many rows succeeded / failed. */
  done?: number;
  failed?: { id: string; reason: string }[];
};

export function opsOk(message: string, extra: Partial<OpsActionResult> = {}): OpsActionResult {
  return { ok: true, message, ...extra };
}

export function opsFail(message: string, fieldErrors?: Record<string, string>): OpsActionResult {
  return { ok: false, message, fieldErrors };
}

/** Turn any thrown error into a plain-language message (AppError messages are already Vietnamese). */
export function errorMessage(err: unknown, fallback = 'Không thực hiện được, vui lòng thử lại'): string {
  if (err instanceof Response) return fallback;
  const msg = (err as any)?.message;
  if (typeof msg === 'string' && msg && !/^(D1_|SQLITE|Error:|TypeError)/.test(msg) && !msg.includes('constraint')) return msg;
  return fallback;
}
