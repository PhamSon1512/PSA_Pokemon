/**
 * Mail bodies. Table layout + inline styles only: that is what Gmail, Outlook and phone clients render alike.
 * Colours follow the site: navy vca-950, gold foil, ruby accent.
 */

const NAVY = '#081530';
const NAVY_SOFT = '#17397d';
const GOLD = '#c9a24e';
const RUBY = '#b8192a';
const INK = '#1d2433';
const MUTED = '#5d6680';
const PAGE = '#eef1f7';

export type MailContent = { subject: string; html: string; text: string };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;

function layout(opts: { origin: string; preheader: string; title: string; body: string; footerNote?: string }) {
  const { origin, preheader, title, body, footerNote } = opts;
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAGE};">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 12px 32px rgba(8,21,48,0.10);">
      <tr><td style="background:${NAVY};background-image:linear-gradient(135deg,${NAVY} 0%,${NAVY_SOFT} 100%);padding:26px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="vertical-align:middle;">
            <a href="${origin}" style="display:inline-block;background:#ffffff;border-radius:10px;padding:7px 12px;text-decoration:none;">
              <img src="${origin}/logo-vca-mark.png" width="92" height="27" alt="VCA TCG" style="display:block;border:0;height:27px;width:92px;">
            </a>
          </td>
          <td align="right" style="vertical-align:middle;font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:2px;color:#e2c483;text-transform:uppercase;">Mystery Card Club</td>
        </tr></table>
      </td></tr>
      <tr><td style="height:3px;line-height:3px;font-size:0;background:${GOLD};background-image:linear-gradient(90deg,#e2c483,#fff3cf,#b98f44);">&nbsp;</td></tr>
      <tr><td style="padding:34px 32px 8px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};">
        <h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;font-weight:600;color:${NAVY};">${escapeHtml(title)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:22px 32px 30px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#8b8f9c;border-top:1px solid #eceef3;">
        ${footerNote ? `${footerNote}<br>` : ''}
        © VCA TCG · <a href="${origin}" style="color:${NAVY_SOFT};text-decoration:none;">${escapeHtml(origin.replace(/^https?:\/\//, ''))}</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const p = (html: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${INK};">${html}</p>`;

function button(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 18px;"><tr>
<td style="border-radius:12px;background:${RUBY};">
<a href="${href}" style="display:inline-block;padding:13px 24px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

function detailRows(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 4px;border:1px solid #e6e9f0;border-radius:12px;border-collapse:separate;">
${rows
  .map(
    ([k, v], i) => `<tr>
<td style="padding:11px 14px;font-size:13px;color:${MUTED};white-space:nowrap;vertical-align:top;${i ? 'border-top:1px solid #eef0f4;' : ''}">${escapeHtml(k)}</td>
<td style="padding:11px 14px;font-size:14px;font-weight:600;color:${INK};text-align:right;${i ? 'border-top:1px solid #eef0f4;' : ''}">${escapeHtml(v)}</td>
</tr>`,
  )
  .join('')}
</table>`;
}

/** Sign-up code mail. The code is the first thing the eye lands on, then how long it lasts. */
export function verificationCodeMail(opts: { origin: string; name: string; code: string; minutes: number }): MailContent {
  const { origin, name, code, minutes } = opts;
  const digits = code
    .split('')
    .map(
      (d) =>
        `<td style="width:44px;height:54px;background:#fbf8f1;border:1px solid #e2c483;border-radius:10px;text-align:center;vertical-align:middle;font-family:'SFMono-Regular',Consolas,'Courier New',monospace;font-size:28px;font-weight:700;color:${NAVY};">${d}</td>`,
    )
    .join('<td style="width:8px;">&nbsp;</td>');
  const body = `
${p(`Chào ${escapeHtml(name)}, đây là mã xác thực email cho tài khoản VCA TCG của bạn:`)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 16px;"><tr>${digits}</tr></table>
${p(`Mã có hiệu lực trong <strong>${minutes} phút</strong>. Nhập mã ở trang xác thực để kích hoạt tài khoản và đăng nhập.`)}
${p(`<span style="color:${MUTED};font-size:13.5px;">Không phải bạn đăng ký? Bỏ qua email này, tài khoản sẽ không được kích hoạt. VCA không bao giờ hỏi mã này qua điện thoại hay tin nhắn.</span>`)}`;
  return {
    subject: `${code} là mã xác thực VCA TCG của bạn`,
    html: layout({
      origin,
      preheader: `Mã xác thực: ${code} · hiệu lực ${minutes} phút`,
      title: 'Xác thực email',
      body,
    }),
    text: `Chào ${name},\n\nMã xác thực email VCA TCG của bạn: ${code}\nMã có hiệu lực trong ${minutes} phút.\n\nKhông phải bạn đăng ký? Bỏ qua email này.\n\nVCA TCG · ${origin}`,
  };
}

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
${button(href, 'Mở danh sách lệnh nạp')}`;
  return {
    subject: `[Nạp ví] ${customer.name} · ${vnd(amount)} · ${code}`,
    html: layout({
      origin,
      preheader: `${customer.name} báo đã chuyển ${vnd(amount)}`,
      title: 'Lệnh nạp ví chờ duyệt',
      body,
      footerNote: 'Email tự động gửi cho quản trị viên VCA TCG.',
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
${button(href, 'Mở danh sách đơn giao thẻ')}`;
  return {
    subject: `[Giao thẻ] ${requestNo} · ${cardCount} thẻ · ${recipient.name}`,
    html: layout({
      origin,
      preheader: `${customer.name} đặt giao ${cardCount} thẻ`,
      title: 'Yêu cầu giao thẻ mới',
      body,
      footerNote: 'Email tự động gửi cho quản trị viên VCA TCG.',
    }),
    text: `Yêu cầu giao thẻ mới\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nXử lý tại: ${href}`,
  };
}
