import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Camera, Upload } from 'lucide-react';
import { FramingFigure } from './FramingFigure';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from './styles/prompt.module.scss';

const ACCEPT = 'video/mp4,video/webm,video/quicktime,video/*';

interface PromptProps {
  disabled: boolean;
  /** Why the previous run failed, with the way out. */
  error: string | null;
  onDismissError: () => void;
  /** Extra controls above the main button. */
  options?: ReactNode;
}

function ErrorNote({ error, onDismissError }: Pick<PromptProps, 'error' | 'onDismissError'>) {
  if (!error) return null;
  return (
    <div className={styles.error} role="alert">
      <span>{error}</span>
      <button type="button" onClick={onDismissError}>
        Bỏ qua
      </button>
    </div>
  );
}

export function UploadPrompt({ onPick, disabled, options, ...rest }: PromptProps & { onPick: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={styles.prompt}
      data-drag={drag || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f && !disabled) onPick(f);
      }}
    >
      <FramingFigure />
      <ErrorNote {...rest} />
      <h2>{drag ? 'Thả video để chấm điểm' : 'Chấm bài quyền từ video'}</h2>
      <p>Kéo thả hoặc chọn video quay toàn thân. Video không tải lên máy chủ. Khi chấm theo bài Taegeuk, chỉ tọa độ khung xương được gửi đi để nhận diện động tác.</p>
      {options}
      <button type="button" className={controls.primary} disabled={disabled} onClick={() => inputRef.current?.click()}>
        <Upload size={17} aria-hidden="true" /> Chọn video
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onPick(f);
        }}
      />
    </div>
  );
}

export function LivePrompt({ onOpen, disabled, options, ...rest }: PromptProps & { onOpen: () => void }) {
  return (
    <div className={styles.prompt}>
      <FramingFigure />
      <ErrorNote {...rest} />
      <h2>Chấm điểm qua camera</h2>
      <p>Đứng cách camera khoảng 2–3 m, thấy rõ từ đầu đến chân. Khung xương có thể hiện trễ hơn hình, nhưng không khung hình nào bị bỏ.</p>
      {options}
      <button type="button" className={controls.primary} disabled={disabled} onClick={onOpen}>
        <Camera size={17} aria-hidden="true" /> Mở camera
      </button>
    </div>
  );
}
