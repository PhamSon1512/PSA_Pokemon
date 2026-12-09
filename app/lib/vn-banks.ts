/**
 * Banks supported by VietQR (NAPAS 247). `code` is the short code img.vietqr.io accepts,
 * `bin` the NAPAS bank identifier, `logo` the official logo on the VietQR CDN.
 * Static snapshot of https://api.vietqr.io/v2/banks (Dec 2026) — no runtime dependency on that API.
 * Order: most used banks first, then A–Z.
 */
export type VnBank = { code: string; bin: string; name: string; fullName: string; logo: string };

export const VN_BANKS: VnBank[] = [
  {
    code: 'VCB',
    bin: '970436',
    name: 'Vietcombank',
    fullName: 'Ngân hàng TMCP Ngoại Thương Việt Nam',
    logo: 'https://cdn.vietqr.io/img/VCB.png',
  },
  { code: 'MB', bin: '970422', name: 'MBBank', fullName: 'Ngân hàng TMCP Quân đội', logo: 'https://cdn.vietqr.io/img/MB.png' },
  {
    code: 'TCB',
    bin: '970407',
    name: 'Techcombank',
    fullName: 'Ngân hàng TMCP Kỹ thương Việt Nam',
    logo: 'https://cdn.vietqr.io/img/TCB.png',
  },
  {
    code: 'ICB',
    bin: '970415',
    name: 'VietinBank',
    fullName: 'Ngân hàng TMCP Công thương Việt Nam',
    logo: 'https://cdn.vietqr.io/img/ICB.png',
  },
  {
    code: 'BIDV',
    bin: '970418',
    name: 'BIDV',
    fullName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam',
    logo: 'https://cdn.vietqr.io/img/BIDV.png',
  },
  {
    code: 'VBA',
    bin: '970405',
    name: 'Agribank',
    fullName: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam',
    logo: 'https://cdn.vietqr.io/img/VBA.png',
  },
  { code: 'ACB', bin: '970416', name: 'ACB', fullName: 'Ngân hàng TMCP Á Châu', logo: 'https://cdn.vietqr.io/img/ACB.png' },
  {
    code: 'VPB',
    bin: '970432',
    name: 'VPBank',
    fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng',
    logo: 'https://cdn.vietqr.io/img/VPB.png',
  },
  { code: 'TPB', bin: '970423', name: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong', logo: 'https://cdn.vietqr.io/img/TPB.png' },
  {
    code: 'STB',
    bin: '970403',
    name: 'Sacombank',
    fullName: 'Ngân hàng TMCP Sài Gòn Tài Lộc',
    logo: 'https://cdn.vietqr.io/img/SACOMBANK.png',
  },
  {
    code: 'VIB',
    bin: '970441',
    name: 'VIB',
    fullName: 'Ngân hàng TMCP Quốc tế Việt Nam',
    logo: 'https://cdn.vietqr.io/img/VIB.png',
  },
  {
    code: 'HDB',
    bin: '970437',
    name: 'HDBank',
    fullName: 'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/HDB.png',
  },
  {
    code: 'SHB',
    bin: '970443',
    name: 'SHB',
    fullName: 'Ngân hàng TMCP Sài Gòn - Hà Nội',
    logo: 'https://cdn.vietqr.io/img/SHB.png',
  },
  { code: 'MSB', bin: '970426', name: 'MSB', fullName: 'Ngân hàng TMCP Hàng Hải', logo: 'https://cdn.vietqr.io/img/MSB.png' },
  { code: 'OCB', bin: '970448', name: 'OCB', fullName: 'Ngân hàng TMCP Phương Đông', logo: 'https://cdn.vietqr.io/img/OCB.png' },
  {
    code: 'SEAB',
    bin: '970440',
    name: 'SeABank',
    fullName: 'Ngân hàng TMCP Đông Nam Á',
    logo: 'https://cdn.vietqr.io/img/SEAB.png',
  },
  {
    code: 'LPB',
    bin: '970449',
    name: 'LPBank',
    fullName: 'Ngân hàng TMCP Lộc Phát Việt Nam',
    logo: 'https://cdn.vietqr.io/img/LPBANK.png',
  },
  {
    code: 'EIB',
    bin: '970431',
    name: 'Eximbank',
    fullName: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam',
    logo: 'https://cdn.vietqr.io/img/EIB.png',
  },
  { code: 'NAB', bin: '970428', name: 'NamABank', fullName: 'Ngân hàng TMCP Nam Á', logo: 'https://cdn.vietqr.io/img/NAB.png' },
  { code: 'ABB', bin: '970425', name: 'ABBANK', fullName: 'Ngân hàng TMCP An Bình', logo: 'https://cdn.vietqr.io/img/ABB.png' },
  { code: 'BAB', bin: '970409', name: 'BacABank', fullName: 'Ngân hàng TMCP Bắc Á', logo: 'https://cdn.vietqr.io/img/BAB.png' },
  {
    code: 'VCCB',
    bin: '970454',
    name: 'VietCapitalBank',
    fullName: 'Ngân hàng TMCP Bản Việt',
    logo: 'https://cdn.vietqr.io/img/VCCB.png',
  },
  {
    code: 'KLB',
    bin: '970452',
    name: 'KienLongBank',
    fullName: 'Ngân hàng TMCP Kiên Long',
    logo: 'https://cdn.vietqr.io/img/KLB.png',
  },
  {
    code: 'PGB',
    bin: '970430',
    name: 'PGBank',
    fullName: 'Ngân hàng TMCP Thịnh vượng và Phát triển',
    logo: 'https://cdn.vietqr.io/img/PGB.png',
  },
  { code: 'NCB', bin: '970419', name: 'NCB', fullName: 'Ngân hàng TMCP Quốc Dân', logo: 'https://cdn.vietqr.io/img/NCB.png' },
  { code: 'VAB', bin: '970427', name: 'VietABank', fullName: 'Ngân hàng TMCP Việt Á', logo: 'https://cdn.vietqr.io/img/VAB.png' },
  {
    code: 'CAKE',
    bin: '546034',
    name: 'CAKE',
    fullName: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số CAKE by VPBank',
    logo: 'https://cdn.vietqr.io/img/CAKE.png',
  },
  {
    code: 'TIMO',
    bin: '963388',
    name: 'Timo',
    fullName: 'Ngân hàng số Timo by Ban Viet Bank (Timo by Ban Viet Bank)',
    logo: 'https://cdn.vietqr.io/img/TIMO.png',
  },
  {
    code: 'BAOKIM',
    bin: '971022',
    name: 'BaoKim',
    fullName: 'Công ty Cổ phần Thương mại Điện tử Bảo Kim',
    logo: 'https://cdn.vietqr.io/img/BAOKIM.png',
  },
  {
    code: 'BVB',
    bin: '970438',
    name: 'BaoVietBank',
    fullName: 'Ngân hàng TMCP Bảo Việt',
    logo: 'https://cdn.vietqr.io/img/BVB.png',
  },
  {
    code: 'BIDC',
    bin: '555666',
    name: 'BIDC',
    fullName: 'Ngân hàng Đầu Tư Và Phát Triển Campuchia - Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/BIDC.png',
  },
  {
    code: 'BNP HCM',
    bin: '963666',
    name: 'BNP HCM',
    fullName: 'Ngân hàng BNP Paribas – Chi nhánh Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/BNP.png',
  },
  {
    code: 'BNP HN',
    bin: '963668',
    name: 'BNP HN',
    fullName: 'Ngân hàng BNP Paribas – Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/BNP.png',
  },
  {
    code: 'BOCHK',
    bin: '963688',
    name: 'BOCHK',
    fullName: 'Ngân hàng Bank of China (Hong Kong) Limited – Chi nhánh Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/BOCHK.png',
  },
  {
    code: 'BSP',
    bin: '970465',
    name: 'BSP',
    fullName: 'Ngân hàng SinoPac - Chi nhánh Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/BSP.png',
  },
  {
    code: 'CBB',
    bin: '970444',
    name: 'CBBank',
    fullName: 'Ngân hàng Thương mại trách nhiệm hữu hạn một thành viên Ngoại thương Công nghệ số (Vietcombank Neo Limited)',
    logo: 'https://cdn.vietqr.io/img/VCBNeo.png',
  },
  {
    code: 'CIMB',
    bin: '422589',
    name: 'CIMB',
    fullName: 'Ngân hàng TNHH MTV CIMB Việt Nam',
    logo: 'https://cdn.vietqr.io/img/CIMB.png',
  },
  {
    code: 'CITIBANK',
    bin: '533948',
    name: 'Citibank',
    fullName: 'Ngân hàng Citibank, N.A. - Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/CITIBANK.png',
  },
  {
    code: 'COOPBANK',
    bin: '970446',
    name: 'COOPBANK',
    fullName: 'Ngân hàng Hợp tác xã Việt Nam',
    logo: 'https://cdn.vietqr.io/img/COOPBANK.png',
  },
  {
    code: 'CUBHCM',
    bin: '168999',
    name: 'CUBHCM',
    fullName: 'Ngân hàng Cathay United Bank – Chi nhánh Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/CUB.png',
  },
  {
    code: 'DBS',
    bin: '796500',
    name: 'DBSBank',
    fullName: 'DBS Bank Ltd - Chi nhánh Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/DBS.png',
  },
  {
    code: 'ESUN',
    bin: '963686',
    name: 'ESUN',
    fullName: 'Ngân hàng Thương mại TNHH E.SUN – Chi nhánh Đồng Nai (ESUNBANK)',
    logo: 'https://cdn.vietqr.io/img/ESUN.png',
  },
  {
    code: 'GPB',
    bin: '970408',
    name: 'GPBank',
    fullName: 'Ngân hàng Thương mại TNHH MTV Dầu Khí Toàn Cầu',
    logo: 'https://cdn.vietqr.io/img/GPB.png',
  },
  {
    code: 'HLBVN',
    bin: '970442',
    name: 'HongLeong',
    fullName: 'Ngân hàng TNHH MTV Hong Leong Việt Nam',
    logo: 'https://cdn.vietqr.io/img/HLBVN.png',
  },
  {
    code: 'HSBC',
    bin: '458761',
    name: 'HSBC',
    fullName: 'Ngân hàng TNHH MTV HSBC (Việt Nam)',
    logo: 'https://cdn.vietqr.io/img/HSBC.png',
  },
  {
    code: 'IBK - HCM',
    bin: '970456',
    name: 'IBKHCM',
    fullName: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh TP. Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/IBK.png',
  },
  {
    code: 'IBK - HN',
    bin: '970455',
    name: 'IBKHN',
    fullName: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/IBK.png',
  },
  {
    code: 'ICBC',
    bin: '963669',
    name: 'ICBC',
    fullName: 'Ngân hàng Công thương Trung Quốc – Chi nhánh thành phố Hà Nội',
    logo: 'https://cdn.vietqr.io/img/ICBC.png',
  },
  {
    code: 'IVB',
    bin: '970434',
    name: 'IndovinaBank',
    fullName: 'Ngân hàng TNHH Indovina',
    logo: 'https://cdn.vietqr.io/img/IVB.png',
  },
  {
    code: 'KBank',
    bin: '668888',
    name: 'KBank',
    fullName: 'Ngân hàng Đại chúng TNHH Kasikornbank',
    logo: 'https://cdn.vietqr.io/img/KBank.png',
  },
  {
    code: 'KEBHANAHCM',
    bin: '970466',
    name: 'KEBHanaHCM',
    fullName: 'Ngân hàng KEB Hana – Chi nhánh Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/KEBHANAHCM.png',
  },
  {
    code: 'KEBHANAHN',
    bin: '970467',
    name: 'KEBHANAHN',
    fullName: 'Ngân hàng KEB Hana – Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/KEBHANAHN.png',
  },
  {
    code: 'KBHCM',
    bin: '970463',
    name: 'KookminHCM',
    fullName: 'Ngân hàng Kookmin - Chi nhánh Thành phố Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/KB.png',
  },
  {
    code: 'KBHN',
    bin: '970462',
    name: 'KookminHN',
    fullName: 'Ngân hàng Kookmin - Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/KB.png',
  },
  {
    code: 'MAFC',
    bin: '977777',
    name: 'MAFC',
    fullName: 'Công ty Tài chính TNHH MTV Mirae Asset (Việt Nam) ',
    logo: 'https://cdn.vietqr.io/img/MAFC.png',
  },
  {
    code: 'MBV',
    bin: '970414',
    name: 'MBV',
    fullName: 'Ngân hàng TNHH MTV Việt Nam Hiện Đại',
    logo: 'https://cdn.vietqr.io/img/MBV.png',
  },
  {
    code: 'momo',
    bin: '971025',
    name: 'MoMo',
    fullName: 'CTCP Dịch Vụ Di Động Trực Tuyến',
    logo: 'https://cdn.vietqr.io/img/momo.png',
  },
  {
    code: 'MVAS',
    bin: '971032',
    name: 'MVAS',
    fullName: 'Trung tâm Dịch vụ số Mobifone – Chi nhánh Tổng Công ty viễn thông Mobifone',
    logo: 'https://cdn.vietqr.io/img/MVAS.png',
  },
  {
    code: 'NHB HN',
    bin: '801011',
    name: 'Nonghyup',
    fullName: 'Ngân hàng Nonghyup - Chi nhánh Hà Nội',
    logo: 'https://cdn.vietqr.io/img/NHB%20HN.png',
  },
  {
    code: 'PBVN',
    bin: '970439',
    name: 'PublicBank',
    fullName: 'Ngân hàng TNHH MTV Public Việt Nam',
    logo: 'https://cdn.vietqr.io/img/PBVN.png',
  },
  {
    code: 'PVCB',
    bin: '970412',
    name: 'PVcomBank',
    fullName: 'Ngân hàng TMCP Đại Chúng Việt Nam',
    logo: 'https://cdn.vietqr.io/img/PVCB.png',
  },
  {
    code: 'PVDB',
    bin: '971133',
    name: 'PVcomBank Pay',
    fullName: 'Ngân hàng số PVcomBank',
    logo: 'https://cdn.vietqr.io/img/PVCB%20Pay.png',
  },
  {
    code: 'SGICB',
    bin: '970400',
    name: 'SaigonBank',
    fullName: 'Ngân hàng TMCP Sài Gòn Công Thương',
    logo: 'https://cdn.vietqr.io/img/SGICB.png',
  },
  { code: 'SCB', bin: '970429', name: 'SCB', fullName: 'Ngân hàng TMCP Sài Gòn', logo: 'https://cdn.vietqr.io/img/SCB.png' },
  {
    code: 'SHBVN',
    bin: '970424',
    name: 'ShinhanBank',
    fullName: 'Ngân hàng TNHH MTV Shinhan Việt Nam',
    logo: 'https://cdn.vietqr.io/img/SHBVN.png',
  },
  {
    code: 'SCVN',
    bin: '970410',
    name: 'StandardChartered',
    fullName: 'Ngân hàng TNHH MTV Standard Chartered Bank Việt Nam',
    logo: 'https://cdn.vietqr.io/img/SCVN.png',
  },
  { code: 'TNEX', bin: '963326', name: 'TNEX', fullName: 'TNEX by MSB', logo: 'https://cdn.vietqr.io/img/TNEX.png' },
  {
    code: 'Ubank',
    bin: '546035',
    name: 'Ubank',
    fullName: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số Ubank by VPBank',
    logo: 'https://cdn.vietqr.io/img/Ubank.png',
  },
  {
    code: 'UOB',
    bin: '970458',
    name: 'UnitedOverseas',
    fullName: 'Ngân hàng United Overseas - Chi nhánh TP. Hồ Chí Minh',
    logo: 'https://cdn.vietqr.io/img/UOB.png',
  },
  {
    code: 'VBSP',
    bin: '999888',
    name: 'VBSP',
    fullName: 'Ngân hàng Chính sách Xã hội',
    logo: 'https://cdn.vietqr.io/img/VBSP.png',
  },
  {
    code: 'VICASSO',
    bin: '971022',
    name: 'ViCasso',
    fullName: 'Ví Casso by Bảo Kim',
    logo: 'https://cdn.vietqr.io/img/VICASSO.png',
  },
  {
    code: 'VIETBANK',
    bin: '970433',
    name: 'VietBank',
    fullName: 'Ngân hàng TMCP Việt Nam Thương Tín',
    logo: 'https://cdn.vietqr.io/img/VIETBANK.png',
  },
  {
    code: 'VTLMONEY',
    bin: '971005',
    name: 'ViettelMoney',
    fullName: 'Tổng Công ty Dịch vụ số Viettel - Chi nhánh tập đoàn công nghiệp viễn thông Quân Đội',
    logo: 'https://cdn.vietqr.io/img/VTLMONEY.png',
  },
  {
    code: 'Vikki',
    bin: '970406',
    name: 'Vikki',
    fullName: 'Ngân hàng TNHH Một thành viên số Vikki',
    logo: 'https://cdn.vietqr.io/img/DOB.png',
  },
  {
    code: 'VNPTMONEY',
    bin: '971011',
    name: 'VNPTMoney',
    fullName: 'Trung tâm dịch vụ tài chính số VNPT- Chi nhánh Tổng công ty truyền thông (VNPT Fintech)',
    logo: 'https://cdn.vietqr.io/img/VNPTMONEY.png',
  },
  {
    code: 'VRB',
    bin: '970421',
    name: 'VRB',
    fullName: 'Ngân hàng Liên doanh Việt - Nga',
    logo: 'https://cdn.vietqr.io/img/VRB.png',
  },
  {
    code: 'WVN',
    bin: '970457',
    name: 'Woori',
    fullName: 'Ngân hàng TNHH MTV Woori Việt Nam',
    logo: 'https://cdn.vietqr.io/img/WVN.png',
  },
  {
    code: 'ZALOPAY',
    bin: '971101',
    name: 'ZaloPay',
    fullName: 'Ví điện tử ZaloPay',
    logo: 'https://cdn.vietqr.io/img/ZALOPAY.png',
  },
];

/** Bank code stored when the admin types a bank that is not in the list ("Ngân hàng khác"). */
export const OTHER_BANK_CODE = 'KHAC';

export function findBank(code: string | null | undefined): VnBank | undefined {
  const c = String(code ?? '')
    .trim()
    .toUpperCase();
  return VN_BANKS.find((b) => b.code === c);
}

/** Bank account holder names on VietQR are upper-case ASCII: "Nguyễn Văn Á" → "NGUYEN VAN A". */
export function toAccountHolderName(v: string) {
  return v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trimStart();
}

export type PaymentAccountInput = {
  bankCode: string;
  bankName?: string | null;
  accountNo: string;
  accountName: string;
  qrImageUrl?: string | null;
  note?: string | null;
};
export type PaymentAccountErrors = Partial<Record<keyof PaymentAccountInput, string>>;

/** Uploaded images: same-site path or http(s) (dev uploads are served from http://localhost). */
function isSafeImage(v: string) {
  return (v.startsWith('/') && !v.startsWith('//')) || /^https?:\/\/[^\s]+$/i.test(v);
}

/** Shared by the add/edit dialog and the server action. A QR image is required only for "Ngân hàng khác". */
export function validatePaymentAccount(input: PaymentAccountInput): {
  value: { bankCode: string; bankName: string; accountNo: string; accountName: string; qrImageUrl: string; note: string | null };
  errors: PaymentAccountErrors;
} {
  const errors: PaymentAccountErrors = {};
  const code = String(input.bankCode ?? '')
    .trim()
    .toUpperCase();
  const bank = findBank(code);
  let bankName = '';
  if (!code) errors.bankCode = 'Chọn ngân hàng nhận tiền';
  else if (code === OTHER_BANK_CODE) {
    bankName = String(input.bankName ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (bankName.length < 2) errors.bankName = 'Nhập tên ngân hàng, ví dụ "Ngân hàng ABC"';
    else if (bankName.length > 80) errors.bankName = 'Tên ngân hàng tối đa 80 ký tự';
  } else if (!bank) errors.bankCode = 'Ngân hàng không có trong danh sách. Chọn "Ngân hàng khác" để tự nhập tên';
  else bankName = bank.name;

  const accountNo = String(input.accountNo ?? '').replace(/[\s.-]/g, '');
  if (!accountNo) errors.accountNo = 'Nhập số tài khoản';
  else if (!/^[0-9A-Za-z]{4,25}$/.test(accountNo)) errors.accountNo = 'Số tài khoản gồm 4–25 chữ số hoặc chữ cái';

  const accountName = toAccountHolderName(String(input.accountName ?? '')).trim();
  if (accountName.length < 2) errors.accountName = 'Nhập tên chủ tài khoản đúng như trên ngân hàng (VD: NGUYEN VAN A)';
  else if (accountName.length > 60) errors.accountName = 'Tên chủ tài khoản tối đa 60 ký tự';

  // Banks on the VietQR list get a generated code (amount and transfer content filled in), so an
  // uploaded image is only needed for "Ngân hàng khác".
  const qr = String(input.qrImageUrl ?? '').trim();
  if (!qr) {
    if (code === OTHER_BANK_CODE) errors.qrImageUrl = 'Ngân hàng ngoài danh sách VietQR: tải lên ảnh mã QR nhận tiền';
  } else if (!isSafeImage(qr) || qr.length > 500) errors.qrImageUrl = 'Ảnh QR không hợp lệ, vui lòng tải lại';

  const note = String(input.note ?? '').trim();
  if (note.length > 120) errors.note = 'Ghi chú tối đa 120 ký tự';

  return { value: { bankCode: code, bankName, accountNo, accountName, qrImageUrl: qr, note: note || null }, errors };
}
