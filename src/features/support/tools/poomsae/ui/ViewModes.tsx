import clsx from 'clsx';
import { EyeOff, Gauge, PersonStanding } from 'lucide-react';
import type { Mode } from './overlay-renderer';
import controls from '../../../workbench/styles/controls.module.scss';

const MODES = [
  { key: 'off', label: 'Tắt', Icon: EyeOff },
  { key: 'subtle', label: 'Tinh gọn', Icon: PersonStanding },
  { key: 'detailed', label: 'Chi tiết', Icon: Gauge },
] satisfies { key: Mode; label: string; Icon: typeof EyeOff }[];

/** How much analysis is drawn over the picture. */
export function ViewModes({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className={clsx(controls.segmented, controls.onArena)} role="group" aria-label="Mức hiển thị phân tích">
      {MODES.map((m) => (
        <button key={m.key} type="button" aria-label={m.label} title={m.label} aria-pressed={value === m.key} onClick={() => onChange(m.key)}>
          <m.Icon size={18} className={controls.compactIcon} aria-hidden="true" />
          <span className={controls.label}>{m.label}</span>
        </button>
      ))}
    </div>
  );
}
