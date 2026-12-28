import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  POOMSAE_TEMPLATES_HEADER,
  parseTemplatesCsv,
  type ImportMode,
} from '../core/template-store';
import type { PoomsaeTemplateRow } from '../types';
import styles from '../styles/poomsaeTemplates.module.scss';

interface CsvImportModalProps {
  open: boolean;
  filePath: string;
  onClose: () => void;
  onConfirmImport: (rows: PoomsaeTemplateRow[], mode: ImportMode, autoSave: boolean) => Promise<void>;
}

export function CsvImportModal({ open, filePath, onClose, onConfirmImport }: CsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [autoSave, setAutoSave] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open, submitting]);

  const parsed = useMemo(() => {
    if (!csvText.trim()) {
      return { rows: [] as PoomsaeTemplateRow[], errors: [] as string[] };
    }
    return parseTemplatesCsv(csvText);
  }, [csvText]);

  const poomsaeIds = useMemo(
    () => Array.from(new Set(parsed.rows.map((r) => r.poomsae_id))),
    [parsed.rows],
  );

  if (!open) return null;

  const readCsvFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void readCsvFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void readCsvFile(event.dataTransfer.files?.[0]);
  };

  const canImport = parsed.rows.length > 0 && parsed.errors.length === 0 && !submitting;

  const handleSubmit = async () => {
    if (!canImport) return;
    setSubmitting(true);
    try {
      await onConfirmImport(parsed.rows, mode, autoSave);
      setCsvText('');
      setFileName(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={styles.importOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className={styles.importModal}>
        <div className={styles.importModalHeader}>
          <div>
            <h2 id="csv-import-title" className={styles.panelTitle}>
              Nhập file CSV bài quyền
            </h2>
            <p className={styles.subtitle}>
              Hỗ trợ file <code>.csv</code> chuẩn 9 cột (kể cả UTF-8 BOM hoặc dấu <code>;</code> từ Excel).
            </p>
          </div>
          <button
            type="button"
            className={styles.iconActionBtn}
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng hộp thoại nhập CSV"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div
          className={`${styles.importDropzone} ${dragging ? styles.importDropzoneDragging : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={handleDrop}
        >
          <FileSpreadsheet size={22} className={styles.importDropIcon} aria-hidden="true" />
          <div className={styles.importDropText}>
            <strong>{fileName ? `Đã chọn: ${fileName}` : 'Kéo thả file .csv vào đây'}</strong>
            <span>Hoặc chọn file từ máy tính để xem trước trước khi nhập</span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className={styles.srOnlyInput}
            onChange={handleFileChange}
            aria-label="Chọn file CSV từ máy"
            data-testid="csv-modal-file-input"
          />
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Upload size={14} aria-hidden="true" />}
            onClick={() => fileInputRef.current?.click()}
            disabled={submitting}
          >
            Chọn file .csv
          </Button>
        </div>

        <label className={styles.filterSelectField}>
          <span>Hoặc dán trực tiếp nội dung CSV</span>
          <textarea
            className={styles.importTextarea}
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            disabled={submitting}
            placeholder={`${POOMSAE_TEMPLATES_HEADER}\nTAEGEUK_2,1,AP_SEOGI,LEFT,ARAE_MAKKI,LEFT,NONE,NONE,LEFT`}
          />
        </label>

        {csvText.trim() ? (
          <div className={parsed.errors.length > 0 ? styles.importPreviewError : styles.importPreviewOk}>
            {parsed.errors.length > 0 ? (
              <>
                <strong>Phát hiện {parsed.errors.length} lỗi định dạng:</strong>
                <ul>
                  {parsed.errors.slice(0, 5).map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </>
            ) : (
              <span>
                Hợp lệ: <strong>{parsed.rows.length}</strong> nhịp động tác thuộc{' '}
                <strong>{poomsaeIds.length}</strong> bài quyền ({poomsaeIds.join(', ')}).
              </span>
            )}
          </div>
        ) : null}

        <fieldset className={styles.importModes}>
          <legend>Chế độ nhập</legend>
          <label>
            <input
              type="radio"
              name="csv-import-mode"
              checked={mode === 'merge'}
              onChange={() => setMode('merge')}
              disabled={submitting}
            />
            <span>Gộp / cập nhật vào bảng hiện tại (giữ các bài khác, ghi đè nếu trùng khóa)</span>
          </label>
          <label>
            <input
              type="radio"
              name="csv-import-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
              disabled={submitting}
            />
            <span>Thay thế toàn bộ bảng hiện tại bằng file CSV này</span>
          </label>
        </fieldset>

        <label className={styles.importAutoSave}>
          <input
            type="checkbox"
            checked={autoSave}
            onChange={(e) => setAutoSave(e.target.checked)}
            disabled={submitting}
          />
          <span>
            Tự động lưu ngay vào <code>{filePath}</code>
          </span>
        </label>

        <div className={styles.importModalFooter}>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleSubmit()}
            disabled={!canImport}
            data-testid="confirm-csv-import-btn"
          >
            {submitting ? 'Đang nhập...' : `Nhập ${parsed.rows.length} dòng`}
          </Button>
        </div>
      </div>
    </div>
  );
}
