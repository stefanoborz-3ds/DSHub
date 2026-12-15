import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, ShieldCheck, Users } from 'lucide-react';
import { castVote, deletePoll, pollIsOpen, retractVote, useMyVotes, usePoll, usePollDetails, usePollParticipants } from '@/api/polls';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can } from '@/lib/permissions';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Feedback';
import { AuthorInfo } from '@/components/AuthorInfo';
import { PollFormModal } from '@/components/forms/PollFormModal';
import { DetailLayout, RichText } from './DetailLayout';
import { PollResults } from './PollResults';

export default function PollDetailPage() {
  const { id } = useParams();
  const profile = useProfile();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: p, isPending, error, refetch } = usePoll(id);
  const { data: myVotes } = useMyVotes();
  const canManage = can(profile, 'content.manage');
  const details = usePollDetails(id ?? '', Boolean(p && !p.anonymous));
  const participants = usePollParticipants(id ?? '', Boolean(p && canManage));
  const [selection, setSelection] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const mine = useMemo(() => (p && myVotes?.get(p.id)) || [], [p, myVotes]);
  useEffect(() => setSelection(mine), [mine]);

  const votersByOption = useMemo(() => {
    if (!details.data) return undefined;
    const m = new Map<string, string[]>();
    for (const d of details.data) m.set(d.option_id, [...(m.get(d.option_id) ?? []), d.full_name]);
    return m;
  }, [details.data]);

  const isOpen = p ? pollIsOpen(p) : false;
  const hasVoted = mine.length > 0;
  const showForm = isOpen && (!hasVoted || changing);

  function toggleOption(optionId: string) {
    if (!p) return;
    if (!p.allow_multiple) return setSelection([optionId]);
    setSelection((s) => (s.includes(optionId) ? s.filter((x) => x !== optionId) : p.max_choices && s.length >= p.max_choices ? s : [...s, optionId]));
  }

  async function submit() {
    if (!p) return;
    setSaving(true);
    try {
      await castVote(p.id, selection);
      await qc.invalidateQueries({ predicate: (q) => ['polls', 'poll'].includes(String(q.queryKey[0])) });
      setChanging(false);
      toast.success('Voto registrato');
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function retract() {
    if (!p) return;
    setSaving(true);
    try {
      await retractVote(p.id);
      await qc.invalidateQueries({ predicate: (q) => ['polls', 'poll'].includes(String(q.queryKey[0])) });
      setSelection([]);
      setChanging(false);
      toast.success('Voto ritirato');
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DetailLayout
      loading={isPending}
      error={error}
      notFound={!p}
      onRetry={() => refetch()}
      backTo="/sondaggi"
      backLabel="Sondaggi"
      canManage={canManage}
      onEdit={() => setEditing(true)}
      onDelete={p ? () => deletePoll(p.id) : undefined}
      deleteLabel="Il sondaggio e tutti i voti saranno eliminati definitivamente."
    >
      {p && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {isOpen ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">Aperto</Badge> : <Badge icon={<Lock className="size-3" />}>Chiuso</Badge>}
                {p.anonymous && <Badge icon={<ShieldCheck className="size-3" />}>Voto anonimo</Badge>}
                {p.allow_multiple && <Badge>{p.max_choices ? `Fino a ${p.max_choices} scelte` : 'Scelta multipla'}</Badge>}
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">{p.title}</h1>
              {p.closes_at && (
                <p className="mt-1 text-sm text-zinc-500">{isOpen ? 'Chiude' : 'Chiuso'} il {formatDateTime(p.closes_at)}</p>
              )}
            </div>
            {p.description && (
              <Card>
                <CardBody className="pt-5"><RichText text={p.description} /></CardBody>
              </Card>
            )}

            {showForm ? (
              <Card>
                <CardHeader title={p.allow_multiple ? 'Seleziona una o più risposte' : 'Seleziona una risposta'} />
                <CardBody>
                  <fieldset className="space-y-2">
                    <legend className="sr-only">Risposte</legend>
                    {(p.options ?? []).map((o) => {
                      const checked = selection.includes(o.id);
                      return (
                        <label
                          key={o.id}
                          className={cn(
                            'flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 ring-1 transition',
                            checked ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/10' : 'ring-zinc-200 hover:bg-zinc-50 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                          )}
                        >
                          <input
                            type={p.allow_multiple ? 'checkbox' : 'radio'}
                            name="poll-option"
                            checked={checked}
                            onChange={() => toggleOption(o.id)}
                            className="size-4 accent-brand-600"
                          />
                          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{o.label}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                  <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    {changing && <Button variant="secondary" onClick={() => { setChanging(false); setSelection(mine); }}>Annulla</Button>}
                    <Button onClick={submit} loading={saving} disabled={selection.length === 0}>
                      {hasVoted ? 'Aggiorna voto' : 'Invia voto'}
                    </Button>
                  </div>
                  {p.anonymous && <p className="mt-3 text-xs text-zinc-500">Voto anonimo: nessuno potrà vedere cosa hai scelto.</p>}
                </CardBody>
              </Card>
            ) : null}

            <Card>
              <CardHeader
                title="Risultati"
                description={`${p.voters_count} ${p.voters_count === 1 ? 'partecipante' : 'partecipanti'} · aggiornati in tempo reale`}
                action={
                  isOpen && hasVoted && !changing && (
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>Cambia voto</Button>
                      <Button variant="ghost" size="sm" onClick={retract} loading={saving}>Ritira</Button>
                    </div>
                  )
                }
              />
              <CardBody>
                <PollResults options={p.options ?? []} mine={mine} votersByOption={votersByOption} />
              </CardBody>
            </Card>
            {!isOpen && !hasVoted && <Alert tone="info">Il sondaggio è chiuso: non è più possibile votare.</Alert>}
          </div>

          <div className="space-y-4">
            {canManage && (
              <Card>
                <CardHeader title="Partecipazione" icon={<Users className="size-4" />} description={p.anonymous ? 'Chi ha votato (non cosa)' : 'Chi ha votato'} />
                <CardBody>
                  {participants.data?.length ? (
                    <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto text-sm dark:divide-zinc-800">
                      {participants.data.map((u) => (
                        <li key={u.user_id} className="flex justify-between py-2">
                          <span>{u.full_name}</span>
                          <span className="text-xs text-zinc-400">{formatDateTime(u.voted_at)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-zinc-500">Ancora nessun voto.</p>
                  )}
                </CardBody>
              </Card>
            )}
            <Card className="p-5">
              <AuthorInfo author={p.author} editor={p.editor} createdAt={p.created_at} updatedAt={p.updated_at} />
            </Card>
          </div>
          <PollFormModal open={editing} onClose={() => setEditing(false)} poll={p} />
        </div>
      )}
    </DetailLayout>
  );
}
