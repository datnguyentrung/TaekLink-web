import clsx from 'clsx';
import type { Mode } from './overlay-renderer';
import controls from './styles/controls.module.scss';

const MODES: { key: Mode; label: string }[] = [
  { key: 'off', label: 'Tắt' },
  { key: 'subtle', label: 'Tinh gọn' },
  { key: 'detailed', label: 'Chi tiết' },
];

/** How much analysis is drawn over the picture. */
export function ViewModes({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className={clsx(controls.segmented, controls.onArena)} role="group" aria-label="Mức hiển thị phân tích">
      {MODES.map((m) => (
        <button key={m.key} type="button" aria-pressed={value === m.key} onClick={() => onChange(m.key)}>
          {m.label}
        </button>
      ))}
    </div>
  );
}
