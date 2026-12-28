import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { BulkActionBar } from '../components/BulkActionBar';
import { CsvImportModal } from '../components/CsvImportModal';
import { PoomsaeSidebar } from '../components/PoomsaeSidebar';
import { TemplateFilterBar } from '../components/TemplateFilterBar';
import { createTemplateRepository } from '../core/template-repository';
import {
  addStep,
  bulkUpdateSteps,
  createDefaultStep,
  deletePoomsae,
  deleteSteps,
  duplicateStep,
  filterTemplates,
  getNextStepIndex,
  groupByPoomsae,
  makeStepKey,
  mergeTemplateRows,
  moveStep,
  normalizePoomsaeId,
  parseTemplatesCsv,
  renamePoomsae,
  serializeTemplatesCsv,
  updateStep,
  type ImportMode,
} from '../core/template-store';
import {
  ARM_LABELS,
  DIRECTION_CATALOG,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
  type ArmLabel,
  type Direction,
  type EditableStepPatch,
  type KickLabel,
  type PoomsaeTemplateRow,
  type Side,
  type StanceLabel,
  type TemplateFilter,
  type TemplateRepository,
} from '../types';
import styles from '../styles/poomsaeTemplates.module.scss';

const INITIAL_FILTER: TemplateFilter = {
  poomsaeId: '',
  search: '',
  stance: '',
  arm: '',
  kick: '',
  side: '',
  direction: '',
};

export default function PoomsaeTemplatesPage() {
  const [repo, setRepo] = useState<TemplateRepository | null>(null);
  const [rows, setRows] = useState<PoomsaeTemplateRow[]>([]);
  const [savedCsv, setSavedCsv] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filter, setFilter] = useState<TemplateFilter>(INITIAL_FILTER);
  const [grouped, setGrouped] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [undoRows, setUndoRows] = useState<PoomsaeTemplateRow[] | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [draftStep, setDraftStep] = useState<PoomsaeTemplateRow>(() => createDefaultStep('TAEGEUK_1', 1));

  const currentCsv = useMemo(() => serializeTemplatesCsv(rows), [rows]);
  const hasUnsavedChanges = !loading && currentCsv !== savedCsv;

  const applyLoadedPayload = useCallback((repository: TemplateRepository, csv: string) => {
    setRepo(repository);
    const parsed = parseTemplatesCsv(csv);
    if (parsed.errors.length > 0 && parsed.rows.length === 0) {
      setLoadError(parsed.errors[0]);
    } else {
      setLoadError(null);
    }
    setRows(parsed.rows);
    setSavedCsv(serializeTemplatesCsv(parsed.rows));
  }, []);

  useEffect(() => {
    let cancelled = false;
    createTemplateRepository()
      .then(async (repository) => {
        const { csv } = await repository.loadCsv();
        if (cancelled) return;
        applyLoadedPayload(repository, csv);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Không tải được dữ liệu poomsae_templates.csv.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyLoadedPayload]);

  const handleRetryLoad = () => {
    setLoading(true);
    setLoadError(null);
    createTemplateRepository()
      .then(async (repository) => {
        const { csv } = await repository.loadCsv();
        applyLoadedPayload(repository, csv);
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Không tải được dữ liệu poomsae_templates.csv.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const handleSaveCsv = useCallback(async (): Promise<boolean> => {
    if (!repo || saving) return false;
    setSaving(true);
    setActionError(null);
    try {
      const csvToSave = serializeTemplatesCsv(rows);
      await repo.saveCsv(csvToSave);
      setSavedCsv(csvToSave);
      setUndoRows(null);
      setStatusMessage(`Đã lưu ${rows.length} dòng vào ${repo.filePath}.`);
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể lưu tệp CSV.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [repo, rows, saving]);

  // Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveCsv();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveCsv]);

  const allGroups = useMemo(() => groupByPoomsae(rows), [rows]);
  const filteredRows = useMemo(() => filterTemplates(rows, filter), [filter, rows]);
  const displayGroups = useMemo(
    () => (grouped ? groupByPoomsae(filteredRows) : [{ poomsae_id: '', rows: filteredRows }]),
    [filteredRows, grouped],
  );

  const handleCreatePoomsae = (poomsaeId: string) => {
    const step = createDefaultStep(poomsaeId, 1);
    setRows((prev) => addStep(prev, step));
    setFilter((f) => ({ ...f, poomsaeId }));
    setStatusMessage(`Đã tạo bài quyền ${poomsaeId} với nhịp 1.`);
  };

  const handleRenamePoomsae = (oldId: string, newId: string) => {
    setRows((prev) => renamePoomsae(prev, oldId, newId));
    setFilter((f) => (f.poomsaeId === oldId ? { ...f, poomsaeId: newId } : f));
    setSelectedKeys(new Set());
    setStatusMessage(`Đã đổi tên ${oldId} thành ${newId}.`);
  };

  const handleDeletePoomsae = (poomsaeId: string) => {
    setUndoRows(rows);
    setRows((prev) => deletePoomsae(prev, poomsaeId));
    setFilter((f) => (f.poomsaeId === poomsaeId ? { ...f, poomsaeId: '' } : f));
    setSelectedKeys(new Set());
    setStatusMessage(`Đã xóa bài quyền ${poomsaeId}.`);
  };

  const handleOpenAddStep = () => {
    const targetPoomsae = filter.poomsaeId || allGroups[0]?.poomsae_id || 'TAEGEUK_1';
    setDraftStep(createDefaultStep(targetPoomsae, getNextStepIndex(rows, targetPoomsae)));
    setAddOpen(true);
  };

  const handleSubmitAddStep = (event: FormEvent) => {
    event.preventDefault();
    const cleanId = normalizePoomsaeId(draftStep.poomsae_id);
    if (!cleanId) {
      setActionError('Mã bài quyền không được để trống.');
      return;
    }
    setActionError(null);
    const nextStep = { ...draftStep, poomsae_id: cleanId };
    setRows((prev) => addStep(prev, nextStep));
    setAddOpen(false);
    setStatusMessage(`Đã thêm nhịp ${nextStep.step_index} cho ${cleanId}.`);
  };

  const handleUpdateCell = (key: string, patch: EditableStepPatch) => {
    setRows((prev) => updateStep(prev, key, patch));
  };

  const handleDuplicate = (key: string) => {
    setRows((prev) => duplicateStep(prev, key));
    setSelectedKeys(new Set());
    setStatusMessage('Đã nhân đôi động tác.');
  };

  const handleMove = (poomsaeId: string, stepIndex: number, delta: -1 | 1) => {
    setRows((prev) => moveStep(prev, poomsaeId, stepIndex, delta));
    setSelectedKeys(new Set());
  };

  const handleDeleteSingle = (key: string) => {
    setUndoRows(rows);
    setRows((prev) => deleteSteps(prev, new Set([key]), true));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setStatusMessage('Đã xóa 1 động tác.');
  };

  const handleBulkApply = (patch: EditableStepPatch) => {
    setRows((prev) => bulkUpdateSteps(prev, selectedKeys, patch));
    setStatusMessage(`Đã cập nhật ${selectedKeys.size} dòng đã chọn.`);
  };

  const handleBulkDelete = () => {
    if (!window.confirm(`Xóa ${selectedKeys.size} động tác đã chọn?`)) return;
    setUndoRows(rows);
    setRows((prev) => deleteSteps(prev, selectedKeys, true));
    setStatusMessage(`Đã xóa ${selectedKeys.size} động tác.`);
    setSelectedKeys(new Set());
  };

  const handleToggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allFilteredKeys = useMemo(
    () => filteredRows.map((r) => makeStepKey(r.poomsae_id, r.step_index)),
    [filteredRows],
  );
  const allFilteredSelected =
    allFilteredKeys.length > 0 && allFilteredKeys.every((k) => selectedKeys.has(k));

  const handleToggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const k of allFilteredKeys) next.delete(k);
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const k of allFilteredKeys) next.add(k);
        return next;
      });
    }
  };

  const handleDownloadCsv = () => {
    const blob = new Blob([currentCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'poomsae_templates.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleConfirmImport = async (
    importedRows: PoomsaeTemplateRow[],
    mode: ImportMode,
    autoSave: boolean,
  ) => {
    setActionError(null);
    setUndoRows(rows);
    const nextRows = mergeTemplateRows(rows, importedRows, mode);
    setRows(nextRows);
    setSelectedKeys(new Set());
    setImportOpen(false);

    if (autoSave && repo) {
      setSaving(true);
      try {
        const csvToSave = serializeTemplatesCsv(nextRows);
        await repo.saveCsv(csvToSave);
        setSavedCsv(csvToSave);
        setUndoRows(null);
        setStatusMessage(
          `Đã nhập ${importedRows.length} dòng (${mode === 'merge' ? 'gộp' : 'thay thế'}) và lưu vào ${repo.filePath}.`,
        );
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Đã nhập vào bảng nhưng chưa lưu được file.');
      } finally {
        setSaving(false);
      }
    } else {
      setStatusMessage(
        `Đã nhập ${importedRows.length} dòng (${mode === 'merge' ? 'gộp' : 'thay thế'}). Bấm Lưu để ghi ra file.`,
      );
    }
  };

  return (
    <div className={styles.page} data-testid="poomsae-templates-page">
      <header className={styles.topBar}>
        <div className={styles.topBarLeft}>
          <Link to={ROUTES.SUPPORT} className={styles.backLink} aria-label="Quay lại Công cụ hỗ trợ">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Quay lại</span>
          </Link>
          <div className={styles.titleBlock}>
            <h1 className={styles.pageTitle}>Poomsae Templates</h1>
            <p className={styles.subtitle}>
              Quản lý thứ tự động tác bài quyền chuẩn (9 cột, 5 nhóm enum) phục vụ Auto Labeling.
            </p>
          </div>
        </div>

        <div className={styles.topBarActions}>
          <span className={styles.filePathBadge}>
            <code>{repo?.filePath ?? 'data/poomsae_templates.csv'}</code>
          </span>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Upload size={14} aria-hidden="true" />}
            onClick={() => setImportOpen(true)}
            data-testid="open-import-csv-btn"
          >
            Nhập CSV
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Download size={14} aria-hidden="true" />}
            onClick={handleDownloadCsv}
          >
            Tải CSV
          </Button>
          {undoRows ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw size={14} aria-hidden="true" />}
              onClick={() => {
                setRows(undoRows);
                setUndoRows(null);
                setStatusMessage('Đã hoàn tác thay đổi gần nhất.');
              }}
              data-testid="undo-btn"
            >
              Hoàn tác
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="md"
            leftIcon={<Save size={16} aria-hidden="true" />}
            onClick={() => void handleSaveCsv()}
            disabled={loading || saving || !hasUnsavedChanges}
            data-testid="save-csv-btn"
          >
            {saving ? 'Đang lưu...' : hasUnsavedChanges ? 'Lưu vào file (Ctrl+S)' : 'Đã lưu'}
          </Button>
        </div>
      </header>

      <div className={styles.srOnly} aria-live="polite" role="status">
        {statusMessage}
      </div>

      {loadError ? (
        <div className={styles.errorBanner} role="alert">
          <span>{loadError}</span>
          <Button variant="secondary" size="sm" onClick={handleRetryLoad}>
            Thử lại
          </Button>
        </div>
      ) : null}

      {actionError ? (
        <div className={styles.errorBanner} role="alert">
          <span>{actionError}</span>
          <Button variant="ghost" size="sm" onClick={() => setActionError(null)}>
            Đóng
          </Button>
        </div>
      ) : null}

      <div className={styles.workbenchGrid}>
        <PoomsaeSidebar
          groups={allGroups}
          totalRows={rows.length}
          selectedPoomsaeId={filter.poomsaeId}
          onSelectPoomsae={(id) => {
            setFilter((f) => ({ ...f, poomsaeId: id }));
            setSelectedKeys(new Set());
          }}
          onCreatePoomsae={handleCreatePoomsae}
          onRenamePoomsae={handleRenamePoomsae}
          onDeletePoomsae={handleDeletePoomsae}
        />

        <div className={styles.mainColumn}>
          <TemplateFilterBar
            filter={filter}
            grouped={grouped}
            filteredCount={filteredRows.length}
            totalCount={rows.length}
            onChangeFilter={(patch) => setFilter((prev) => ({ ...prev, ...patch }))}
            onResetFilters={() => setFilter((prev) => ({ ...INITIAL_FILTER, poomsaeId: prev.poomsaeId }))}
            onToggleGrouped={() => setGrouped((g) => !g)}
            onOpenAddStep={handleOpenAddStep}
          />

          {addOpen ? (
            <form className={styles.addStepCard} onSubmit={handleSubmitAddStep}>
              <div className={styles.addStepHeader}>
                <h2 className={styles.panelTitle}>Thêm động tác mới</h2>
                <Button variant="ghost" size="sm" onClick={() => setAddOpen(false)}>
                  Đóng
                </Button>
              </div>

              <div className={styles.addStepGrid}>
                <label className={styles.filterSelectField}>
                  <span>poomsae_id</span>
                  <Input
                    value={draftStep.poomsae_id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setDraftStep((d) => ({
                        ...d,
                        poomsae_id: nextId,
                        step_index: getNextStepIndex(rows, normalizePoomsaeId(nextId)),
                      }));
                    }}
                  />
                </label>

                <label className={styles.filterSelectField}>
                  <span>step_index</span>
                  <Input
                    type="number"
                    min={1}
                    value={draftStep.step_index}
                    onChange={(e) =>
                      setDraftStep((d) => ({ ...d, step_index: Math.max(1, Number(e.target.value) || 1) }))
                    }
                  />
                </label>

                <label className={styles.filterSelectField}>
                  <span>stance_label</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.stance_label}
                    onChange={(e) => setDraftStep((d) => ({ ...d, stance_label: e.target.value as StanceLabel }))}
                  >
                    {STANCE_LABELS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>stance_side</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.stance_side}
                    onChange={(e) => setDraftStep((d) => ({ ...d, stance_side: e.target.value as Side }))}
                  >
                    {SIDES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>arm_label</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.arm_label}
                    onChange={(e) => setDraftStep((d) => ({ ...d, arm_label: e.target.value as ArmLabel }))}
                  >
                    {ARM_LABELS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>arm_side</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.arm_side}
                    onChange={(e) => setDraftStep((d) => ({ ...d, arm_side: e.target.value as Side }))}
                  >
                    {SIDES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>kick_label</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.kick_label}
                    onChange={(e) => setDraftStep((d) => ({ ...d, kick_label: e.target.value as KickLabel }))}
                  >
                    {KICK_LABELS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>kick_side</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.kick_side}
                    onChange={(e) => setDraftStep((d) => ({ ...d, kick_side: e.target.value as Side }))}
                  >
                    {SIDES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.filterSelectField}>
                  <span>direction</span>
                  <select
                    className={styles.selectControl}
                    value={draftStep.direction}
                    onChange={(e) => setDraftStep((d) => ({ ...d, direction: e.target.value as Direction }))}
                  >
                    {DIRECTION_CATALOG.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.value} ({d.angleDeg}°)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={styles.addStepFooter}>
                <Button type="submit" variant="primary" size="sm" leftIcon={<Plus size={14} aria-hidden="true" />}>
                  Lưu động tác vào bảng
                </Button>
              </div>
            </form>
          ) : null}

          <BulkActionBar
            selectedCount={selectedKeys.size}
            onApplyPatch={handleBulkApply}
            onDeleteSelected={handleBulkDelete}
            onClearSelection={() => setSelectedKeys(new Set())}
          />

          {loading ? (
            <section className={styles.tableCard} aria-busy="true">
              <p className={styles.emptyText}>Đang tải dữ liệu từ data/poomsae_templates.csv...</p>
            </section>
          ) : filteredRows.length === 0 ? (
            <section className={styles.tableCard}>
              <p className={styles.emptyText}>
                Không có động tác nào khớp bộ lọc. Hãy xóa bộ lọc hoặc bấm &ldquo;Thêm động tác&rdquo;.
              </p>
            </section>
          ) : (
            displayGroups.map((group) => (
              <section key={group.poomsae_id || 'all'} className={styles.tableCard}>
                {grouped ? (
                  <div className={styles.groupHeader}>
                    <div>
                      <h2 className={styles.groupTitle}>{group.poomsae_id}</h2>
                      <span className={styles.groupCount}>{group.rows.length} nhịp kỹ thuật</span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Plus size={14} aria-hidden="true" />}
                      onClick={() => {
                        const next = createDefaultStep(group.poomsae_id, getNextStepIndex(rows, group.poomsae_id));
                        setRows((prev) => addStep(prev, next));
                        setStatusMessage(`Đã thêm nhịp ${next.step_index} vào ${group.poomsae_id}.`);
                      }}
                    >
                      Thêm nhịp cho {group.poomsae_id}
                    </Button>
                  </div>
                ) : null}

                <div className={styles.tableScroll}>
                  <table className={styles.templateTable}>
                    <thead>
                      <tr>
                        <th scope="col" className={styles.colCheck}>
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={handleToggleSelectAllFiltered}
                            aria-label="Chọn tất cả các dòng đang hiển thị"
                          />
                        </th>
                        {!grouped ? <th scope="col">Bài quyền</th> : null}
                        <th scope="col">Nhịp</th>
                        <th scope="col">Tấn</th>
                        <th scope="col">Chân tấn</th>
                        <th scope="col">Đòn tay</th>
                        <th scope="col">Tay</th>
                        <th scope="col">Đòn đá</th>
                        <th scope="col">Chân đá</th>
                        <th scope="col">Hướng</th>
                        <th scope="col">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row, idx) => {
                        const key = makeStepKey(row.poomsae_id, row.step_index);
                        const isSelected = selectedKeys.has(key);

                        return (
                          <tr key={key} className={isSelected ? styles.rowSelected : undefined}>
                            <td className={styles.colCheck}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelectRow(key)}
                                aria-label={`Chọn ${row.poomsae_id} nhịp ${row.step_index}`}
                              />
                            </td>
                            {!grouped ? (
                              <td>
                                <code className={styles.codeBadge}>{row.poomsae_id}</code>
                              </td>
                            ) : null}
                            <td className={styles.stepCell}>{row.step_index}</td>
                            <td>
                              <select
                                className={`${styles.cellSelect} ${
                                  row.stance_label === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.stance_label}
                                aria-label={`Tấn của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) =>
                                  handleUpdateCell(key, { stance_label: e.target.value as StanceLabel })
                                }
                              >
                                {STANCE_LABELS.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={`${styles.cellSelectSmall} ${
                                  row.stance_side === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.stance_side}
                                aria-label={`Chân tấn của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { stance_side: e.target.value as Side })}
                              >
                                {SIDES.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={`${styles.cellSelect} ${
                                  row.arm_label === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.arm_label}
                                aria-label={`Đòn tay của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { arm_label: e.target.value as ArmLabel })}
                              >
                                {ARM_LABELS.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={`${styles.cellSelectSmall} ${
                                  row.arm_side === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.arm_side}
                                aria-label={`Tay thực hiện của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { arm_side: e.target.value as Side })}
                              >
                                {SIDES.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={`${styles.cellSelect} ${
                                  row.kick_label === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.kick_label}
                                aria-label={`Đòn đá của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { kick_label: e.target.value as KickLabel })}
                              >
                                {KICK_LABELS.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={`${styles.cellSelectSmall} ${
                                  row.kick_side === 'NONE' ? styles.cellSelectNone : ''
                                }`}
                                value={row.kick_side}
                                aria-label={`Chân đá của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { kick_side: e.target.value as Side })}
                              >
                                {SIDES.map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className={styles.cellSelect}
                                value={row.direction}
                                aria-label={`Hướng của ${row.poomsae_id} nhịp ${row.step_index}`}
                                onChange={(e) => handleUpdateCell(key, { direction: e.target.value as Direction })}
                              >
                                {DIRECTION_CATALOG.map((d) => (
                                  <option key={d.value} value={d.value}>
                                    {d.value} ({d.angleDeg}°)
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <div className={styles.rowActions}>
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  disabled={idx === 0}
                                  onClick={() => handleMove(row.poomsae_id, row.step_index, -1)}
                                  aria-label={`Đẩy lên nhịp ${row.step_index}`}
                                  title="Đẩy lên"
                                >
                                  <ArrowUp size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  disabled={idx === group.rows.length - 1}
                                  onClick={() => handleMove(row.poomsae_id, row.step_index, 1)}
                                  aria-label={`Đẩy xuống nhịp ${row.step_index}`}
                                  title="Đẩy xuống"
                                >
                                  <ArrowDown size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  onClick={() => handleDuplicate(key)}
                                  aria-label={`Nhân đôi nhịp ${row.step_index}`}
                                  title="Nhân đôi"
                                >
                                  <Copy size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconActionBtnDanger}
                                  onClick={() => handleDeleteSingle(key)}
                                  aria-label={`Xóa nhịp ${row.step_index}`}
                                  title="Xóa"
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      <CsvImportModal
        open={importOpen}
        filePath={repo?.filePath ?? 'data/poomsae_templates.csv'}
        onClose={() => setImportOpen(false)}
        onConfirmImport={handleConfirmImport}
      />
    </div>
  );
}
