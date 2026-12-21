import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, ImageOff, RotateCcw, Search, Users } from 'lucide-react';
import { useExtraRoles } from '@/api/extraRoles';
import { ExtraRoleBadges } from '@/components/ExtraRoleBadges';
import { allowAvatar, moderateAvatar, useClassMembers } from '@/api/avatars';
import { useProfile } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { can, ROLE_LABELS } from '@/lib/permissions';
import type { ClassMember } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox, Input } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { Avatar } from '@/components/Avatar';

type Filter = 'all' | 'staff';

export default function ClassPage() {
  const me = useProfile();
  const { data, isPending, error, refetch } = useClassMembers();
  const { data: extraRoles } = useExtraRoles();
  const qc = useQueryClient();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [target, setTarget] = useState<ClassMember | null>(null);
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const moderator = can(me, 'users.approve');
  const canModerate = (m: ClassMember) => moderator && m.id !== me.id && (m.role === 'student' || me.role === 'admin');

  const members = useMemo(() => data ?? [], [data]);
  const staffCount = members.filter((m) => m.role !== 'student').length;
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members
      .filter((m) => (filter === 'staff' ? m.role !== 'student' : true))
      .filter((m) => !q || m.full_name.toLowerCase().includes(q));
  }, [members, filter, query]);

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ['class-members'] });
  }

  async function confirmRemove() {
    if (!target) return;
    setBusy(target.id);
    try {
      await moderateAvatar(target.id, block);
      await refresh();
      toast.success(block ? 'Foto rimossa e caricamento bloccato' : 'Foto rimossa');
      setTarget(null);
      setBlock(false);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  async function unblock(m: ClassMember) {
    setBusy(m.id);
    try {
      await allowAvatar(m.id);
      await refresh();
      toast.success(`${m.full_name} può di nuovo caricare una foto`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="La classe" description={data ? `${members.length} ${members.length === 1 ? 'persona' : 'persone'} nella classe` : 'I tuoi compagni'} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Filtro"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Tutti', count: members.length },
            { value: 'staff', label: 'Rappresentanti', count: staffCount },
          ]}
        />
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input aria-label="Cerca un compagno" placeholder="Cerca per nome" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={<Users className="size-5" />} title="Nessun risultato" description="Prova con un altro nome." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((m) => (
            <li key={m.id}>
              <Card className="flex h-full items-center gap-4 p-4">
                <Avatar name={m.full_name} path={m.avatar_path} className="size-14 text-base" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-zinc-900 dark:text-white">
                    {m.full_name}
                    {m.id === me.id && <span className="ml-1.5 text-xs font-normal text-zinc-400">(tu)</span>}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {m.role !== 'student' && (
                      <Badge className="bg-brand-100 text-brand-800 dark:bg-brand-500/15 dark:text-brand-300">{ROLE_LABELS[m.role]}</Badge>
                    )}
                    <ExtraRoleBadges roles={extraRoles?.get(m.id)} />
                    {moderator && m.avatar_blocked && (
                      <Badge className="bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" icon={<Ban className="size-3" />}>Foto bloccata</Badge>
                    )}
                  </div>
                  {canModerate(m) && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {m.avatar_path && (
                        <Button size="sm" variant="ghost" className="-ml-2 h-7 text-red-600" icon={<ImageOff className="size-3.5" />}
                          disabled={busy === m.id} onClick={() => { setBlock(false); setTarget(m); }}>
                          Rimuovi foto
                        </Button>
                      )}
                      {m.avatar_blocked && (
                        <Button size="sm" variant="ghost" className="-ml-2 h-7" icon={<RotateCcw className="size-3.5" />}
                          loading={busy === m.id} onClick={() => unblock(m)}>
                          Consenti foto
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={target !== null}
        onClose={() => { setTarget(null); setBlock(false); }}
        onConfirm={confirmRemove}
        loading={target !== null && busy === target.id}
        danger
        title="Rimuovere la foto profilo?"
        confirmLabel="Rimuovi"
        message={
          <div className="space-y-3">
            <p>La foto di <strong>{target?.full_name}</strong> verrà eliminata. L'operazione viene registrata nel registro attività.</p>
            <Checkbox checked={block} onChange={setBlock} label="Impedisci anche di caricarne una nuova" />
          </div>
        }
      />
    </div>
  );
}
