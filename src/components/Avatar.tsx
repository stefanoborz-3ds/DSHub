import { useEffect, useState } from 'react';
import { useAvatarUrl } from '@/api/avatars';
import { cn } from '@/lib/cn';

/** Foto profilo (URL firmato temporaneo) con ripiego sulle iniziali. */
export function Avatar({ name, path, className }: { name: string; path?: string | null; className?: string }) {
  const { data: url } = useAvatarUrl(path);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('size-9 shrink-0 rounded-full bg-zinc-200 object-cover dark:bg-zinc-700', className)}
      />
    );
  }
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-semibold text-white',
        className,
      )}
    >
      {initials || '?'}
    </span>
  );
}
