import { useSubjects } from '@/api/subjects';
import { Select } from '../ui/Field';

export function SubjectSelect({
  value,
  onChange,
  ...rest
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const { data: subjects = [] } = useSubjects();
  return (
    <Select {...rest} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Nessuna materia</option>
      {subjects
        .filter((s) => !s.archived || s.id === value)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
    </Select>
  );
}
