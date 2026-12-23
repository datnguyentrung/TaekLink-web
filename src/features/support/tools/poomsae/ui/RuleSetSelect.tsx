import { allSets, activeSet } from '../storage/rule-sets';
import type { Library } from '../storage/rule-sets';
import styles from './styles/prompt.module.scss';

export function RuleSetSelect({ library, onChange }: { library: Library; onChange: (id: string) => void }) {
  return (
    <label className={styles.form}>
      <span>Bộ thông số chấm</span>
      <select value={activeSet(library).id} onChange={(e) => onChange(e.target.value)}>
        {allSets(library).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}
