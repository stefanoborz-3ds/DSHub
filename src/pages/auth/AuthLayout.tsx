import type { ReactNode } from 'react';
import { GraduationCap } from 'lucide-react';
import { useClassSettings } from '@/api/settings';
import { config } from '@/config';

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { data: settings } = useClassSettings();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-brand-50/70 to-zinc-50 px-4 py-10 dark:from-brand-950/30 dark:to-zinc-950">
      <div className="w-full max-w-sm animate-slide-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/20">
            <GraduationCap className="size-7" aria-hidden />
          </span>
          <p className="text-sm font-medium text-brand-700 dark:text-brand-300">
            {settings?.app_name ?? config.defaultAppName}
            {settings?.class_name ? ` · ${settings.class_name}` : ''}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-zinc-200/80 dark:bg-zinc-900 dark:ring-zinc-800">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-zinc-500 dark:text-zinc-400">{footer}</div>}
      </div>
    </div>
  );
}
