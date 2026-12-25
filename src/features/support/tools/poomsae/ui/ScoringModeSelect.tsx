import styles from './styles/prompt.module.scss';

export type ScoringViewMode = 'front' | 'left' | 'right';

export function ScoringModeSelect({
  value,
  onChange,
}: {
  value: ScoringViewMode;
  onChange: (mode: ScoringViewMode) => void;
}) {
  return (
    <label className={styles.form}>
      <span>Chế độ chấm</span>
      <select value={value} onChange={(e) => onChange(e.target.value as ScoringViewMode)}>
        <option value="front">Chính diện</option>
        <option value="left">Trái</option>
        <option value="right">Phải</option>
      </select>
      <small>
        {value === 'front'
          ? 'Đang ở chế độ chính diện (mặc định).'
          : value === 'left'
            ? 'Góc quay từ bên trái võ sinh.'
            : 'Góc quay từ bên phải võ sinh.'}
      </small>
    </label>
  );
}
