import { useState } from 'react';
import { cn } from '~/lib/utils';

/** Initials from a display name: "Nguyễn Minh Anh" → "MA". */
export function initialsOf(name?: string | null) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'V';
  const pick = parts.length > 1 ? [parts[parts.length - 2], parts[parts.length - 1]] : [parts[0]];
  return pick.map((p) => p[0]!.toUpperCase()).join('');
}

/**
 * Avatar that never leaks the raw URL as text: shows the photo when it loads,
 * otherwise the user's initials on the brand gradient.
 */
export function UserAvatar({ name, src, className }: { name?: string | null; src?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const showImg = !!src && /^https?:\/\//.test(src) && !src.includes('dicebear.com') && !failed;
  return (
    <span
      className={cn(
        'from-vca-800 to-vca-500 relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br font-bold text-white select-none',
        className,
      )}
      aria-hidden
    >
      {showImg ? (
        <img src={src!} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="text-[0.8em] leading-none tracking-wide">{initialsOf(name)}</span>
      )}
    </span>
  );
}
