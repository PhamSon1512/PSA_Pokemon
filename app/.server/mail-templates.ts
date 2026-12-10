/**
 * Mail bodies. Table layout + inline styles only: that is what Gmail, Outlook and phone clients render alike.
 *
 * Every customer mail follows one frame so people learn to trust it at a glance:
 *   logo header → topic label → serif title → greeting + one short paragraph → one action
 *   → plain-link fallback → facts (expiry, time) → security note → signature → why you got this.
 * No background images or gradients that some clients drop, no hidden tricks, a full plain-text twin,
 * calm subjects without brackets or capitals: all of which keeps the mail out of spam filters.
 */

const NAVY = '#0b1f4a';
const INK = '#1d2433';
const MUTED = '#5d6680';
const FAINT = '#8b91a1';
const LINE = '#e7e9ef';
const PAGE = '#f3f4f8';
const GOLD = '#b98f44';
const GOLD_SOFT = '#fbf7ec';
const RUBY = '#b8192a';
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

export type MailContent = { subject: string; html: string; text: string };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;
const host = (origin: string) => origin.replace(/^https?:\/\//, '');

/** "10/12/2026, 14:05" in Vietnam time, for "when did this happen" lines. */
export function vnTime(d: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

type LayoutOpts = {
  origin: string;
  /** Inbox preview line, shown after the subject. */
  preheader: string;
  /** Small caps label above the title: what kind of mail this is. */
  topic: string;
  title: string;
  body: string;
  /** Why the reader got this mail; the default suits account mail. */
  reason?: string;
  /** Admin alerts skip the customer signature. */
  signature?: boolean;
};

function layout(o: LayoutOpts) {
  const reason = o.reason ?? 'Bạn nhận được email này vì đây là thông báo về tài khoản VCA TCG gắn với địa chỉ email này.';
  return `<!DOCTYPE html>
<html lang="vi" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<title>${escapeHtml(o.title)}</title>
<style>
  @media (max-width:600px){
    .card{border-radius:0!important}
    .pad{padding-left:22px!important;padding-right:22px!important}
    .h1{font-size:23px!important}
    .btn a{display:block!important;text-align:center!important}
  }
  a{color:${NAVY}}
</style>
</head>
<body style="margin:0;padding:0;background:${PAGE};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${PAGE};">${escapeHtml(o.preheader)}${'&#8203;&nbsp;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE};">
  <tr><td align="center" style="padding:28px 0 36px;">
    <table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ${LINE};border-radius:16px;">
      <tr><td class="pad" style="padding:26px 40px 22px;border-bottom:1px solid ${LINE};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:middle;">
            <a href="${o.origin}" style="text-decoration:none;"><img src="${o.origin}/logo-vca-mark.png" width="132" height="43" alt="VCA TCG" style="display:block;border:0;outline:none;height:43px;width:132px;"></a>
          </td>
          <td align="right" style="vertical-align:middle;font-family:${SANS};font-size:11px;letter-spacing:1.6px;color:${GOLD};text-transform:uppercase;font-weight:600;">Mystery Card Club</td>
        </tr></table>
      </td></tr>
      <tr><td class="pad" style="padding:34px 40px 6px;font-family:${SANS};color:${INK};">
        <div style="font-size:11.5px;letter-spacing:1.8px;text-transform:uppercase;color:${GOLD};font-weight:700;margin:0 0 10px;">${escapeHtml(o.topic)}</div>
        <h1 class="h1" style="margin:0 0 20px;font-family:${SERIF};font-size:26px;line-height:1.3;font-weight:600;color:${NAVY};">${escapeHtml(o.title)}</h1>
        ${o.body}
        ${
          o.signature === false
            ? ''
            : `<p style="margin:26px 0 0;font-size:15px;line-height:1.6;color:${INK};">Trân trọng,<br><strong style="color:${NAVY};">Đội ngũ VCA TCG</strong></p>`
        }
      </td></tr>
      <tr><td class="pad" style="padding:30px 40px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${LINE};padding-top:20px;font-family:${SANS};font-size:12.5px;line-height:1.65;color:${FAINT};">
          ${escapeHtml(reason)}<br>
          Cần hỗ trợ? Trả lời trực tiếp email này, VCA sẽ phản hồi sớm nhất.<br><br>
          <strong style="color:${MUTED};">VCA TCG</strong> · Thẻ Pokémon TCG chính hãng · <a href="${o.origin}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(host(o.origin))}</a>
        </td></tr></table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const p = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:${INK};">${html}</p>`;
const small = (html: string) => `<p style="margin:0 0 12px;font-size:13.5px;line-height:1.65;color:${MUTED};">${html}</p>`;

/** Bulletproof button: a padded table cell, so it stays a button where CSS on <a> is ignored (Outlook). */
function button(href: string, label: string, color = NAVY) {
  return `<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 22px;"><tr>
<td align="center" bgcolor="${color}" style="border-radius:10px;background:${color};">
<a href="${href}" target="_blank" style="display:inline-block;padding:15px 30px;font-family:${SANS};font-size:15.5px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/** The raw link under the button, for clients that block buttons or readers who prefer to check it. */
function linkFallback(href: string) {
  return small(
    `Nút không bấm được? Sao chép đường dẫn sau và dán vào trình duyệt:<br><a href="${href}" style="color:${NAVY};word-break:break-all;">${escapeHtml(href)}</a>`,
  );
}

/** Soft box for the facts that matter (expiry, time, device): reads as information, not a warning. */
function factBox(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;background:${GOLD_SOFT};border:1px solid #efe3c4;border-radius:12px;">
${rows
  .map(
    ([k, v], i) => `<tr>
<td style="padding:12px 18px;font-family:${SANS};font-size:13px;color:${MUTED};white-space:nowrap;vertical-align:top;${i ? 'border-top:1px solid #efe3c4;' : ''}">${escapeHtml(k)}</td>
<td align="right" style="padding:12px 18px;font-family:${SANS};font-size:14px;font-weight:600;color:${INK};${i ? 'border-top:1px solid #efe3c4;' : ''}">${escapeHtml(v)}</td>
</tr>`,
  )
  .join('')}
</table>`;
}

/** Left-ruled note for "if this wasn't you". Ruby rule = attention, not alarm. */
function securityNote(html: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 6px;"><tr>
<td style="width:3px;background:${RUBY};border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>
<td style="padding:4px 0 4px 14px;font-family:${SANS};font-size:13.5px;line-height:1.65;color:${MUTED};">${html}</td>
</tr></table>`;
}

/** Admin alert table: label left, value right. */
function detailRows(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 6px;border:1px solid ${LINE};border-radius:12px;border-collapse:separate;">
${rows
  .map(
    ([k, v], i) => `<tr>
<td style="padding:11px 16px;font-family:${SANS};font-size:13px;color:${MUTED};white-space:nowrap;vertical-align:top;${i ? `border-top:1px solid ${LINE};` : ''}">${escapeHtml(k)}</td>
<td align="right" style="padding:11px 16px;font-family:${SANS};font-size:14px;font-weight:600;color:${INK};${i ? `border-top:1px solid ${LINE};` : ''}">${escapeHtml(v)}</td>
</tr>`,
  )
  .join('')}
</table>`;
}

const textFooter = (origin: string) =>
  `\n\nTrân trọng,\nĐội ngũ VCA TCG\n\n—\nCần hỗ trợ? Trả lời trực tiếp email này.\nVCA TCG · ${origin}`;

// ─── Customer mails ──────────────────────────────────────────────────────────

/** Sign-up code. The code is the first thing the eye lands on, then how long it lasts. */
export function verificationCodeMail(opts: { origin: string; name: string; code: string; minutes: number }): MailContent {
  const { origin, name, code, minutes } = opts;
  const digits = code
    .split('')
    .map(
      (d) =>
        `<td style="width:46px;height:58px;background:#ffffff;border:1px solid #dcc58f;border-radius:10px;text-align:center;vertical-align:middle;font-family:'SFMono-Regular',Consolas,'Courier New',monospace;font-size:28px;font-weight:700;color:${NAVY};">${d}</td>`,
    )
    .join('<td style="width:8px;font-size:0;">&nbsp;</td>');
  const body = `
${p(`Xin chào ${escapeHtml(name)},`)}
${p('Cảm ơn bạn đã đăng ký VCA TCG. Nhập mã dưới đây ở trang xác thực để kích hoạt tài khoản:')}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;background:${GOLD_SOFT};border:1px solid #efe3c4;border-radius:14px;"><tr><td align="center" style="padding:24px 12px 20px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${digits}</tr></table>
  <div style="margin-top:14px;font-family:${SANS};font-size:13px;color:${MUTED};">Mã có hiệu lực trong <strong style="color:${INK};">${minutes} phút</strong> và chỉ dùng được một lần</div>
</td></tr></table>
${securityNote('<strong style="color:#3b4256;">Không phải bạn đăng ký?</strong> Bạn có thể bỏ qua email này, tài khoản sẽ không được kích hoạt. VCA không bao giờ hỏi mã này qua điện thoại, Zalo hay tin nhắn.')}`;
  return {
    subject: `Mã xác thực VCA TCG của bạn: ${code}`,
    html: layout({
      origin,
      preheader: `Mã ${code}, hiệu lực ${minutes} phút. Nhập mã để kích hoạt tài khoản.`,
      topic: 'Xác thực tài khoản',
      title: 'Kích hoạt tài khoản của bạn',
      body,
    }),
    text: `Xin chào ${name},\n\nCảm ơn bạn đã đăng ký VCA TCG. Mã xác thực của bạn là:\n\n    ${code}\n\nMã có hiệu lực trong ${minutes} phút và chỉ dùng được một lần.\n\nKhông phải bạn đăng ký? Bỏ qua email này, tài khoản sẽ không được kích hoạt. VCA không bao giờ hỏi mã này qua điện thoại hay tin nhắn.${textFooter(origin)}`,
  };
}

/** Forgot-password link. One clear button, the raw link, how long it lasts, what to do if it wasn't you. */
export function passwordResetMail(opts: {
  origin: string;
  name: string;
  link: string;
  minutes: number;
  requestedAt: Date;
}): MailContent {
  const { origin, name, link, minutes, requestedAt } = opts;
  const body = `
${p(`Xin chào ${escapeHtml(name)},`)}
${p('VCA vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Bấm nút dưới đây để tạo mật khẩu mới:')}
${button(link, 'Đặt lại mật khẩu')}
${factBox([
  ['Hiệu lực', `${minutes} phút, dùng một lần`],
  ['Yêu cầu lúc', `${vnTime(requestedAt)} (giờ Việt Nam)`],
])}
${linkFallback(link)}
${securityNote('<strong style="color:#3b4256;">Không phải bạn yêu cầu?</strong> Hãy bỏ qua email này, mật khẩu hiện tại vẫn giữ nguyên và không ai đổi được nếu không có liên kết trên. VCA không bao giờ hỏi mật khẩu của bạn.')}`;
  return {
    subject: 'Đặt lại mật khẩu tài khoản VCA TCG',
    html: layout({
      origin,
      preheader: `Liên kết đặt lại mật khẩu có hiệu lực ${minutes} phút. Bỏ qua nếu bạn không yêu cầu.`,
      topic: 'Bảo mật tài khoản',
      title: 'Đặt lại mật khẩu',
      body,
    }),
    text: `Xin chào ${name},\n\nVCA vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn (lúc ${vnTime(requestedAt)}, giờ Việt Nam).\n\nMở liên kết sau để tạo mật khẩu mới (hiệu lực ${minutes} phút, dùng một lần):\n${link}\n\nKhông phải bạn yêu cầu? Bỏ qua email này, mật khẩu hiện tại vẫn giữ nguyên.${textFooter(origin)}`,
  };
}

/** Sent after any password change (reset link or account page), so a takeover never goes unnoticed. */
export function passwordChangedMail(opts: {
  origin: string;
  name: string;
  changedAt: Date;
  via: 'reset' | 'account';
  signedOutEverywhere: boolean;
}): MailContent {
  const { origin, name, changedAt, via, signedOutEverywhere } = opts;
  const forgot = `${origin}/quen-mat-khau`;
  const how = via === 'reset' ? 'Đặt lại qua liên kết email' : 'Đổi trong trang tài khoản';
  const body = `
${p(`Xin chào ${escapeHtml(name)},`)}
${p('Mật khẩu tài khoản VCA TCG của bạn vừa được thay đổi thành công.')}
${factBox([
  ['Thời gian', `${vnTime(changedAt)} (giờ Việt Nam)`],
  ['Cách thực hiện', how],
  ...(signedOutEverywhere ? ([['Phiên đăng nhập', 'Đã đăng xuất trên mọi thiết bị']] as [string, string][]) : []),
])}
${p('Nếu đây là bạn, bạn không cần làm gì thêm.')}
${securityNote(
  `<strong style="color:#3b4256;">Không phải bạn thay đổi?</strong> Hãy <a href="${forgot}" style="color:${RUBY};font-weight:700;">đặt lại mật khẩu ngay</a> và trả lời email này để VCA hỗ trợ khoá tài khoản tạm thời.`,
)}`;
  return {
    subject: 'Mật khẩu VCA TCG của bạn vừa được thay đổi',
    html: layout({
      origin,
      preheader: `Thay đổi lúc ${vnTime(changedAt)}. Nếu không phải bạn, hãy đặt lại mật khẩu ngay.`,
      topic: 'Bảo mật tài khoản',
      title: 'Mật khẩu đã được thay đổi',
      body,
    }),
    text: `Xin chào ${name},\n\nMật khẩu tài khoản VCA TCG của bạn vừa được thay đổi lúc ${vnTime(changedAt)} (giờ Việt Nam). Cách thực hiện: ${how}.${signedOutEverywhere ? '\nMọi thiết bị đã được đăng xuất.' : ''}\n\nNếu đây là bạn, bạn không cần làm gì thêm.\n\nKhông phải bạn? Đặt lại mật khẩu ngay tại ${forgot} và trả lời email này để VCA hỗ trợ.${textFooter(origin)}`,
  };
}

// ─── Admin alerts ────────────────────────────────────────────────────────────

const ADMIN_REASON = 'Email tự động gửi tới quản trị viên VCA TCG.';

export function topupAdminMail(opts: {
  origin: string;
  code: string;
  amount: number;
  transferContent: string;
  customer: { name: string; email: string; phone: string };
  note?: string | null;
  hasProof: boolean;
}): MailContent {
  const { origin, code, amount, transferContent, customer, note, hasProof } = opts;
  const href = `${origin}/admin/wallet-topups`;
  const rows: [string, string][] = [
    ['Mã lệnh', code],
    ['Số tiền', vnd(amount)],
    ['Nội dung CK', transferContent],
    ['Khách hàng', customer.name],
    ['Email', customer.email],
    ['Điện thoại', customer.phone],
    ['Ảnh chứng từ', hasProof ? 'Có đính kèm' : 'Không có'],
  ];
  if (note) rows.push(['Ghi chú', note]);
  const body = `
${p(`Khách vừa báo <strong>đã chuyển khoản ${vnd(amount)}</strong> để nạp ví. Đối chiếu sao kê rồi duyệt lệnh để cộng tiền.`)}
${detailRows(rows)}
${button(href, 'Mở danh sách lệnh nạp', RUBY)}`;
  return {
    subject: `Nạp ví chờ duyệt: ${customer.name}, ${vnd(amount)} (${code})`,
    html: layout({
      origin,
      preheader: `${customer.name} báo đã chuyển ${vnd(amount)}`,
      topic: 'Quản trị · Nạp ví',
      title: 'Lệnh nạp ví chờ duyệt',
      body,
      reason: ADMIN_REASON,
      signature: false,
    }),
    text: `Lệnh nạp ví chờ duyệt\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nDuyệt tại: ${href}`,
  };
}

export function deliveryAdminMail(opts: {
  origin: string;
  requestNo: string;
  cardCount: number;
  shippingFee: number;
  customer: { name: string; email: string; phone: string };
  recipient: { name: string; phone: string; address: string };
  note?: string | null;
}): MailContent {
  const { origin, requestNo, cardCount, shippingFee, customer, recipient, note } = opts;
  const href = `${origin}/admin/deliveries`;
  const rows: [string, string][] = [
    ['Mã yêu cầu', requestNo],
    ['Số thẻ', `${cardCount} thẻ`],
    ['Phí giao', shippingFee > 0 ? `${vnd(shippingFee)} (đã trừ ví)` : 'Miễn phí'],
    ['Tài khoản', `${customer.name} · ${customer.email}`],
    ['Người nhận', `${recipient.name} · ${recipient.phone}`],
    ['Địa chỉ', recipient.address],
  ];
  if (note) rows.push(['Ghi chú', note]);
  const body = `
${p(`Khách vừa đặt <strong>giao ${cardCount} thẻ</strong> từ bộ sưu tập. Đóng gói và cập nhật trạng thái đơn khi gửi đi.`)}
${detailRows(rows)}
${button(href, 'Mở danh sách đơn giao thẻ', RUBY)}`;
  return {
    subject: `Yêu cầu giao thẻ ${requestNo}: ${cardCount} thẻ cho ${recipient.name}`,
    html: layout({
      origin,
      preheader: `${customer.name} đặt giao ${cardCount} thẻ`,
      topic: 'Quản trị · Giao thẻ',
      title: 'Yêu cầu giao thẻ mới',
      body,
      reason: ADMIN_REASON,
      signature: false,
    }),
    text: `Yêu cầu giao thẻ mới\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nXử lý tại: ${href}`,
  };
}
