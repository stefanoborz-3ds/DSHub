import { BookOpen, File, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, Presentation } from 'lucide-react';
import { cn } from '@/lib/cn';

export function FileIcon({ mime, className }: { mime: string; className?: string }) {
  let Icon = File;
  let tone = 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800';
  if (mime === 'application/pdf') {
    Icon = FileText;
    tone = 'bg-red-50 text-red-600 dark:bg-red-500/10';
  } else if (mime === 'application/epub+zip') {
    Icon = BookOpen;
    tone = 'bg-amber-50 text-amber-700 dark:bg-amber-500/10';
  } else if (mime.startsWith('image/')) {
    Icon = FileImage;
    tone = 'bg-sky-50 text-sky-600 dark:bg-sky-500/10';
  } else if (mime.includes('sheet') || mime.includes('excel') || mime === 'text/csv') {
    Icon = FileSpreadsheet;
    tone = 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10';
  } else if (mime.includes('presentation') || mime.includes('powerpoint')) {
    Icon = Presentation;
    tone = 'bg-orange-50 text-orange-600 dark:bg-orange-500/10';
  } else if (mime.includes('word') || mime.includes('text') || mime.includes('rtf')) {
    Icon = FileText;
    tone = 'bg-blue-50 text-blue-600 dark:bg-blue-500/10';
  } else if (mime.includes('zip')) {
    Icon = FileArchive;
  } else if (mime.startsWith('audio/')) {
    Icon = FileAudio;
    tone = 'bg-violet-50 text-violet-600 dark:bg-violet-500/10';
  }
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone, className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}
