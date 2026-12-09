import { describe, expect, it } from 'vitest';
import { adminEmail, DEFAULT_ADMIN_EMAIL, mailEnabled, mailOrigin } from '../mail';
import { deliveryAdminMail, escapeHtml, topupAdminMail, verificationCodeMail } from '../mail-templates';
import { generateCode, hashCode, normalizeCode } from '../services/email-verification.service';

describe('sign-up code', () => {
  it('is always 6 digits, leading zeros kept', () => {
    for (let i = 0; i < 2000; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it('hash depends on the user, not only on the code', async () => {
    const a = await hashCode('user_a', '123456');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(await hashCode('user_a', '123456'));
    expect(a).not.toBe(await hashCode('user_b', '123456'));
    expect(a).not.toBe(await hashCode('user_a', '123457'));
  });

  it('accepts codes pasted with spaces or dashes', () => {
    expect(normalizeCode(' 123 456 ')).toBe('123456');
    expect(normalizeCode('123-456')).toBe('123456');
  });
});

describe('mail settings', () => {
  it('stays off until both Gmail values are set', () => {
    expect(mailEnabled(undefined)).toBe(false);
    expect(mailEnabled({ GMAIL_SENDER: 'vcatcg@gmail.com' })).toBe(false);
    expect(mailEnabled({ GMAIL_SENDER: 'vcatcg@gmail.com', GMAIL_APP_PASSWORD: '   ' })).toBe(false);
    expect(mailEnabled({ GMAIL_SENDER: 'vcatcg@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })).toBe(true);
    expect(mailEnabled({ MAIL_DEV_LOG: '1' })).toBe(true);
  });

  it('sends admin alerts to vcatcg@gmail.com unless overridden', () => {
    expect(DEFAULT_ADMIN_EMAIL).toBe('vcatcg@gmail.com');
    expect(adminEmail({})).toBe('vcatcg@gmail.com');
    expect(adminEmail({ ADMIN_NOTIFY_EMAIL: 'ops@vca.test' })).toBe('ops@vca.test');
  });

  it('prefers SITE_URL for links, else the request origin', () => {
    expect(mailOrigin({ SITE_URL: 'https://vca.example/' }, 'http://localhost:5173/api/x')).toBe('https://vca.example');
    expect(mailOrigin({}, 'https://shop.example/api/auth/register')).toBe('https://shop.example');
  });
});

describe('mail templates', () => {
  const origin = 'https://vca.example';

  it('code mail puts the code in subject, body and plain text, with the logo', () => {
    const m = verificationCodeMail({ origin, name: 'Linh', code: '042917', minutes: 10 });
    expect(m.subject).toContain('042917');
    expect(m.html).toContain(`${origin}/logo-vca-mark.png`);
    expect(m.html).toContain('10 phút');
    for (const d of '042917') expect(m.html).toContain(`>${d}</td>`);
    expect(m.text).toContain('042917');
  });

  it('escapes customer-typed text', () => {
    expect(escapeHtml('<b>"x"&\'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;');
    const m = verificationCodeMail({ origin, name: '<script>alert(1)</script>', code: '111111', minutes: 10 });
    expect(m.html).not.toContain('<script>');
  });

  it('top-up alert carries amount, code and a link to the admin list', () => {
    const m = topupAdminMail({
      origin,
      code: 'NAP123',
      amount: 500000,
      transferContent: 'VCA NAP123',
      customer: { name: 'Linh', email: 'l@vca.test', phone: '0900000000' },
      note: '<i>gấp</i>',
      hasProof: true,
    });
    expect(m.subject).toContain('NAP123');
    expect(m.html).toContain(`${origin}/admin/wallet-topups`);
    expect(m.html).toContain('500.000');
    expect(m.html).toContain('&lt;i&gt;gấp&lt;/i&gt;');
  });

  it('delivery alert carries request number, card count and address', () => {
    const m = deliveryAdminMail({
      origin,
      requestNo: 'GT-0001',
      cardCount: 3,
      shippingFee: 0,
      customer: { name: 'Linh', email: 'l@vca.test', phone: '0900000000' },
      recipient: { name: 'Linh', phone: '0900000000', address: '1 Lê Lợi, Q1' },
    });
    expect(m.subject).toContain('GT-0001');
    expect(m.html).toContain('Miễn phí');
    expect(m.html).toContain('1 Lê Lợi, Q1');
    expect(m.html).toContain(`${origin}/admin/deliveries`);
  });
});
