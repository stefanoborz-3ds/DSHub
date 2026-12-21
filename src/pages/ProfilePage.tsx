import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Camera, Download, LogOut, Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, useProfile } from '@/hooks/useAuth';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';
import { useToast } from '@/hooks/useToast';
import { ROLE_LABELS } from '@/lib/permissions';
import { useExtraRoles } from '@/api/extraRoles';
import { ExtraRoleBadges } from '@/components/ExtraRoleBadges';
import { formatDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { fullNameSchema, passwordSchema } from '@/lib/validation';
import { canPromptInstall, onInstallAvailabilityChange, promptInstall } from '@/lib/install';
import { isIos, isStandalone } from '@/lib/push';
import { cn } from '@/lib/cn';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { CalendarSync } from './profile/CalendarSync';
import { FeedbackBoard } from '@/components/feedback/FeedbackBoard';
import { Avatar } from '@/components/Avatar';
import { removeOwnAvatar, uploadOwnAvatar } from '@/api/avatars';
import { resizeToAvatar } from '@/lib/avatar';
import { Alert } from '@/components/ui/Feedback';
import { NotificationSettings } from './profile/NotificationSettings';

type Section = 'profilo' | 'notifiche' | 'aspetto' | 'suggerimenti' | 'calendario';

function ProfileSection() {
  const profile = useProfile();
  const { data: extraRoles } = useExtraRoles();
  const { session, refreshProfile, signOut } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState<'upload' | 'remove' | null>(null);

  async function afterPhotoChange() {
    await refreshProfile();
    qc.invalidateQueries({ queryKey: ['class-members'] });
  }

  async function onPickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy('upload');
    try {
      const image = await resizeToAvatar(file);
      await uploadOwnAvatar(profile.id, image, profile.avatar_path);
      await afterPhotoChange();
      toast.success('Foto profilo aggiornata');
    } catch (err) {
      toast.error(err instanceof Error && !/permission|row-level|violates/i.test(err.message) ? err.message : err);
    } finally {
      setPhotoBusy(null);
    }
  }

  async function onRemovePhoto() {
    if (!profile.avatar_path) return;
    setPhotoBusy('remove');
    try {
      await removeOwnAvatar(profile.id, profile.avatar_path);
      await afterPhotoChange();
      toast.success('Foto rimossa');
    } catch (err) {
      toast.error(err);
    } finally {
      setPhotoBusy(null);
    }
  }
  const [name, setName] = useState(profile.full_name);
  const [nameError, setNameError] = useState<string>();
  const [savingName, setSavingName] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState<string>();
  const [savingPw, setSavingPw] = useState(false);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const parsed = fullNameSchema.safeParse(name);
    if (!parsed.success) return setNameError(parsed.error.issues[0].message);
    setNameError(undefined);
    setSavingName(true);
    const { error } = await supabase.from('profiles').update({ full_name: parsed.data }).eq('id', profile.id);
    setSavingName(false);
    if (error) return toast.error(error);
    await refreshProfile();
    toast.success('Nome aggiornato');
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setPwError(parsed.error.issues[0].message);
    if (password !== confirm) return setPwError('Le password non coincidono');
    setPwError(undefined);
    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSavingPw(false);
    if (error) {
      return setPwError(
        /reauth/i.test(error.message) ? 'Per sicurezza esci e accedi di nuovo, poi riprova a cambiare la password.' : errorMessage(error),
      );
    }
    setPassword('');
    setConfirm('');
    toast.success('Password aggiornata');
  }

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar name={profile.full_name} path={profile.avatar_path} className="size-20 text-2xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold text-zinc-900 dark:text-white">{profile.full_name}</p>
            <p className="truncate text-sm text-zinc-500">{session?.user.email}</p>
            <p className="mt-1 text-xs text-zinc-400">
              {ROLE_LABELS[profile.role]} · membro dal {formatDate(profile.created_at)}
            </p>
            {extraRoles?.get(profile.id)?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <ExtraRoleBadges roles={extraRoles.get(profile.id)} />
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <input ref={fileInput} type="file" accept="image/*" className="sr-only" aria-label="Scegli una foto profilo" onChange={onPickPhoto} />
              <Button size="sm" variant="secondary" icon={<Camera className="size-4" />} loading={photoBusy === 'upload'}
                disabled={profile.avatar_blocked || photoBusy !== null} onClick={() => fileInput.current?.click()}>
                {profile.avatar_path ? 'Cambia foto' : 'Carica una foto'}
              </Button>
              {profile.avatar_path && (
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} loading={photoBusy === 'remove'}
                  disabled={photoBusy !== null} onClick={onRemovePhoto}>
                  Rimuovi foto
                </Button>
              )}
            </div>
          </div>
        </div>
        {profile.avatar_blocked && (
          <Alert tone="warning" className="mt-4">
            Un rappresentante ha disattivato il caricamento della foto profilo per il tuo account. Se pensi sia un errore, parlane con lui.
          </Alert>
        )}
        <p className="mt-3 text-xs text-zinc-400">La foto è visibile ai compagni di classe e viene ritagliata in quadrato e ridimensionata.</p>
      </Card>

      <Card>
        <CardHeader title="Dati personali" description="L'email e il ruolo possono essere cambiati solo dagli amministratori." />
        <CardBody>
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Nome e cognome" error={nameError} className="flex-1">
              {(p) => <Input {...p} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
            </Field>
            <Button type="submit" variant="secondary" loading={savingName} disabled={name.trim() === profile.full_name}>Salva</Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Cambia password" />
        <CardBody>
          <form onSubmit={savePassword} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Nuova password" error={pwError}>
              {(p) => <Input {...p} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Field label="Conferma">
              {(p) => <Input {...p} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
            </Field>
            <Button type="submit" variant="secondary" loading={savingPw} disabled={!password}>Aggiorna</Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sessioni" description="Esci da questo dispositivo oppure da tutti quelli in cui hai effettuato l'accesso." />
        <CardBody className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" icon={<LogOut className="size-4" />} onClick={() => signOut()}>Esci</Button>
          <Button variant="ghost" className="text-red-600" onClick={() => signOut(true).then(() => toast.success('Disconnesso da tutti i dispositivi'))}>
            Esci da tutti i dispositivi
          </Button>
        </CardBody>
      </Card>
    </div>
  );
}

function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const [installable, setInstallable] = useState(canPromptInstall());
  useEffect(() => onInstallAvailabilityChange(() => setInstallable(canPromptInstall())), []);

  const options: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: 'light', label: 'Chiaro', icon: Sun },
    { value: 'dark', label: 'Scuro', icon: Moon },
    { value: 'system', label: 'Automatico', icon: Monitor },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Tema" description="Automatico segue le impostazioni del dispositivo." />
        <CardBody>
          <div className="grid grid-cols-3 gap-3">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={theme === o.value}
                onClick={() => setTheme(o.value)}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl p-4 text-sm font-medium ring-1 transition',
                  theme === o.value ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-500 dark:bg-brand-500/10 dark:text-brand-300' : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                )}
              >
                <o.icon className="size-5" aria-hidden />
                {o.label}
              </button>
            ))}
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Installa l'app" description="Aggiungila alla schermata Home per aprirla come un'app e ricevere le notifiche." />
        <CardBody className="text-sm text-zinc-600 dark:text-zinc-300">
          {isStandalone() ? (
            <p>L'app è già installata su questo dispositivo.</p>
          ) : installable ? (
            <Button icon={<Download className="size-4" />} onClick={() => promptInstall().then((ok) => ok && toast.success('App installata'))}>
              Installa l'app
            </Button>
          ) : isIos() ? (
            <p>In Safari tocca <strong>Condividi</strong> e poi <strong>Aggiungi alla schermata Home</strong>.</p>
          ) : (
            <p>Dal menu del browser scegli <strong>Installa app</strong> o <strong>Aggiungi alla schermata Home</strong>.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  const profile = useProfile();
  const [params, setParams] = useSearchParams();
  const raw = params.get('sezione');
  const section: Section = raw === 'notifiche' || raw === 'aspetto' || raw === 'suggerimenti' || raw === 'calendario' ? raw : 'profilo';

  return (
    <div className="animate-fade-in">
      <PageHeader title="Profilo e impostazioni" />
      <div className="mb-6 overflow-x-auto">
        <Segmented
          label="Sezione"
          value={section}
          onChange={(v) => setParams({ sezione: v }, { replace: true })}
          options={[
            { value: 'profilo', label: 'Profilo' },
            { value: 'notifiche', label: 'Notifiche' },
            { value: 'suggerimenti', label: 'Suggerimenti' },
            { value: 'calendario', label: 'Calendario' },
            { value: 'aspetto', label: 'Aspetto e app' },
          ]}
        />
      </div>
      <div className="max-w-3xl">
        {section === 'profilo' && <ProfileSection />}
        {section === 'notifiche' && <NotificationSettings userId={profile.id} />}
        {section === 'suggerimenti' && <FeedbackBoard kind="suggestion" />}
        {section === 'calendario' && <CalendarSync userId={profile.id} />}
        {section === 'aspetto' && <AppearanceSection />}
      </div>
    </div>
  );
}
