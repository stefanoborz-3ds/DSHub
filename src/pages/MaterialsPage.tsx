import { useMemo, useState } from 'react';
import { FolderOpen, Search, Upload } from 'lucide-react';
import { useFiles } from '@/api/files';
import { useSubjects } from '@/api/subjects';
import { useProfile } from '@/hooks/useAuth';
import { useHasExtraRole } from '@/api/extraRoles';
import { can } from '@/lib/permissions';
import { FILE_CATEGORY_LABELS } from '@/lib/categories';
import type { ClassFile, FileCategory } from '@/types/db';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { EmptyState, ErrorState, SkeletonList } from '@/components/ui/Feedback';
import { FileRow } from '@/components/FileRow';
import { FilePreviewModal } from '@/components/FilePreviewModal';
import { FileUploadModal } from '@/components/FileUploadModal';

type Sort = 'newest' | 'oldest' | 'name';

export default function MaterialsPage() {
  const profile = useProfile();
  const canManage = can(profile, 'content.manage');
  const isMaterialModerator = useHasExtraRole(profile.id, 'material_moderator');
  const { data, isPending, error, refetch } = useFiles();
  const { data: subjects = [] } = useSubjects();
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<FileCategory | ''>('');
  const [sort, setSort] = useState<Sort>('newest');
  const [preview, setPreview] = useState<ClassFile | null>(null);
  const [upload, setUpload] = useState(false);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = (data ?? []).filter(
      (f) =>
        (!needle || f.name.toLowerCase().includes(needle) || f.description.toLowerCase().includes(needle)) &&
        (!subject || f.subject_id === subject) &&
        (!category || f.category === category),
    );
    return filtered.sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name, 'it') : sort === 'oldest' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at),
    );
  }, [data, q, subject, category, sort]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Materiali"
        description="Appunti, esercizi e documenti condivisi da tutta la classe. I link di download sono temporanei e riservati alla classe."
        actions={<Button icon={<Upload className="size-4" />} onClick={() => setUpload(true)}>Carica file</Button>}
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="relative">
          <span className="sr-only">Cerca nei materiali</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input type="search" placeholder="Cerca per nome o descrizione" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select aria-label="Materia" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">Tutte le materie</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </Select>
        <Select aria-label="Categoria" value={category} onChange={(e) => setCategory(e.target.value as FileCategory | '')}>
          <option value="">Tutte le categorie</option>
          {Object.entries(FILE_CATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
        <Select aria-label="Ordinamento" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="newest">Più recenti</option>
          <option value="oldest">Meno recenti</option>
          <option value="name">Nome (A-Z)</option>
        </Select>
      </div>
      <Card className="px-4 py-1">
        {isPending ? (
          <SkeletonList rows={5} className="py-4" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="size-5" />}
            title={data?.length ? 'Nessun file corrisponde ai filtri' : 'Ancora nessun materiale'}
            description={!data?.length ? 'Carica il primo appunto per la classe.' : undefined}
          />
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {list.map((f) => (
              <FileRow key={f.id} file={f} canDelete={canManage || isMaterialModerator || f.uploaded_by === profile.id} onPreview={setPreview} />
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-zinc-500">{list.length} file</p>
      <FilePreviewModal file={preview} onClose={() => setPreview(null)} />
      <FileUploadModal open={upload} onClose={() => setUpload(false)} />
    </div>
  );
}
