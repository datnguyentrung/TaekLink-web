import { Zap } from 'lucide-react';
import styles from './styles/gpuSwitch.module.scss';

interface Props {
  checked: boolean;
  /** Why the GPU cannot be used; the switch then reads as off whatever the preference. */
  missing: string | null;
  disabled: boolean;
  onChange: (next: boolean) => void;
}

export function GpuSwitch({ checked, missing, disabled, onChange }: Props) {
  const on = checked && !missing;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Tăng tốc bằng GPU"
      className={styles.switch}
      disabled={disabled}
      title={disabled ? 'Không đổi được khi đang chấm' : missing ? `${missing} Bấm để thử lại.` : on ? 'Đang dùng GPU. Tắt để chạy bằng CPU (chậm hơn).' : 'Đang dùng CPU. Bật để xử lý bằng GPU.'}
      onClick={() => onChange(!on)}
    >
      <Zap size={15} aria-hidden="true" />
      <span>GPU</span>
      <i aria-hidden="true" />
      <b>{missing ? 'Không có' : on ? 'Bật' : 'Tắt'}</b>
    </button>
  );
}
