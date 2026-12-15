import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Feedback';

export default function NotFoundPage() {
  return (
    <EmptyState
      className="py-24"
      icon={<Compass className="size-6" />}
      title="Pagina non trovata"
      description="Il collegamento potrebbe essere errato oppure il contenuto è stato eliminato."
      action={<ButtonLink to="/">Torna alla dashboard</ButtonLink>}
    />
  );
}
