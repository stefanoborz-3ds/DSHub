import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Field, Input, Switch } from '../ui/Field';
import { ConfirmDialog } from '../ui/Modal';

describe('componenti UI', () => {
  it('Field collega etichetta ed errore al controllo (accessibilità)', () => {
    render(<Field label="Titolo" error="Obbligatorio">{(p) => <Input {...p} />}</Field>);
    const input = screen.getByLabelText('Titolo');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Obbligatorio')).toBeInTheDocument();
  });

  it('Switch espone lo stato e lo cambia', () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} label="Push" />);
    const sw = screen.getByRole('switch', { name: 'Push' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('ConfirmDialog chiama conferma e annulla', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog open title="Eliminare?" message="Sicuro?" confirmLabel="Elimina" onConfirm={onConfirm} onClose={onClose} danger />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina' }));
    expect(onConfirm).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(onClose).toHaveBeenCalled();
  });
});
