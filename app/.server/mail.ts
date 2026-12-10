import type { MailContent } from './mail-templates';

/** Mail settings read from the Worker env: secrets GMAIL_SENDER + GMAIL_APP_PASSWORD, var ADMIN_NOTIFY_EMAIL. */
export type MailEnv = {
  GMAIL_SENDER?: string;
  GMAIL_APP_PASSWORD?: string;
  ADMIN_NOTIFY_EMAIL?: string;
  SITE_URL?: string;
  MAIL_DEV_LOG?: string;
  /** Optional address that receives replies (e.g. a support inbox); defaults to the sender. */
  MAIL_REPLY_TO?: string;
};

export const DEFAULT_ADMIN_EMAIL = 'vcatcg@gmail.com';

/** True when mail can actually leave: Gmail credentials set, or the local console stand-in is on. */
export function mailEnabled(env: MailEnv | undefined): boolean {
  if (!env) return false;
  return env.MAIL_DEV_LOG === '1' || Boolean(env.GMAIL_SENDER?.trim() && env.GMAIL_APP_PASSWORD?.trim());
}

export function adminEmail(env: MailEnv | undefined): string {
  return env?.ADMIN_NOTIFY_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL;
}

/** Origin for links and the logo in mail: SITE_URL when set, else the request's own origin. */
export function mailOrigin(env: MailEnv | undefined, requestUrl: string): string {
  const fromEnv = env?.SITE_URL?.trim().replace(/\/+$/, '');
  return fromEnv || new URL(requestUrl).origin;
}

/**
 * Send one mail through Gmail SMTP (smtp.gmail.com:465, implicit TLS) from the Worker.
 * Never throws: returns false and logs, so a mail problem never breaks sign-up, top-up or delivery.
 */
export async function sendMail(env: MailEnv | undefined, to: string, mail: MailContent): Promise<boolean> {
  if (!env || !mailEnabled(env)) {
    console.warn('[mail] skipped, GMAIL_SENDER / GMAIL_APP_PASSWORD not set:', mail.subject);
    return false;
  }
  if (env.MAIL_DEV_LOG === '1' && !(env.GMAIL_SENDER && env.GMAIL_APP_PASSWORD)) {
    console.log(`[mail:dev] to=${to}\nsubject=${mail.subject}\n${mail.text}`);
    return true;
  }
  const sender = env.GMAIL_SENDER!.trim();
  try {
    // Loaded lazily: it pulls in `cloudflare:sockets`, which only exists inside workerd.
    const { WorkerMailer } = await import('worker-mailer');
    await WorkerMailer.send(
      {
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        authType: 'plain',
        // Google shows app passwords as "abcd efgh ijkl mnop"; the spaces are not part of it.
        credentials: { username: sender, password: env.GMAIL_APP_PASSWORD!.replace(/\s+/g, '') },
        socketTimeoutMs: 15_000,
        responseTimeoutMs: 15_000,
      },
      {
        from: { name: 'VCA TCG', email: sender },
        to,
        // Replies reach a person: the footer of every mail invites them.
        reply: { name: 'VCA TCG', email: env.MAIL_REPLY_TO?.trim() || sender },
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        // Marks the mail as automatic and transactional (RFC 3834): out-of-office bots do not answer it.
        headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'OOF, AutoReply' },
      },
    );
    return true;
  } catch (err) {
    console.error('[mail] send failed:', mail.subject, err);
    return false;
  }
}
