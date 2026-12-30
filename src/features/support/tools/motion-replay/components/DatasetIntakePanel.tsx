import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileArchive,
  FileSpreadsheet,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import {
  CSV_ROLE_LABELS,
  CSV_ROLE_ORDER,
  type CsvFileRole,
  type FileSlotState,
} from '../types';
import styles from '../styles/motionReplay.module.scss';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface DatasetIntakePanelProps {
  slots: Record<CsvFileRole, FileSlotState>;
  compact?: boolean;
  isParsing: boolean;
  globalError: string | null;
  intakeNotice: string | null;
  onFiles: (files: FileList | File[], explicitRole?: CsvFileRole) => Promise<void>;
  onRemoveFile: (role: CsvFileRole) => void;
  onClearAll: () => void;
  onRetryParse?: () => Promise<void> | void;
}

export function DatasetIntakePanel({
  slots,
  compact = false,
  isParsing,
  globalError,
  intakeNotice,
  onFiles,
  onRemoveFile,
  onClearAll,
  onRetryParse,
}: DatasetIntakePanelProps) {
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const slotInputRefs = useRef<Record<CsvFileRole, HTMLInputElement | null>>({
    dataset_frames: null,
    pose_landmarks: null,
    hand_landmarks: null,
  });
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void onFiles(e.dataTransfer.files);
    }
  };

  const handleBulkChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void onFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleSlotChange = (role: CsvFileRole) => (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void onFiles(e.target.files, role);
    }
    e.target.value = '';
  };

  const hasAnyFile = CSV_ROLE_ORDER.some((r) => slots[r].status !== 'empty');
  const canProceed =
    slots.dataset_frames.status === 'ready' && slots.pose_landmarks.status === 'ready';

  const renderSlotCard = (role: CsvFileRole) => {
    const slot = slots[role];
    const meta = CSV_ROLE_LABELS[role];
    const isReady = slot.status === 'ready';
    const isError = slot.status === 'error';

    return (
      <div
        key={role}
        className={`${styles.slotCard} ${isReady ? styles.slotReady : ''} ${isError ? styles.slotError : ''}`}
        data-testid={`slot-${role}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void onFiles(e.dataTransfer.files, role);
          }
        }}
      >
        <input
          ref={(el) => {
            slotInputRefs.current[role] = el;
          }}
          type="file"
          accept=".csv,text/csv"
          className={styles.srOnlyInput}
          onChange={handleSlotChange(role)}
          data-testid={`input-${role}`}
          aria-label={`Chọn file ${meta.filename}`}
        />
        <div className={styles.slotHeader}>
          <span className={styles.slotIcon} aria-hidden="true">
            {isReady ? (
              <CheckCircle2 size={16} />
            ) : isError ? (
              <AlertCircle size={16} />
            ) : (
              <FileSpreadsheet size={16} />
            )}
          </span>
          <div className={styles.slotTitles}>
            <span className={styles.slotName}>{meta.filename}</span>
            <span className={styles.slotSub}>
              {meta.required ? 'Bắt buộc' : 'Tùy chọn'}
              {slot.source === 'zip' ? ' · từ ZIP' : ''}
            </span>
          </div>
          <div className={styles.slotActions}>
            <button
              type="button"
              className={styles.iconActionBtn}
              onClick={() => slotInputRefs.current[role]?.click()}
              title={isReady ? `Thay thế ${meta.filename}` : `Chọn ${meta.filename}`}
              aria-label={isReady ? `Thay thế ${meta.filename}` : `Chọn ${meta.filename}`}
              data-testid={`replace-${role}`}
            >
              {isReady ? <RefreshCw size={14} /> : <Upload size={14} />}
            </button>
            {slot.status !== 'empty' ? (
              <button
                type="button"
                className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                onClick={() => onRemoveFile(role)}
                title={`Xóa ${meta.filename}`}
                aria-label={`Xóa ${meta.filename}`}
                data-testid={`remove-${role}`}
              >
                <Trash2 size={14} />
              </button>
            ) : null}
          </div>
        </div>
        <div className={styles.slotMeta}>
          {isReady ? (
            <>
              <span className={styles.slotFileName} title={slot.fileName ?? ''}>
                {slot.fileName}
              </span>
              <span className={styles.slotStats}>
                {slot.rowCount.toLocaleString('vi-VN')} dòng · {formatBytes(slot.byteSize)}
              </span>
            </>
          ) : isError ? (
            <span className={styles.slotErrorText}>{slot.errorMessage}</span>
          ) : (
            <span className={styles.slotHint}>{meta.hint}</span>
          )}
        </div>
      </div>
    );
  };

  const renderCompactPill = (role: CsvFileRole) => {
    const slot = slots[role];
    const meta = CSV_ROLE_LABELS[role];
    const isReady = slot.status === 'ready';
    const isError = slot.status === 'error';
    const shortCount =
      slot.rowCount >= 1000
        ? `${(slot.rowCount / 1000).toFixed(1)}k`
        : `${slot.rowCount}`;
    const tooltip = isReady
      ? `${slot.fileName} · ${slot.rowCount.toLocaleString('vi-VN')} dòng · ${formatBytes(slot.byteSize)}`
      : isError
        ? slot.errorMessage ?? 'Lỗi file'
        : `${meta.filename} (${meta.required ? 'Bắt buộc' : 'Tùy chọn'})`;

    return (
      <div
        key={role}
        className={`${styles.compactPill} ${isReady ? styles.slotReady : ''} ${isError ? styles.slotError : ''}`}
        data-testid={`slot-${role}`}
        title={tooltip}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void onFiles(e.dataTransfer.files, role);
          }
        }}
      >
        <input
          ref={(el) => {
            slotInputRefs.current[role] = el;
          }}
          type="file"
          accept=".csv,text/csv"
          className={styles.srOnlyInput}
          onChange={handleSlotChange(role)}
          data-testid={`input-${role}`}
          aria-label={`Chọn file ${meta.filename}`}
        />
        <span className={styles.slotIcon} aria-hidden="true">
          {isReady ? (
            <CheckCircle2 size={13} />
          ) : isError ? (
            <AlertCircle size={13} />
          ) : (
            <FileSpreadsheet size={13} />
          )}
        </span>
        <span className={styles.compactPillName}>{meta.filename}</span>
        {isReady ? <span className={styles.compactPillCount}>{shortCount}</span> : null}
        <button
          type="button"
          className={styles.compactIconBtn}
          onClick={() => slotInputRefs.current[role]?.click()}
          title={isReady ? `Thay thế ${meta.filename}` : `Chọn ${meta.filename}`}
          aria-label={isReady ? `Thay thế ${meta.filename}` : `Chọn ${meta.filename}`}
          data-testid={`replace-${role}`}
        >
          {isReady ? <RefreshCw size={12} /> : <Upload size={12} />}
        </button>
        {slot.status !== 'empty' ? (
          <button
            type="button"
            className={`${styles.compactIconBtn} ${styles.iconActionDanger}`}
            onClick={() => onRemoveFile(role)}
            title={`Xóa ${meta.filename}`}
            aria-label={`Xóa ${meta.filename}`}
            data-testid={`remove-${role}`}
          >
            <Trash2 size={12} />
          </button>
        ) : null}
      </div>
    );
  };

  if (compact) {
    return (
      <section className={styles.compactIntake} aria-label="Trạng thái file dataset" data-testid="compact-intake-bar">
        <input
          ref={bulkInputRef}
          type="file"
          accept=".zip,.csv,application/zip,text/csv"
          multiple
          className={styles.srOnlyInput}
          onChange={handleBulkChange}
          data-testid="bulk-file-input"
          aria-label="Chọn file ZIP hoặc nhiều file CSV"
        />
        <div className={styles.compactSlots}>
          {CSV_ROLE_ORDER.map(renderCompactPill)}
        </div>
        <div className={styles.compactActions}>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FileArchive size={13} />}
            onClick={() => bulkInputRef.current?.click()}
            data-testid="upload-new-btn"
          >
            Nạp ZIP / CSV
          </Button>
          {hasAnyFile ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 size={13} />}
              onClick={onClearAll}
              data-testid="clear-all-btn"
            >
              Xóa
            </Button>
          ) : null}
        </div>
        {globalError ? (
          <p className={styles.errorBanner} role="alert">
            {globalError}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className={styles.intakeShell} aria-label="Nhập dữ liệu dataset khung xương">
      <div
        className={`${styles.dropzone} ${dragging ? styles.dropzoneDragging : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        data-testid="motion-replay-dropzone"
      >
        <input
          ref={bulkInputRef}
          type="file"
          accept=".zip,.csv,application/zip,text/csv"
          multiple
          className={styles.srOnlyInput}
          onChange={handleBulkChange}
          data-testid="bulk-file-input"
          aria-label="Chọn file ZIP hoặc nhiều file CSV"
        />
        <div className={styles.dropzoneIcon} aria-hidden="true">
          {isParsing ? <Spinner size={24} /> : <FileArchive size={26} />}
        </div>
        <h2 className={styles.dropzoneTitle}>
          {isParsing ? 'Đang xử lý dataset bằng Web Worker...' : 'Kéo thả ZIP hoặc các file CSV'}
        </h2>
        <p className={styles.dropzoneDesc}>
          Hỗ trợ 1 file ZIP chứa bộ CSV, chọn đồng thời 3 file CSV theo thứ tự bất kỳ, hoặc nạp từng file riêng bên dưới.
          Trình phát tự khởi tạo ngay khi đủ dữ liệu — hoàn toàn cục bộ trên trình duyệt.
        </p>
        <div className={styles.dropzoneButtons}>
          {canProceed && onRetryParse ? (
            <Button
              variant="primary"
              size="lg"
              leftIcon={<Play size={16} />}
              onClick={() => void onRetryParse()}
              disabled={isParsing}
              data-testid="proceed-parse-btn"
            >
              Tiếp tục mở trình phát
            </Button>
          ) : null}
          <Button
            variant={canProceed && onRetryParse ? 'secondary' : 'primary'}
            size="lg"
            leftIcon={<Upload size={16} />}
            onClick={() => bulkInputRef.current?.click()}
            disabled={isParsing}
            data-testid="choose-files-btn"
          >
            Chọn ZIP hoặc CSV
          </Button>
          {hasAnyFile ? (
            <Button
              variant="ghost"
              size="md"
              leftIcon={<Trash2 size={15} />}
              onClick={onClearAll}
              data-testid="clear-all-btn"
            >
              Xóa hết
            </Button>
          ) : null}
        </div>
      </div>

      {globalError ? (
        <p className={styles.errorBanner} role="alert" data-testid="intake-error">
          {globalError}
        </p>
      ) : null}
      {intakeNotice ? (
        <p className={styles.noticeBanner} data-testid="intake-notice">
          {intakeNotice}
        </p>
      ) : null}

      <div className={styles.slotGrid}>
        {CSV_ROLE_ORDER.map(renderSlotCard)}
      </div>
    </section>
  );
}
