import { Zap } from 'lucide-react';
import styles from './styles/gpu.module.scss';

interface Props {
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}

export function GpuSwitch({ checked, disabled, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Tăng tốc bằng GPU"
      className={styles.switch}
      disabled={disabled}
      title={disabled ? 'Không đổi được khi đang chấm' : checked ? 'Đang dùng GPU. Tắt để chạy bằng CPU (chậm hơn).' : 'Đang dùng CPU. Bật để xử lý bằng GPU.'}
      onClick={() => onChange(!checked)}
    >
      <Zap size={15} aria-hidden="true" />
      <span>GPU</span>
      <i aria-hidden="true" />
      <b>{checked ? 'Bật' : 'Tắt'}</b>
    </button>
  );
}
