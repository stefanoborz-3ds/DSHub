import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, BadgeCheck, Check, MailWarning, RotateCcw, Search, Trash2, UserCheck, Users, X } from 'lucide-react';
import { approveUser, deleteUser, rejectUser, setUserRole, setUserStatus, syncBan, useMembers } from '@/api/admin';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can, ROLE_LABELS } from '@/lib/permissions';
import { formatDate, timeAgo } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import type { MemberRow, Role } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Alert, EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { Avatar } from '@/components/Avatar';
import { ExtraRoleBadges } from '@/components/ExtraRoleBadges';
import { ExtraRolesModal } from '@/components/ExtraRolesModal';
import { useExtraRoles } from '@/api/extraRoles';

type Tab = 'pending' | 'approved' | 'other';

const STATUS_BADGE: Record<MemberRow['status'], { label: string; className: string }> = {
  pending: { label: 'In attesa', className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  approved: { label: 'Attivo', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' },
  rejected: { label: 'Rifiutato', className: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300' },
  suspended: { label: 'Sospeso', className: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300' },
};

type ReasonAction = { kind: 'reject' | 'suspend'; member: MemberRow };

export default function UsersPage() {
  const me = useProfile();
  const isAdmin = can(me, 'users.manage');
  const { data, isPending, error, refetch } = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('pending');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [reason, setReason] = useState('');
  const [toDelete, setToDelete] = useState<MemberRow | null>(null);
  const [rolesFor, setRolesFor] = useState<MemberRow | null>(null);
  const { data: extraRoles } = useExtraRoles();

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, other: 0 };
    for (const m of data ?? []) c[m.status === 'pending' ? 'pending' : m.status === 'approved' ? 'approved' : 'other']++;
    return c;
  }, [data]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter((m) => (tab === 'pending' ? m.status === 'pending' : tab === 'approved' ? m.status === 'approved' : m.status === 'rejected' || m.status === 'suspended'))
      .filter((m) => !q || m.full_name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
      .sort((a, b) => (tab === 'pending' ? a.created_at.localeCompare(b.created_at) : a.full_name.localeCompare(b.full_name, 'it')));
  }, [data, tab, query]);

  async function run(id: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(id);
    try {
      await fn();
      toast.success(ok);
      await qc.invalidateQueries({ queryKey: ['members'] });
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  /** Dopo un cambio di stato prova a revocare/ripristinare le sessioni in Supabase Auth. */
  async function changeStatus(m: MemberRow, status: 'approved' | 'suspended', why?: string) {
    setBusy(m.id);
    try {
      await setUserStatus(m.id, status, why);
      await qc.invalidateQueries({ queryKey: ['members'] });
      try {
        await syncBan(m.id);
        toast.success(status === 'suspended' ? 'Account sospeso e sessioni revocate' : 'Account riattivato');
      } catch (e) {
        toast.info(
          `Stato aggiornato: l'utente ${status === 'suspended' ? 'non può più vedere né modificare i dati' : 'può di nuovo accedere'}. ` +
            `Sincronizzazione con l'autenticazione non riuscita (${errorMessage(e)}): verifica che la funzione "admin-users" sia pubblicata.`,
        );
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  async function confirmReason() {
    if (!reasonAction) return;
    const { kind, member } = reasonAction;
    setReasonAction(null);
    if (kind === 'reject') await run(member.id, () => rejectUser(member.id, reason.trim()), 'Richiesta rifiutata');
    else await changeStatus(member, 'suspended', reason.trim());
    setReason('');
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Utenti" description={isAdmin ? 'Richieste di registrazione, ruoli e stato degli account' : 'Approva o rifiuta le richieste di registrazione'} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Filtro utenti"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pending', label: 'In attesa', count: counts.pending },
            { value: 'approved', label: 'Attivi', count: counts.approved },
            { value: 'other', label: 'Sospesi e rifiutati', count: counts.other },
          ]}
        />
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input aria-label="Cerca utente" placeholder="Cerca per nome o email" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
      </div>

      {tab === 'pending' && counts.pending > 0 && (
        <Alert tone="info" className="mb-4">
          Approva solo persone che riconosci come compagni di classe. Le richieste con email non ancora confermata non possono essere approvate.
        </Alert>
      )}

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <Card className="p-5"><SkeletonList rows={5} /></Card>
      ) : list.length === 0 ? (
        <EmptyState
          icon={tab === 'pending' ? <UserCheck className="size-5" /> : <Users className="size-5" />}
          title={query ? 'Nessun risultato' : tab === 'pending' ? 'Nessuna richiesta in attesa' : 'Nessun utente'}
          description={tab === 'pending' && !query ? 'Quando qualcuno si registra riceverai una notifica.' : undefined}
        />
      ) : (
        <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {list.map((m) => {
            const self = m.id === me.id;
            const loading = busy === m.id;
            const status = STATUS_BADGE[m.status];
            return (
              <div key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={m.full_name} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-zinc-900 dark:text-white">
                      <span className="truncate">{m.full_name}</span>
                      {self && <span className="text-xs text-zinc-400">(tu)</span>}
                      <Badge className={status.className}>{status.label}</Badge>
                      {m.status !== 'pending' && m.role !== 'student' && (
                        <Badge className="bg-brand-100 text-brand-800 dark:bg-brand-500/15 dark:text-brand-300">{ROLE_LABELS[m.role]}</Badge>
                      )}
                      {m.status === 'approved' && <ExtraRoleBadges roles={extraRoles?.get(m.id)} />}
                    </p>
                    <p className="truncate text-sm text-zinc-500">{m.email}</p>
                    <p className="text-xs text-zinc-400">
                      {m.status === 'pending' ? `Richiesta ${timeAgo(m.created_at)}` : `Registrato il ${formatDate(m.created_at)}`}
                      {!m.email_verified && (
                        <span className="ml-2 inline-flex items-center gap-1 text-amber-600"><MailWarning className="size-3.5" aria-hidden /> email non confermata</span>
                      )}
                    </p>
                    {m.status_reason && (m.status === 'rejected' || m.status === 'suspended') && (
                      <p className="mt-1 text-xs text-zinc-500">Motivo: {m.status_reason}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {m.status === 'pending' && (
                    <>
                      <Button size="sm" icon={<Check className="size-4" />} loading={loading} disabled={!m.email_verified}
                        title={m.email_verified ? undefined : "L'utente deve prima confermare l'email"}
                        onClick={() => run(m.id, () => approveUser(m.id), `${m.full_name} è stato approvato`)}>
                        Approva
                      </Button>
                      <Button size="sm" variant="secondary" icon={<X className="size-4" />} disabled={loading} onClick={() => setReasonAction({ kind: 'reject', member: m })}>
                        Rifiuta
                      </Button>
                    </>
                  )}
                  {isAdmin && m.status === 'rejected' && (
                    <Button size="sm" variant="secondary" icon={<Check className="size-4" />} loading={loading} disabled={!m.email_verified}
                      onClick={() => run(m.id, () => approveUser(m.id), `${m.full_name} è stato approvato`)}>
                      Approva comunque
                    </Button>
                  )}
                  {isAdmin && m.status === 'approved' && !self && (
                    <>
                      <Select aria-label={`Ruolo di ${m.full_name}`} value={m.role} disabled={loading} className="h-9 w-auto text-sm"
                        onChange={(e) => run(m.id, () => setUserRole(m.id, e.target.value as Role), 'Ruolo aggiornato')}>
                        {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                      </Select>
                      <Button size="sm" variant="ghost" icon={<Ban className="size-4" />} disabled={loading} onClick={() => setReasonAction({ kind: 'suspend', member: m })}>
                        Sospendi
                      </Button>
                    </>
                  )}
                  {m.status === 'approved' && (
                    <Button size="sm" variant="ghost" icon={<BadgeCheck className="size-4" />} disabled={loading} onClick={() => setRolesFor(m)}>
                      Ruoli
                    </Button>
                  )}
                  {isAdmin && m.status === 'suspended' && (
                    <Button size="sm" variant="secondary" icon={<RotateCcw className="size-4" />} loading={loading} onClick={() => changeStatus(m, 'approved')}>
                      Riattiva
                    </Button>
                  )}
                  {isAdmin && !self && m.role !== 'admin' && (
                    <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Elimina account di ${m.full_name}`} icon={<Trash2 className="size-4" />} disabled={loading} onClick={() => setToDelete(m)}>
                      Elimina
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      <Modal
        open={reasonAction !== null}
        onClose={() => { setReasonAction(null); setReason(''); }}
        title={reasonAction?.kind === 'reject' ? 'Rifiuta richiesta' : 'Sospendi account'}
        description={reasonAction ? reasonAction.member.full_name : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setReasonAction(null); setReason(''); }}>Annulla</Button>
            <Button variant="danger" onClick={confirmReason}>{reasonAction?.kind === 'reject' ? 'Rifiuta' : 'Sospendi'}</Button>
          </>
        }
      >
        <Field label="Motivo (facoltativo)" hint={reasonAction?.kind === 'reject' ? "Sarà mostrato all'utente." : "L'utente perderà subito l'accesso ai dati della classe."}>
          {(p) => <Textarea {...p} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </Modal>

      <ExtraRolesModal member={rolesFor} onClose={() => setRolesFor(null)} />

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        title="Eliminare l'account?"
        confirmLabel="Elimina definitivamente"
        loading={toDelete !== null && busy === toDelete.id}
        message={<>L'account di <strong>{toDelete?.full_name}</strong> ({toDelete?.email}) verrà eliminato insieme ai suoi dati personali (foto profilo, completamenti, voti, notifiche). I contenuti pubblicati restano senza autore. Chi vuole solo bloccare temporaneamente l'accesso può usare "Sospendi". L'operazione non è reversibile.</>}
        onConfirm={async () => {
          if (!toDelete) return;
          const m = toDelete;
          await run(m.id, () => deleteUser(m.id), 'Account eliminato');
          setToDelete(null);
        }}
      />
    </div>
  );
}
