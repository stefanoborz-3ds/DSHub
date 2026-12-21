import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setExtraRole, useExtraRoles } from '@/api/extraRoles';
import { useToast } from '@/hooks/useToast';
import { EXTRA_ROLE_DESCRIPTIONS, EXTRA_ROLE_LABELS, EXTRA_ROLES } from '@/lib/permissions';
import type { ExtraRole } from '@/types/db';
import { Button } from './ui/Button';
import { Switch } from './ui/Field';
import { Modal } from './ui/Modal';

export function ExtraRolesModal({ member, onClose }: { member: { id: string; full_name: string } | null; onClose: () => void }) {
  const { data } = useExtraRoles();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<ExtraRole | null>(null);
  const current = (member && data?.get(member.id)) || [];

  async function toggle(role: ExtraRole, granted: boolean) {
    if (!member) return;
    setBusy(role);
    try {
      await setExtraRole(member.id, role, granted);
      await qc.invalidateQueries({ queryKey: ['extra-roles'] });
      toast.success(granted ? `Ruolo assegnato: ${EXTRA_ROLE_LABELS[role]}` : `Ruolo revocato: ${EXTRA_ROLE_LABELS[role]}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open={member !== null}
      onClose={onClose}
      title="Ruoli aggiuntivi"
      description={member?.full_name}
      size="sm"
      busy={busy !== null}
      footer={<Button variant="secondary" onClick={onClose} disabled={busy !== null}>Chiudi</Button>}
    >
      <div className="space-y-4">
        {EXTRA_ROLES.map((role) => (
          <Switch
            key={role}
            checked={current.includes(role)}
            disabled={busy !== null}
            onChange={(v) => toggle(role, v)}
            label={EXTRA_ROLE_LABELS[role]}
            description={EXTRA_ROLE_DESCRIPTIONS[role]}
          />
        ))}
      </div>
    </Modal>
  );
}
