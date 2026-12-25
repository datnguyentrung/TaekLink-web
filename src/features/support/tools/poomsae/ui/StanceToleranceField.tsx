import styles from './styles/prompt.module.scss';

export function StanceToleranceField({
  value,
  onChange,
}: {
  value: number;
  onChange: (pct: number) => void;
}) {
  return (
    <label className={styles.form}>
      <span>Độ sai số chấm tấn ({value}%)</span>
      <input
        type="range"
        min={0}
        max={50}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Độ sai số chấm tấn theo phần trăm"
      />
      <small>
        {value === 0
          ? 'Chuẩn danh định: ±0,05L · ±5° · ±5% · gót 0,03L.'
          : `Tự động mở rộng biên độ ST01–ST11 theo ${value}% (mặc định 15%).`}
      </small>
    </label>
  );
}
