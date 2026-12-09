import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Eye, Gift, ShieldCheck, Truck } from 'lucide-react';

const PERKS = [
  { icon: Eye, t: 'Tỷ lệ công khai từng lá', d: 'Biết rõ cơ hội của mình trước khi mở.' },
  { icon: Gift, t: 'Bộ sưu tập của riêng bạn', d: 'Thẻ trúng được lưu lại, không lo thất lạc.' },
  { icon: Truck, t: 'Giao thẻ thật toàn quốc', d: 'Đóng gói sleeve, toploader, hộp chống sốc.' },
  { icon: ShieldCheck, t: 'Thẩm định & tra cứu', d: 'Gửi thẻ thẩm định, tra cứu chứng nhận online.' },
];

/** Shared frame for sign-in / sign-up: brand panel on the left, form on the right. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="dark:bg-vca-950 bg-[#f6f4ef] px-4 py-10 sm:py-14">
      <div
        className={
          'ring-vca-900/[0.07] mx-auto grid overflow-hidden rounded-[24px] bg-white shadow-[0_30px_70px_-35px_rgba(13,33,73,0.45)] ring-1 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] dark:bg-[#0f1a33] dark:ring-white/10 ' +
          (wide ? 'max-w-[1040px]' : 'max-w-[940px]')
        }
      >
        <aside className="bg-vca-950 relative isolate hidden overflow-hidden p-10 text-white lg:flex lg:flex-col">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_90%_70%_at_80%_0%,#1d3f86_0%,#0d2149_50%,#081530_85%)]" />
          <div className="vca-stars absolute inset-0 -z-10 opacity-20" />
          <Link
            to="/"
            className="inline-flex w-fit items-center rounded-xl bg-white px-3 py-2 shadow-lg"
            aria-label="VCA TCG — trang chủ"
          >
            <img src="/logo-vca-mark.png" alt="VCA TCG" className="h-9 w-auto" />
          </Link>
          <p className="text-gold-300 mt-10 text-[11px] font-semibold tracking-[0.28em] uppercase">VCA Mystery Card Club</p>
          <h2 className="font-display mt-3 text-[30px] leading-[1.2] font-medium">
            Nơi mỗi lá bài đều có <em className="vca-foil not-italic">câu chuyện riêng.</em>
          </h2>
          <ul className="mt-8 space-y-5">
            {PERKS.map((p) => (
              <li key={p.t} className="flex gap-3.5">
                <span className="border-gold-300/40 text-gold-300 grid h-9 w-9 shrink-0 place-items-center rounded-full border">
                  <p.icon className="h-4 w-4" strokeWidth={1.7} />
                </span>
                <div>
                  <p className="text-[14px] font-semibold">{p.t}</p>
                  <p className="mt-0.5 text-[13px] text-[#b9c5dd]">{p.d}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-10 text-[12px] text-white/45">
            Pokémon và các tên liên quan là thương hiệu của chủ sở hữu tương ứng.
          </p>
        </aside>

        <div className="text-vca-950 p-6 sm:p-10 dark:text-gray-100">
          <div className="mb-7">
            <Link
              to="/"
              className="ring-vca-900/10 mb-6 inline-flex rounded-xl bg-white px-2.5 py-1.5 ring-1 lg:hidden"
              aria-label="VCA TCG — trang chủ"
            >
              <img src="/logo-vca-mark.png" alt="VCA TCG" className="h-8 w-auto" />
            </Link>
            <h1 className="font-display text-vca-950 text-[28px] leading-tight font-semibold dark:text-white">{title}</h1>
            <p className="mt-1.5 text-[14px] text-[#5d6680] dark:text-[#b9c5dd]">{subtitle}</p>
          </div>
          {children}
          {footer && (
            <div className="border-vca-900/[0.08] mt-7 border-t pt-5 text-center text-[14px] text-[#5d6680] dark:border-white/10 dark:text-[#b9c5dd]">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
