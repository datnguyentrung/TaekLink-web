import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FileArchive,
  FileSpreadsheet,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ROUTES } from '@/constants/route.constants';
import {
  createDataset,
  deleteDataset,
  exportMergedDatasetsZip,
  listDatasets,
  updateDataset,
} from '../core/dataset-repository';
import type { DatasetRecord, DatasetSourceType } from '../types';
import styles from '../styles/datasetVault.module.scss';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getNextSuggestedDatasetName(datasets: readonly DatasetRecord[]): string {
  const existingNames = new Set(datasets.map((d) => d.name.trim().toLowerCase()));
  let maxNum = 0;
  for (const ds of datasets) {
    const match = ds.name.trim().match(/^bộ\s*số\s*(\d+)$/i);
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  let candidate = Math.max(maxNum + 1, datasets.length + 1);
  while (existingNames.has(`bộ số ${candidate}`)) {
    candidate++;
  }
  return `Bộ số ${candidate}`;
}

export default function DatasetVaultPage() {
  const zipInputRef = useRef<HTMLInputElement>(null);
  const framesInputRef = useRef<HTMLInputElement>(null);
  const landmarksInputRef = useRef<HTMLInputElement>(null);

  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [rootDir, setRootDir] = useState('data/datasets');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Modal state for Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DatasetRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [inputMode, setInputMode] = useState<DatasetSourceType>('zip');
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [framesFile, setFramesFile] = useState<File | null>(null);
  const [landmarksFile, setLandmarksFile] = useState<File | null>(null);
  const [dragZone, setDragZone] = useState<'zip' | 'frames' | 'landmarks' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const reloadDatasets = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listDatasets();
      setDatasets(data.datasets);
      setRootDir(data.rootDir || 'data/datasets');
      setSelectedIds((prev) => {
        const valid = new Set(data.datasets.map((d) => d.id));
        const next = new Set<string>();
        prev.forEach((id) => {
          if (valid.has(id)) next.add(id);
        });
        return next;
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không thể đọc danh sách dataset local.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadDatasets();
  }, [reloadDatasets]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, submitting]);

  const filteredDatasets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return datasets;
    return datasets.filter(
      (ds) =>
        ds.name.toLowerCase().includes(q) ||
        ds.description.toLowerCase().includes(q) ||
        ds.id.toLowerCase().includes(q),
    );
  }, [datasets, searchQuery]);

  const totals = useMemo(() => {
    let frames = 0;
    let landmarks = 0;
    let bytes = 0;
    for (const ds of datasets) {
      frames += ds.frameCount;
      landmarks += ds.landmarkRowCount;
      bytes += ds.framesBytes + ds.landmarksBytes;
    }
    return { count: datasets.length, frames, landmarks, bytes };
  }, [datasets]);

  const allFilteredSelected =
    filteredDatasets.length > 0 && filteredDatasets.every((ds) => selectedIds.has(ds.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredDatasets.forEach((ds) => next.delete(ds.id));
      } else {
        filteredDatasets.forEach((ds) => next.add(ds.id));
      }
      return next;
    });
  };

  const resetModalFiles = () => {
    setZipFile(null);
    setFramesFile(null);
    setLandmarksFile(null);
    setDragZone(null);
    setFormError(null);
  };

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormName(getNextSuggestedDatasetName(datasets));
    setFormDescription('');
    setInputMode('zip');
    resetModalFiles();
    setModalOpen(true);
  };

  const openEditModal = (record: DatasetRecord) => {
    setEditingRecord(record);
    setFormName(record.name);
    setFormDescription(record.description);
    setInputMode(record.sourceType);
    resetModalFiles();
    setModalOpen(true);
  };

  const handleSubmitModal = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Vui lòng nhập tên bộ dataset.');
      return;
    }

    const wantsReplaceFiles =
      !editingRecord ||
      (inputMode === 'zip' ? Boolean(zipFile) : Boolean(framesFile || landmarksFile));

    if (wantsReplaceFiles) {
      if (inputMode === 'zip' && !zipFile) {
        setFormError('Vui lòng chọn 1 file ZIP chứa dataset_frames.csv và pose_landmarks.csv.');
        return;
      }
      if (inputMode === 'csv' && (!framesFile || !landmarksFile)) {
        setFormError('Bắt buộc phải chọn đủ cả 2 file dataset_frames.csv và pose_landmarks.csv.');
        return;
      }
    }

    setSubmitting(true);
    setFormError(null);
    setActionError(null);

    try {
      if (editingRecord) {
        const updated = await updateDataset({
          id: editingRecord.id,
          name: cleanName,
          description: formDescription.trim(),
          ...(wantsReplaceFiles
            ? {
                sourceType: inputMode,
                zipFile: zipFile ?? undefined,
                framesFile: framesFile ?? undefined,
                landmarksFile: landmarksFile ?? undefined,
              }
            : {}),
        });
        setDatasets((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        setStatusMessage(`Đã cập nhật bộ dataset "${updated.name}".`);
      } else {
        const created = await createDataset({
          name: cleanName,
          description: formDescription.trim(),
          sourceType: inputMode,
          zipFile: zipFile ?? undefined,
          framesFile: framesFile ?? undefined,
          landmarksFile: landmarksFile ?? undefined,
        });
        setDatasets((prev) => [created, ...prev]);
        setStatusMessage(
          `Đã lưu "${created.name}" vào ${created.folder}/ (dataset_frames.csv & pose_landmarks.csv).`,
        );
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu bộ dataset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (record: DatasetRecord) => {
    const ok = window.confirm(
      `Xóa bộ dataset "${record.name}"?\nThư mục ${record.folder}/ và 2 file CSV bên trong sẽ bị xóa khỏi local dự án.`,
    );
    if (!ok) return;

    setActionError(null);
    try {
      await deleteDataset(record.id);
      setDatasets((prev) => prev.filter((d) => d.id !== record.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
      setStatusMessage(`Đã xóa bộ dataset "${record.name}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa bộ dataset.');
    }
  };

  const handleExportIds = async (ids: readonly string[]) => {
    if (ids.length === 0 || exporting) return;
    setExporting(true);
    setActionError(null);
    try {
      const result = await exportMergedDatasetsZip(ids);
      triggerDownload(result.blob, result.filename);
      setStatusMessage(
        `Đã xuất ${result.filename}: tổng hợp ${ids.length} bộ dataset (${result.totalFrames.toLocaleString('vi-VN')} frame, ${result.totalLandmarks.toLocaleString('vi-VN')} dòng landmark).`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xuất file ZIP tổng hợp.');
    } finally {
      setExporting(false);
    }
  };

  const makeDropHandler = (zone: 'zip' | 'frames' | 'landmarks') => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      if (dragZone !== zone) setDragZone(zone);
    },
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault();
      if (e.currentTarget === e.target) setDragZone(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragZone(null);
      const file = e.dataTransfer.files?.[0] ?? null;
      if (!file) return;
      if (zone === 'zip') setZipFile(file);
      else if (zone === 'frames') setFramesFile(file);
      else setLandmarksFile(file);
    },
  });

  return (
    <main className={styles.page} data-testid="dataset-vault-page">
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link to={ROUTES.SUPPORT} className={styles.backLink} aria-label="Quay lại Công cụ hỗ trợ">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Quay lại</span>
          </Link>
          <div>
            <h1 className={styles.title}>Lưu trữ Dataset</h1>
            <p className={styles.subtitle}>
              <FolderOpen size={14} aria-hidden="true" />
              <span>Lưu trực tiếp tại thư mục dự án local: <code>{rootDir}/</code></span>
            </p>
          </div>
        </div>

        <div className={styles.headerActions}>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus size={16} aria-hidden="true" />}
            onClick={openCreateModal}
            data-testid="add-dataset-btn"
          >
            Thêm dataset
          </Button>
        </div>
      </header>

      <section className={styles.summaryStrip} aria-label="Tổng quan kho dataset">
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Bộ dataset</span>
          <strong className={styles.summaryValue}>{totals.count}</strong>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Tổng frame</span>
          <strong className={styles.summaryValue}>{totals.frames.toLocaleString('vi-VN')}</strong>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Tổng dòng landmark</span>
          <strong className={styles.summaryValue}>{totals.landmarks.toLocaleString('vi-VN')}</strong>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Dung lượng CSV</span>
          <strong className={styles.summaryValue}>{formatBytes(totals.bytes)}</strong>
        </div>
      </section>

      <section className={styles.toolbar} aria-label="Tìm kiếm và xuất tổng hợp">
        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} aria-hidden="true" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên, mô tả hoặc mã thư mục..."
            aria-label="Tìm kiếm bộ dataset"
          />
        </div>

        <div className={styles.toolbarActions}>
          <Button
            variant="secondary"
            size="sm"
            onClick={toggleSelectAllFiltered}
            disabled={filteredDatasets.length === 0}
          >
            {allFilteredSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Download size={15} aria-hidden="true" />}
            disabled={selectedIds.size === 0 || exporting}
            onClick={() => void handleExportIds(Array.from(selectedIds))}
            data-testid="export-merged-zip-btn"
          >
            {exporting ? 'Đang ghép ZIP...' : `Xuất ZIP tổng hợp (${selectedIds.size})`}
          </Button>
        </div>
      </section>

      {statusMessage ? (
        <div className={styles.statusBanner} role="status" aria-live="polite">
          <span>{statusMessage}</span>
          <button
            type="button"
            className={styles.bannerClose}
            onClick={() => setStatusMessage('')}
            aria-label="Đóng thông báo"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {actionError || loadError ? (
        <div className={styles.errorBanner} role="alert">
          <span>{actionError ?? loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => void reloadDatasets()}>
            Tải lại
          </Button>
        </div>
      ) : null}

      <section className={styles.tableCard} aria-label="Danh sách các bộ dataset">
        {loading ? (
          <div className={styles.emptyState}>Đang đọc kho dataset tại {rootDir}/...</div>
        ) : datasets.length === 0 ? (
          <div className={styles.emptyState}>
            <FileArchive size={28} aria-hidden="true" />
            <p className={styles.emptyTitle}>Chưa có bộ dataset nào trong dự án</p>
            <p className={styles.emptyHint}>
              Bấm <strong>Thêm dataset</strong> để nhập 1 file ZIP (tự giải nén) hoặc 2 file{' '}
              <code>dataset_frames.csv</code> và <code>pose_landmarks.csv</code>.
            </p>
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus size={14} aria-hidden="true" />
              <span>Tạo bộ dataset đầu tiên</span>
            </Button>
          </div>
        ) : filteredDatasets.length === 0 ? (
          <div className={styles.emptyState}>Không tìm thấy bộ dataset phù hợp với “{searchQuery}”.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.checkCol}>
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Chọn tất cả dataset hiển thị"
                    />
                  </th>
                  <th>Bộ dataset</th>
                  <th className={styles.numCol}>Frame (pose)</th>
                  <th className={styles.numCol}>Landmark</th>
                  <th className={styles.numCol}>Dung lượng</th>
                  <th>Cập nhật</th>
                  <th className={styles.actionsCol}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredDatasets.map((ds) => {
                  const checked = selectedIds.has(ds.id);
                  return (
                    <tr key={ds.id} className={checked ? styles.selectedRow : undefined}>
                      <td className={styles.checkCol}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(ds.id)}
                          aria-label={`Chọn bộ dataset ${ds.name}`}
                        />
                      </td>
                      <td>
                        <div className={styles.nameCell}>
                          <strong className={styles.datasetName}>{ds.name}</strong>
                          {ds.description ? (
                            <span className={styles.datasetDesc}>{ds.description}</span>
                          ) : null}
                          <span className={styles.folderPath}>{ds.folder}/</span>
                        </div>
                      </td>
                      <td className={styles.numCol}>
                        <span className={styles.numPrimary}>
                          {ds.frameCount.toLocaleString('vi-VN')}
                        </span>
                        <span className={styles.numSub}>
                          {ds.poseDetectedCount.toLocaleString('vi-VN')} có pose
                        </span>
                      </td>
                      <td className={styles.numCol}>
                        {ds.landmarkRowCount.toLocaleString('vi-VN')}
                      </td>
                      <td className={styles.numCol}>
                        {formatBytes(ds.framesBytes + ds.landmarksBytes)}
                      </td>
                      <td className={styles.dateCol}>{formatDate(ds.updatedAt)}</td>
                      <td className={styles.actionsCol}>
                        <div className={styles.rowActions}>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(ds)}
                            aria-label={`Sửa ${ds.name}`}
                            title="Sửa thông tin hoặc thay file"
                          >
                            <Pencil size={14} aria-hidden="true" />
                            <span>Sửa</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleExportIds([ds.id])}
                            aria-label={`Tải ZIP ${ds.name}`}
                            title="Tải ZIP gồm dataset_frames.csv và pose_landmarks.csv"
                          >
                            <Download size={14} aria-hidden="true" />
                            <span>ZIP</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleDelete(ds)}
                            aria-label={`Xóa ${ds.name}`}
                            title="Xóa bộ dataset khỏi local dự án"
                            className={styles.deleteBtn}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            <span>Xóa</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen ? (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={() => {
            if (!submitting) setModalOpen(false);
          }}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dataset-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h2 id="dataset-modal-title" className={styles.modalTitle}>
                {editingRecord ? 'Sửa bộ dataset' : 'Thêm bộ dataset mới'}
              </h2>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                aria-label="Đóng hộp thoại"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form className={styles.modalForm} onSubmit={handleSubmitModal}>
              <div className={styles.field}>
                <label htmlFor="ds-name-input" className={styles.label}>
                  Tên bộ dataset <span className={styles.required}>*</span>
                </label>
                <Input
                  id="ds-name-input"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ví dụ: Taegeuk 1 - Học viên A"
                  disabled={submitting}
                  autoFocus
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="ds-desc-input" className={styles.label}>
                  Ghi chú (tùy chọn)
                </label>
                <textarea
                  id="ds-desc-input"
                  className={styles.textarea}
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Góc quay, bối cảnh, người tập..."
                  disabled={submitting}
                />
              </div>

              <div className={styles.field}>
                <span className={styles.label}>
                  {editingRecord
                    ? 'Thay thế dữ liệu CSV (tùy chọn — bỏ qua để giữ file cũ)'
                    : 'Dữ liệu đầu vào (bắt buộc đủ dataset_frames.csv và pose_landmarks.csv)'}
                </span>

                <div className={styles.modeTabs} role="tablist" aria-label="Cách nhập file dataset">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputMode === 'zip'}
                    className={`${styles.modeTab} ${inputMode === 'zip' ? styles.modeTabActive : ''}`}
                    onClick={() => {
                      setInputMode('zip');
                      setFormError(null);
                    }}
                  >
                    <FileArchive size={14} aria-hidden="true" />
                    <span>Nhập 1 file ZIP</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputMode === 'csv'}
                    className={`${styles.modeTab} ${inputMode === 'csv' ? styles.modeTabActive : ''}`}
                    onClick={() => {
                      setInputMode('csv');
                      setFormError(null);
                    }}
                  >
                    <FileSpreadsheet size={14} aria-hidden="true" />
                    <span>Nhập 2 file CSV</span>
                  </button>
                </div>

                {inputMode === 'zip' ? (
                  <div
                    className={`${styles.dropzone} ${dragZone === 'zip' ? styles.dropzoneActive : ''}`}
                    {...makeDropHandler('zip')}
                  >
                    <input
                      ref={zipInputRef}
                      type="file"
                      accept=".zip,application/zip"
                      className={styles.hiddenInput}
                      onChange={(e) => setZipFile(e.target.files?.[0] ?? null)}
                    />
                    <Upload size={18} aria-hidden="true" />
                    <p className={styles.dropzoneTitle}>
                      {zipFile ? zipFile.name : 'Kéo thả file ZIP chứa 2 file CSV vào đây'}
                    </p>
                    <p className={styles.dropzoneHint}>
                      {zipFile
                        ? formatBytes(zipFile.size)
                        : 'Hệ thống sẽ tự giải nén và lưu thành dataset_frames.csv & pose_landmarks.csv'}
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => zipInputRef.current?.click()}
                    >
                      {zipFile ? 'Đổi file ZIP' : 'Chọn file ZIP'}
                    </Button>
                  </div>
                ) : (
                  <div className={styles.dualDropGrid}>
                    <div
                      className={`${styles.dropzone} ${dragZone === 'frames' ? styles.dropzoneActive : ''}`}
                      {...makeDropHandler('frames')}
                    >
                      <input
                        ref={framesInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        className={styles.hiddenInput}
                        onChange={(e) => setFramesFile(e.target.files?.[0] ?? null)}
                      />
                      <span className={styles.dropzoneLabel}>dataset_frames.csv</span>
                      <p className={styles.dropzoneHint}>
                        {framesFile
                          ? `${framesFile.name} (${formatBytes(framesFile.size)})`
                          : 'Kéo thả hoặc chọn file'}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => framesInputRef.current?.click()}
                      >
                        {framesFile ? 'Đổi file' : 'Chọn file'}
                      </Button>
                    </div>

                    <div
                      className={`${styles.dropzone} ${dragZone === 'landmarks' ? styles.dropzoneActive : ''}`}
                      {...makeDropHandler('landmarks')}
                    >
                      <input
                        ref={landmarksInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        className={styles.hiddenInput}
                        onChange={(e) => setLandmarksFile(e.target.files?.[0] ?? null)}
                      />
                      <span className={styles.dropzoneLabel}>pose_landmarks.csv</span>
                      <p className={styles.dropzoneHint}>
                        {landmarksFile
                          ? `${landmarksFile.name} (${formatBytes(landmarksFile.size)})`
                          : 'Kéo thả hoặc chọn file'}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => landmarksInputRef.current?.click()}
                      >
                        {landmarksFile ? 'Đổi file' : 'Chọn file'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {formError ? (
                <div className={styles.formError} role="alert">
                  {formError}
                </div>
              ) : null}

              <div className={styles.modalFooter}>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                >
                  Hủy
                </Button>
                <Button type="submit" variant="primary" disabled={submitting} data-testid="save-dataset-btn">
                  {submitting
                    ? 'Đang lưu vào dự án...'
                    : editingRecord
                      ? 'Lưu thay đổi'
                      : 'Tạo & lưu vào local'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
