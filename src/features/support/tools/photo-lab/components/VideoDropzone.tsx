import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileVideo, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import styles from '../styles/photoLab.module.scss';

interface VideoDropzoneProps {
  onSelectFile: (file: File) => void;
  errorMessage?: string | null;
}

export function VideoDropzone({ onSelectFile, errorMessage }: VideoDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name)) {
      setLocalError('Tệp vừa chọn không phải định dạng video hợp lệ (MP4, MOV, WebM...).');
      return;
    }
    setLocalError(null);
    onSelectFile(file);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    handleFile(event.dataTransfer.files?.[0]);
  };

  const activeError = localError || errorMessage;

  return (
    <section className={styles.dropzoneShell} aria-label="Tải video đầu vào">
      <div
        className={`${styles.dropzoneCard} ${dragging ? styles.dropzoneDragging : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className={styles.dropzoneIcon} aria-hidden="true">
          <FileVideo size={28} />
        </div>
        <h2 className={styles.dropzoneTitle}>Tải lên 1 video để cắt và xuất dữ liệu Pose</h2>
        <p className={styles.dropzoneDesc}>
          Kéo thả tệp video vào đây hoặc chọn từ máy. Sau khi tải, bạn đặt dấu cắt để tách thành nhiều đoạn video rồi
          phân tích 33 điểm mốc cơ thể.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          className={styles.srOnlyInput}
          onChange={handleInputChange}
          aria-label="Chọn tệp video"
          data-testid="video-file-input"
        />

        <div className={styles.dropzoneActions}>
          <Button
            variant="primary"
            size="lg"
            leftIcon={<Upload size={17} aria-hidden="true" />}
            onClick={() => inputRef.current?.click()}
            data-testid="choose-video-btn"
          >
            Chọn video từ máy
          </Button>
        </div>

        {activeError ? (
          <p className={styles.errorBanner} role="alert">
            {activeError}
          </p>
        ) : null}

        <dl className={styles.outputSummary}>
          <div className={styles.outputSummaryItem}>
            <dt>dataset_frames.csv</dt>
            <dd>19 cột định danh khung hình; để trống các cột stance, arm, kick.</dd>
          </div>
          <div className={styles.outputSummaryItem}>
            <dt>pose_landmarks.csv</dt>
            <dd>33 điểm Pose mỗi khung hình (9 cột); bỏ qua Hand Landmark.</dd>
          </div>
          <div className={styles.outputSummaryItem}>
            <dt>ID duy nhất toàn cục</dt>
            <dd>Tạo mã ngắn gọn, chống trùng lặp giữa nhiều máy và trình duyệt.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
