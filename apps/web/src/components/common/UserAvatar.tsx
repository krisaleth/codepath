import { useState } from 'react';
import { UserRound } from 'lucide-react';

export function UserAvatar({ src, className, decorative = false }: { src?: string; className: string; decorative?: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const resolved = src && /^(?:https?:\/\/|blob:)/i.test(src) && src !== failedSrc ? src : undefined;
  return <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-100 text-brand-700 ${className}`}
    role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : resolved ? 'Ảnh đại diện' : 'Ảnh đại diện ẩn danh'}
    aria-hidden={decorative || undefined}>
    {resolved ? <img alt="" src={resolved} className="h-full w-full object-cover" referrerPolicy="no-referrer"
      onError={() => setFailedSrc(resolved)} /> : <UserRound aria-hidden="true" className="h-1/2 w-1/2" />}
  </div>;
}
