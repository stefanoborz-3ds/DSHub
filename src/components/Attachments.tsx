import { useState } from 'react';
import { Paperclip, Plus } from 'lucide-react';
import { useAttachments, type FileParent } from '@/api/files';
import type { ClassFile } from '@/types/db';
import { Card, CardBody, CardHeader } from './ui/Card';
import { Button } from './ui/Button';
import { SkeletonList } from './ui/Feedback';
import { FileRow } from './FileRow';
import { FilePreviewModal } from './FilePreviewModal';
import { FileUploadModal } from './FileUploadModal';

/** Allegati di un compito, evento o comunicazione. */
export function Attachments({ parent, canManage, subjectId }: { parent: FileParent; canManage: boolean; subjectId?: string | null }) {
  const { data: files, isPending } = useAttachments(parent);
  const [preview, setPreview] = useState<ClassFile | null>(null);
  const [upload, setUpload] = useState(false);

  if (!isPending && (files?.length ?? 0) === 0 && !canManage) return null;

  return (
    <Card>
      <CardHeader
        title="Allegati"
        icon={<Paperclip className="size-4" />}
        action={
          canManage && (
            <Button variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={() => setUpload(true)}>
              Aggiungi
            </Button>
          )
        }
      />
      <CardBody>
        {isPending ? (
          <SkeletonList rows={1} />
        ) : files && files.length > 0 ? (
          <ul className="-my-3 divide-y divide-zinc-100 dark:divide-zinc-800">
            {files.map((f) => (
              <FileRow key={f.id} file={f} canDelete={canManage} onPreview={setPreview} compact />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">Nessun allegato.</p>
        )}
      </CardBody>
      <FilePreviewModal file={preview} onClose={() => setPreview(null)} />
      {canManage && <FileUploadModal open={upload} onClose={() => setUpload(false)} parent={parent} defaultSubjectId={subjectId ?? null} />}
    </Card>
  );
}
