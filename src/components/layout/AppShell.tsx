import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { AlertTriangle, Bell, Ellipsis, GraduationCap, LogOut, Search, WifiOff, X } from 'lucide-react';
import { useAuth, useProfile } from '@/hooks/useAuth';
import { useOnline } from '@/hooks/useOnline';
import { useClassSettings } from '@/api/settings';
import { useUnreadCount } from '@/api/notifications';
import { useChatUnreadTotal } from '@/api/chat';
import { useOpenReportsCount } from '@/api/feedback';
import { useAnnouncements, useMyReads } from '@/api/announcements';
import { can, ROLE_LABELS } from '@/lib/permissions';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/Avatar';
import { config } from '@/config';
import { ADMIN_NAV, MAIN_NAV, MOBILE_TABS, SECONDARY_NAV, type NavItem } from './navigation';
import { useRealtimeSync, type RealtimeStatus } from './useRealtimeSync';

function SideLink({ item, badge }: { item: NavItem; badge?: number }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300'
            : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100',
        )
      }
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className="flex-1 truncate">{item.label}</span>
      {badge ? (
        <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white tabular-nums">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </NavLink>
  );
}

function LiveIndicator({ status }: { status: RealtimeStatus }) {
  const label = { live: 'Aggiornamenti in tempo reale', connecting: 'Connessione in corso…', offline: 'Tempo reale non connesso' }[status];
  return (
    <div className="flex items-center gap-2 px-3 text-xs text-zinc-500 dark:text-zinc-400" title={label}>
      <span
        className={cn(
          'size-2 rounded-full',
          status === 'live' && 'bg-emerald-500',
          status === 'connecting' && 'animate-pulse bg-amber-400',
          status === 'offline' && 'bg-zinc-400',
        )}
      />
      {label}
    </div>
  );
}

function UrgentBanner() {
  const { data: announcements } = useAnnouncements(30);
  const { data: reads } = useMyReads();
  const location = useLocation();
  const [hidden, setHidden] = useState<string | null>(null);
  const urgent = useMemo(() => {
    if (!announcements || !reads) return null;
    const twoWeeksAgo = Date.now() - 14 * 86400e3;
    return (
      announcements.find(
        (a) => a.priority === 'urgent' && !reads.has(a.id) && new Date(a.created_at).getTime() > twoWeeksAgo,
      ) ?? null
    );
  }, [announcements, reads]);

  if (!urgent || hidden === urgent.id || location.pathname === `/comunicazioni/${urgent.id}`) return null;
  return (
    <div className="animate-fade-in bg-red-600 text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 text-sm lg:px-8">
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        <Link to={`/comunicazioni/${urgent.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
          <span className="font-bold uppercase">Urgente:</span> {urgent.title}
        </Link>
        <button onClick={() => setHidden(urgent.id)} aria-label="Nascondi avviso" className="rounded p-1 hover:bg-white/15">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function AppShell() {
  const profile = useProfile();
  const { session, signOut } = useAuth();
  const online = useOnline();
  const realtime = useRealtimeSync(profile.id);
  const { data: settings } = useClassSettings();
  const { data: unread = 0 } = useUnreadCount();
  const chatUnread = useChatUnreadTotal();
  const { data: newReports = 0 } = useOpenReportsCount(can(profile, 'content.manage'));
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const appName = settings?.app_name ?? config.defaultAppName;
  const adminItems = ADMIN_NAV.filter((i) => !i.permission || can(profile, i.permission));

  useEffect(() => setMoreOpen(false), [location.pathname]);
  useEffect(() => {
    document.title = settings ? `${settings.app_name} · ${settings.class_name}` : config.defaultAppName;
  }, [settings]);

  const brand = (
    <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
        <GraduationCap className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-white">{appName}</span>
        {settings?.class_name && <span className="block truncate text-xs text-zinc-500">{settings.class_name}</span>}
      </span>
    </Link>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Vai al contenuto
      </a>

      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-zinc-200/80 bg-white/80 backdrop-blur lg:flex dark:border-zinc-800 dark:bg-zinc-950/80">
        <div className="px-5 pt-5 pb-4">{brand}</div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4" aria-label="Navigazione principale">
          <div className="space-y-0.5">
            {MAIN_NAV.map((item) => (
              <SideLink key={item.to} item={item} badge={item.to === '/chat' ? chatUnread : item.to === '/segnalazioni' ? newReports : undefined} />
            ))}
          </div>
          <div className="space-y-0.5">
            {SECONDARY_NAV.map((item) => (
              <SideLink key={item.to} item={item} badge={item.to === '/notifiche' ? unread : undefined} />
            ))}
          </div>
          {adminItems.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">Amministrazione</p>
              {adminItems.map((item) => (
                <SideLink key={item.to} item={item} />
              ))}
            </div>
          )}
        </nav>
        <div className="space-y-3 border-t border-zinc-200/80 p-3 dark:border-zinc-800">
          <LiveIndicator status={online ? realtime : 'offline'} />
          <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <Avatar name={profile.full_name} path={profile.avatar_path} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{profile.full_name}</p>
              <p className="truncate text-xs text-zinc-500">{ROLE_LABELS[profile.role]}</p>
            </div>
            <button
              onClick={() => signOut()}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              aria-label="Esci"
              title="Esci"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Barra superiore */}
      <header className="pt-safe sticky top-0 z-20 border-b border-zinc-200/80 bg-white/80 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 lg:px-8">
          <div className="min-w-0 flex-1 lg:hidden">{brand}</div>
          <form
            role="search"
            className="hidden max-w-md flex-1 lg:block"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get('q');
              navigate(`/cerca?q=${encodeURIComponent(String(q ?? ''))}`);
            }}
          >
            <label className="relative block">
              <span className="sr-only">Cerca</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
              <input
                name="q"
                type="search"
                placeholder="Cerca compiti, verifiche, comunicazioni, file…"
                className="h-9 w-full rounded-xl border-0 bg-zinc-100 pr-3 pl-9 text-sm placeholder:text-zinc-400 focus:bg-white focus:ring-2 focus:ring-brand-500 focus:outline-none dark:bg-zinc-900 dark:focus:bg-zinc-900"
              />
            </label>
          </form>
          <div className="flex items-center gap-1 lg:ml-auto">
            <Link to="/cerca" className="flex size-11 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 lg:hidden dark:hover:bg-zinc-800" aria-label="Cerca">
              <Search className="size-5" />
            </Link>
            <Link
              to="/notifiche"
              className="relative flex size-11 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              aria-label={unread ? `Notifiche: ${unread} non lette` : 'Notifiche'}
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] leading-4 font-bold text-white ring-2 ring-white dark:ring-zinc-950">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>
            <Link to="/profilo" className="flex size-11 items-center justify-center lg:hidden" aria-label="Profilo">
              <Avatar name={profile.full_name} path={profile.avatar_path} className="size-8" />
            </Link>
          </div>
        </div>
      </header>

      {!online && (
        <div className="border-b border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" role="status">
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 text-sm lg:px-8">
            <WifiOff className="size-4 shrink-0" aria-hidden />
            Sei offline: i dati mostrati potrebbero non essere aggiornati e le modifiche non possono essere salvate.
          </div>
        </div>
      )}
      <UrgentBanner />

      <main id="main" className="mx-auto max-w-6xl px-4 pt-6 pb-28 lg:px-8 lg:pb-12">
        <Outlet />
      </main>

      {/* Navigazione mobile (touch) */}
      <nav
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/80 bg-white/90 backdrop-blur-md lg:hidden dark:border-zinc-800 dark:bg-zinc-950/90"
        aria-label="Navigazione principale"
      >
        <div className="grid grid-cols-5">
          {MAIN_NAV.filter((i) => MOBILE_TABS.includes(i.to)).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                    isActive ? 'text-brand-600 dark:text-brand-400' : 'text-zinc-500 dark:text-zinc-400',
                  )
                }
              >
                <Icon className="size-5" aria-hidden />
                <span className="max-w-full truncate px-1">{item.label === 'Comunicazioni' ? 'Avvisi' : item.label === 'Dashboard' ? 'Home' : item.label}</span>
              </NavLink>
            );
          })}
          <button
            onClick={() => setMoreOpen(true)}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <Ellipsis className="size-5" aria-hidden />
            Altro
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Altre sezioni">
          <div className="absolute inset-0 animate-fade-in bg-zinc-950/40" onClick={() => setMoreOpen(false)} />
          <div className="pb-safe absolute inset-x-0 bottom-0 max-h-[85dvh] animate-slide-up overflow-y-auto rounded-t-3xl bg-white p-4 shadow-xl dark:bg-zinc-900">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <div className="grid grid-cols-3 gap-2">
              {[...MAIN_NAV.filter((i) => !MOBILE_TABS.includes(i.to)), ...SECONDARY_NAV, ...adminItems].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="relative flex flex-col items-center gap-2 rounded-2xl bg-zinc-50 px-2 py-4 text-center text-xs font-medium text-zinc-700 active:bg-zinc-100 dark:bg-zinc-800/60 dark:text-zinc-200"
                  >
                    <Icon className="size-5 text-brand-600 dark:text-brand-400" aria-hidden />
                    {item.label}
                    {item.to === '/chat' && chatUnread > 0 && (
                      <span className="absolute top-2 right-3 rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{chatUnread}</span>
                    )}
                    {item.to === '/segnalazioni' && newReports > 0 && (
                      <span className="absolute top-2 right-3 rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{newReports}</span>
                    )}
                    {item.to === '/notifiche' && unread > 0 && (
                      <span className="absolute top-2 right-3 rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{unread}</span>
                    )}
                  </Link>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-4 dark:border-zinc-800">
              <LiveIndicator status={online ? realtime : 'offline'} />
              <button onClick={() => signOut()} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-red-600">
                <LogOut className="size-4" /> Esci
              </button>
            </div>
            <p className="mt-2 px-3 text-xs text-zinc-400">{session?.user.email}</p>
          </div>
        </div>
      )}
    </div>
  );
}
