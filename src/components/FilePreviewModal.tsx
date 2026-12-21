import { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { signedUrl } from '@/api/files';
import { isPreviewable } from '@/lib/files';
import type { ClassFile } from '@/types/db';
import { Modal } from './ui/Modal';
import { Button, buttonClasses } from './ui/Button';
import { ErrorState, Spinner } from './ui/Feedback';
import { EpubReader } from './EpubReader';

/** Anteprima di PDF e immagini tramite URL firmato a breve scadenza; lettore integrato per gli EPUB. */
export function FilePreviewModal({ file, onClose }: { file: ClassFile | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setUrl(null);
    setError(null);
    if (!file) return;
    let cancelled = false;
    signedUrl(file, false)
      .then((u) => !cancelled && setUrl(u))
      .catch((e) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [file]);

  const kind = file ? isPreviewable(file.mime_type) : null;

  return (
    <Modal
      open={Boolean(file)}
      onClose={onClose}
      title={file?.name ?? ''}
      size="xl"
      footer={
        file && (
          <>
            {url && (
              <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary')}>
                <ExternalLink className="size-4" /> Apri in una nuova scheda
              </a>
            )}
            <Button
              icon={<Download className="size-4" />}
              onClick={async () => {
                const u = await signedUrl(file, true);
                window.location.href = u;
              }}
            >
              Scarica
            </Button>
          </>
        )
      }
    >
      <div className="flex min-h-[50vh] items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-950">
        {file && kind === 'epub' ? (
          <EpubReader key={file.id} file={file} />
        ) : error ? (
          <ErrorState error={error} />
        ) : !url ? (
          <Spinner />
        ) : kind === 'image' ? (
          <img src={url} alt={file?.name} className="max-h-[70vh] max-w-full rounded-lg object-contain" />
        ) : (
          <iframe src={url} title={file?.name} className="h-[70vh] w-full rounded-lg bg-white" />
        )}
      </div>
    </Modal>
  );
}
