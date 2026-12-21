import { EXTRA_ROLE_LABELS, EXTRA_ROLE_STYLES, EXTRA_ROLES } from '@/lib/permissions';
import type { ExtraRole } from '@/types/db';
import { Badge } from './ui/Badge';

export function ExtraRoleBadges({ roles }: { roles: ExtraRole[] | undefined }) {
  if (!roles?.length) return null;
  return (
    <>
      {EXTRA_ROLES.filter((r) => roles.includes(r)).map((r) => (
        <Badge key={r} className={EXTRA_ROLE_STYLES[r]}>{EXTRA_ROLE_LABELS[r]}</Badge>
      ))}
    </>
  );
}
