import * as Dialog from '@radix-ui/react-dialog';
import { TriangleAlert } from 'lucide-react';
import type { GpuPrompt } from '../pipeline/session';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from './styles/gpu.module.scss';

interface Props {
  prompt: GpuPrompt | null;
  onAnswer: (useCpu: boolean) => void;
}

const COPY: Record<GpuPrompt['stage'], { note: string; accept: string; decline: string }> = {
  toggle: { note: 'Chuyển sang CPU thì vẫn chấm được, chỉ xử lý chậm hơn.', accept: 'Chuyển sang CPU', decline: 'Để GPU bật' },
  start: { note: 'Bạn có muốn chấm bằng CPU không? Kết quả vẫn đầy đủ, chỉ xử lý chậm hơn.', accept: 'OK, dùng CPU', decline: 'Hủy' },
  run: {
    note: 'Việc chấm đang tạm dừng, các khung hình chưa xử lý vẫn được giữ lại. Chuyển sang CPU để làm tiếp, chậm hơn nhưng không mất khung hình.',
    accept: 'OK, tiếp tục bằng CPU',
    decline: 'Hủy lần chấm này',
  },
};

/** Never switches to the CPU on its own: only an explicit answer closes it (no Escape, no click outside). */
export function GpuDialog({ prompt, onAnswer }: Props) {
  if (!prompt) return null;
  const copy = COPY[prompt.stage];
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.backdrop} />
        <Dialog.Content className={styles.dialog} role="alertdialog" onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
          <TriangleAlert size={30} aria-hidden="true" />
          <Dialog.Title asChild>
            <h2>Không dùng được GPU</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <div className={styles.body}>
              <p>{prompt.reason}</p>
              {prompt.detail && <code>{prompt.detail}</code>}
              <p>{copy.note}</p>
            </div>
          </Dialog.Description>
          <div className={styles.actions}>
            <button type="button" className={controls.primary} onClick={() => onAnswer(true)}>
              {copy.accept}
            </button>
            <button type="button" className={controls.secondary} onClick={() => onAnswer(false)}>
              {copy.decline}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
