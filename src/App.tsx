import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/hooks/useAuth';
import { ThemeProvider } from '@/hooks/useTheme';
import { ToastProvider } from '@/hooks/useToast';
import { AppShell } from '@/components/layout/AppShell';
import { FullScreenLoader, PublicOnly, RequireApproved, RequirePermission, RequireSession } from '@/components/RouteGuards';
import { SkeletonList } from '@/components/ui/Feedback';
import { config, isConfigured } from '@/config';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { AuthCallbackPage } from '@/pages/auth/AuthCallbackPage';
import { PendingPage } from '@/pages/auth/PendingPage';
import { DashboardPage } from '@/pages/DashboardPage';

// Le sezioni meno frequenti vengono caricate su richiesta (bundle iniziale più leggero)
const CalendarPage = lazy(() => import('@/pages/CalendarPage'));
const AssignmentsPage = lazy(() => import('@/pages/AssignmentsPage'));
const AssignmentDetailPage = lazy(() => import('@/pages/AssignmentDetailPage'));
const EventDetailPage = lazy(() => import('@/pages/EventDetailPage'));
const AnnouncementsPage = lazy(() => import('@/pages/AnnouncementsPage'));
const AnnouncementDetailPage = lazy(() => import('@/pages/AnnouncementDetailPage'));
const PollsPage = lazy(() => import('@/pages/PollsPage'));
const PollDetailPage = lazy(() => import('@/pages/PollDetailPage'));
const MaterialsPage = lazy(() => import('@/pages/MaterialsPage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const ClassPage = lazy(() => import('@/pages/ClassPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const ChatPage = lazy(() => import('@/pages/ChatPage'));
const ChatThreadPage = lazy(() => import('@/pages/ChatThreadPage'));
const UsersPage = lazy(() => import('@/pages/admin/UsersPage'));
const SubjectsPage = lazy(() => import('@/pages/admin/SubjectsPage'));
const AuditLogPage = lazy(() => import('@/pages/admin/AuditLogPage'));
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => count < 2 && !/permission|JWT|row-level/i.test(String((error as Error)?.message)),
      refetchOnWindowFocus: true,
    },
  },
});

const basename = config.basePath.replace(/\/$/, '') || undefined;

function PageFallback() {
  return (
    <div className="space-y-6 pt-2">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      <SkeletonList rows={5} />
    </div>
  );
}

export default function App() {
  if (!isConfigured) return <SetupRequiredPage />;
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter basename={basename}>
              <Suspense fallback={<FullScreenLoader />}>
                <Routes>
                  <Route element={<PublicOnly />}>
                    <Route path="/accedi" element={<LoginPage />} />
                    <Route path="/registrati" element={<RegisterPage />} />
                    <Route path="/password-dimenticata" element={<ForgotPasswordPage />} />
                  </Route>
                  <Route path="/auth/callback" element={<AuthCallbackPage />} />
                  <Route path="/reimposta-password" element={<ResetPasswordPage />} />

                  <Route element={<RequireSession />}>
                    <Route path="/attesa" element={<PendingPage />} />
                    <Route element={<RequireApproved />}>
                      <Route
                        element={
                          <Suspense fallback={<PageFallback />}>
                            <AppShell />
                          </Suspense>
                        }
                      >
                        <Route index element={<DashboardPage />} />
                        <Route path="calendario" element={<Lazy><CalendarPage /></Lazy>} />
                        <Route path="compiti" element={<Lazy><AssignmentsPage /></Lazy>} />
                        <Route path="compiti/:id" element={<Lazy><AssignmentDetailPage /></Lazy>} />
                        <Route path="eventi/:id" element={<Lazy><EventDetailPage /></Lazy>} />
                        <Route path="comunicazioni" element={<Lazy><AnnouncementsPage /></Lazy>} />
                        <Route path="comunicazioni/:id" element={<Lazy><AnnouncementDetailPage /></Lazy>} />
                        <Route path="sondaggi" element={<Lazy><PollsPage /></Lazy>} />
                        <Route path="sondaggi/:id" element={<Lazy><PollDetailPage /></Lazy>} />
                        <Route path="materiali" element={<Lazy><MaterialsPage /></Lazy>} />
                        <Route path="classe" element={<Lazy><ClassPage /></Lazy>} />
                        <Route path="segnalazioni" element={<Lazy><ReportsPage /></Lazy>} />
                        <Route path="chat" element={<Lazy><ChatPage /></Lazy>} />
                        <Route path="chat/:id" element={<Lazy><ChatThreadPage /></Lazy>} />
                        <Route path="cerca" element={<Lazy><SearchPage /></Lazy>} />
                        <Route path="notifiche" element={<Lazy><NotificationsPage /></Lazy>} />
                        <Route path="profilo" element={<Lazy><ProfilePage /></Lazy>} />
                        <Route path="admin/utenti" element={<RequirePermission permission="users.approve"><Lazy><UsersPage /></Lazy></RequirePermission>} />
                        <Route path="admin/materie" element={<RequirePermission permission="content.manage"><Lazy><SubjectsPage /></Lazy></RequirePermission>} />
                        <Route path="admin/registro" element={<RequirePermission permission="audit.view"><Lazy><AuditLogPage /></Lazy></RequirePermission>} />
                        <Route path="admin/impostazioni" element={<RequirePermission permission="settings.manage"><Lazy><SettingsPage /></Lazy></RequirePermission>} />
                        <Route path="*" element={<Lazy><NotFoundPage /></Lazy>} />
                      </Route>
                    </Route>
                  </Route>
                </Routes>
              </Suspense>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}
