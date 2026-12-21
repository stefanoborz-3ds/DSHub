import { FeedbackBoard } from '@/components/feedback/FeedbackBoard';
import { PageHeader } from '@/components/ui/PageHeader';

export default function ReportsPage() {
  return (
    <div className="animate-fade-in">
      <PageHeader title="Segnalazioni" />
      <div className="max-w-3xl">
        <FeedbackBoard kind="report" />
      </div>
    </div>
  );
}
