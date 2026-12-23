import { FORMS } from '../core/forms';
import styles from './styles/prompt.module.scss';

export function FormSelect({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  return (
    <label className={styles.form}>
      <span>Bài quyền đang tập</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Tập tự do (không chấm lỗi theo bài)</option>
        {FORMS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <small>Chọn đúng bài để chấm thêm sai tấn, sai động tác, thiếu nhịp, đổi thứ tự.</small>
    </label>
  );
}
