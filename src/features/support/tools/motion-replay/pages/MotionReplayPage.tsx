import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Activity, Video } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { usePageFullscreen } from '@/features/support/workbench/usePageFullscreen';
import { DatasetIntakePanel } from '../components/DatasetIntakePanel';
import { LandmarkInspectorPanel } from '../components/LandmarkInspectorPanel';
import { LiveGpuRecordPanel } from '../components/LiveGpuRecordPanel';
import { MotionTimelinePanel } from '../components/MotionTimelinePanel';
import { PlaybackTransportBar } from '../components/PlaybackTransportBar';
import { SkeletonCanvasStage } from '../components/SkeletonCanvasStage';
import { mergeDatasetZipsToCsvFiles } from '../core/merge-zip-datasets';
import {
  applySavedEntriesToSequences,
  buildDraftStorageKey,
  clearDraftFromTemp,
  editKey,
  exportEditedDatasetZip,
  loadDraftFromTemp,
  saveDraftToTemp,
  setLandmarkWorldPoint,
  type EditScope,
  type SavedEditEntry,
  type WorldLandmarkEdit,
} from '../core/landmark-editor';
import { useDatasetLoader } from '../hooks/useDatasetLoader';
import { useMotionPlayback } from '../hooks/useMotionPlayback';
import type { LayerVisibility, SelectedLandmark, ViewMode } from '../types';
import styles from '../styles/motionReplay.module.scss';

type ReplayPageTab = 'replay' | 'record';

export default function MotionReplayPage() {
  const [activeTab, setActiveTab] = useState<ReplayPageTab>('replay');
  const {
    slots,
    dataset,
    isParsing,
    globalError,
    intakeNotice,
    handleFiles,
    removeFile,
    clearAll,
    retryParse,
    getRawCsvTexts,
  } = useDatasetLoader();

  const [activeSequenceId, setActiveSequenceId] = useState<string>('');
  const [layers, setLayers] = useState<LayerVisibility>({
    pose: true,
    leftHand: true,
    rightHand: true,
  });
  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const [selectedLandmark, setSelectedLandmark] = useState<SelectedLandmark | null>(null);
  const [hoveredLandmark, setHoveredLandmark] = useState<SelectedLandmark | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editScope, setEditScope] = useState<EditScope>('smooth10');
  const [undoStack, setUndoStack] = useState<WorldLandmarkEdit[][]>([]);
  const [editVersion, setEditVersion] = useState(0);
  const [draftStatus, setDraftStatus] = useState<'idle' | 'dirty' | 'saved'>('idle');
  const [editsMap, setEditsMap] = useState<Map<string, SavedEditEntry>>(() => new Map());
  const { full: isFullscreen, toggle: toggleFullscreen } = usePageFullscreen(
    activeTab === 'replay' && Boolean(dataset),
  );

  const sequences = dataset?.sequences ?? [];
  const activeSequence = useMemo(() => {
    if (sequences.length === 0) return null;
    return sequences.find((s) => s.id === activeSequenceId) ?? sequences[0];
  }, [activeSequenceId, sequences]);

  // Keep activeSequenceId, default viewMode, and saved draft synced with newly loaded datasets
  useEffect(() => {
    if (!dataset || dataset.sequences.length === 0) {
      setActiveSequenceId('');
      setSelectedLandmark(null);
      setHoveredLandmark(null);
      setEditMode(false);
      setUndoStack([]);
      setEditsMap(new Map());
      setDraftStatus('idle');
      return;
    }
    const first = dataset.sequences[0];
    setActiveSequenceId((prev) =>
      dataset.sequences.some((s) => s.id === prev) ? prev : first.id,
    );
    if (!first.hasPoseImage && first.hasPoseWorld) {
      setViewMode('3d');
    } else if (first.hasPoseImage && !first.hasPoseWorld) {
      setViewMode('2d');
    }

    const draftKey = buildDraftStorageKey(dataset.sequences);
    if (draftKey) {
      const saved = loadDraftFromTemp(draftKey);
      if (saved.length > 0) {
        const applied = applySavedEntriesToSequences(dataset.sequences, saved);
        if (applied > 0) {
          const restoredMap = new Map<string, SavedEditEntry>();
          for (const entry of saved) {
            restoredMap.set(editKey(entry.frameId, entry.group, entry.index), entry);
          }
          setEditsMap(restoredMap);
          setDraftStatus('saved');
          setEditVersion((v) => v + 1);
          return;
        }
      }
    }
    setUndoStack([]);
    setEditsMap(new Map());
    setDraftStatus('idle');
  }, [dataset]);

  const playback = useMotionPlayback(activeSequence);

  const toggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleToggleEditMode = useCallback(() => {
    setEditMode((prev) => {
      const next = !prev;
      if (next) setViewMode('3d');
      return next;
    });
  }, []);

  const handleLiveEdit = useCallback(() => {
    setEditVersion((v) => v + 1);
  }, []);

  const handleCommitEdit = useCallback((batch: WorldLandmarkEdit[]) => {
    if (batch.length === 0) return;
    setUndoStack((prev) => [...prev, batch]);
    setEditsMap((prev) => {
      const next = new Map(prev);
      for (const edit of batch) {
        next.set(editKey(edit.frameId, edit.group, edit.index), {
          frameId: edit.frameId,
          group: edit.group,
          index: edit.index,
          x: edit.after.x,
          y: edit.after.y,
          z: edit.after.z,
        });
      }
      return next;
    });
    setDraftStatus('dirty');
    setEditVersion((v) => v + 1);
  }, []);

  const handleUndoEdit = useCallback(() => {
    if (!dataset) return;
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const lastBatch = prev[prev.length - 1];
      const remaining = prev.slice(0, -1);

      const frameLookup = new Map<string, { seq: (typeof dataset.sequences)[number]; idx: number }>();
      for (const seq of dataset.sequences) {
        for (let i = 0; i < seq.frames.length; i++) {
          frameLookup.set(seq.frames[i].frameId, { seq, idx: i });
        }
      }

      for (const edit of lastBatch) {
        const loc = frameLookup.get(edit.frameId);
        if (loc) {
          setLandmarkWorldPoint(loc.seq, loc.idx, { group: edit.group, index: edit.index }, edit.before);
        }
      }

      setEditsMap((prevMap) => {
        const nextMap = new Map(prevMap);
        const affectedKeys = new Set(lastBatch.map((e) => editKey(e.frameId, e.group, e.index)));
        const fallbackByKey = new Map<string, WorldLandmarkEdit>();
        for (const batch of remaining) {
          for (const edit of batch) {
            const k = editKey(edit.frameId, edit.group, edit.index);
            if (affectedKeys.has(k)) fallbackByKey.set(k, edit);
          }
        }
        for (const k of affectedKeys) {
          const prevEdit = fallbackByKey.get(k);
          if (prevEdit) {
            nextMap.set(k, {
              frameId: prevEdit.frameId,
              group: prevEdit.group,
              index: prevEdit.index,
              x: prevEdit.after.x,
              y: prevEdit.after.y,
              z: prevEdit.after.z,
            });
          } else {
            nextMap.delete(k);
          }
        }
        return nextMap;
      });
      setDraftStatus(remaining.length > 0 ? 'dirty' : 'idle');
      setEditVersion((v) => v + 1);
      return remaining;
    });
  }, [dataset]);

  const handleSaveDraft = useCallback(() => {
    if (!dataset) return;
    const draftKey = buildDraftStorageKey(dataset.sequences);
    if (!draftKey) return;
    const ok = saveDraftToTemp(draftKey, Array.from(editsMap.values()));
    if (ok) {
      setDraftStatus('saved');
    }
  }, [dataset, editsMap]);

  const handleClearDraft = useCallback(() => {
    if (!dataset) return;
    const draftKey = buildDraftStorageKey(dataset.sequences);
    if (draftKey) {
      clearDraftFromTemp(draftKey);
    }
    setUndoStack([]);
    setEditsMap(new Map());
    setDraftStatus('idle');
    setEditVersion((v) => v + 1);
    void retryParse();
  }, [dataset, retryParse]);

  const handleExportEditedZip = useCallback(() => {
    if (!dataset) return;
    const raw = getRawCsvTexts();
    if (!raw.framesCsv || !raw.poseCsv) return;
    const baseName = activeSequence?.label?.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'motion_dataset';
    exportEditedDatasetZip({
      framesCsv: raw.framesCsv,
      poseCsv: raw.poseCsv,
      handCsv: raw.handCsv,
      edits: editsMap,
      fileName: `${baseName}_edited.zip`,
    });
  }, [activeSequence?.label, dataset, editsMap, getRawCsvTexts]);

  useEffect(() => {
    if (!editMode && undoStack.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndoEdit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, handleUndoEdit, undoStack.length]);

  const sequenceOptions = useMemo(
    () => sequences.map((s) => ({ id: s.id, label: s.label, frameCount: s.frameCount })),
    [sequences],
  );

  const handleLoadGpuFilesToReplay = useCallback(
    async (zipFiles: File[]) => {
      if (zipFiles.length === 0) return;
      const merged = await mergeDatasetZipsToCsvFiles(zipFiles);
      clearAll();
      await handleFiles(merged);
      setActiveTab('replay');
    },
    [clearAll, handleFiles],
  );

  const isReplayLoadedView = activeTab === 'replay' && Boolean(activeSequence);

  return (
    <div
      className={`${styles.page} ${isReplayLoadedView ? styles.pageLoaded : ''} ${isFullscreen && isReplayLoadedView ? styles.pageFullscreen : ''}`}
    >
      {!(isFullscreen && isReplayLoadedView) ? (
        <header className={styles.topBar}>
          <div className={styles.topBarLeft}>
            <Link to={ROUTES.SUPPORT} className={styles.backLink}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Công cụ</span>
            </Link>
            <div className={styles.titleBlock}>
              <h1 className={styles.pageTitle}>
                <Activity size={16} className={styles.titleIcon} aria-hidden="true" />
                <span>Motion Replay</span>
              </h1>
              {activeTab === 'replay' && dataset ? (
                <p className={styles.pageSub}>
                  {dataset.stats.totalFrames.toLocaleString('vi-VN')}f · {dataset.sequences.length} chuỗi ·{' '}
                  {dataset.stats.parseDurationMs} ms
                </p>
              ) : activeTab === 'record' ? (
                <p className={styles.pageSub}>
                  Quay webcam → Cắt đoạn → GPU Batch (CUDA) → Xem Replay.
                </p>
              ) : (
                <p className={styles.pageSub}>
                  Tái hiện khung xương 33 điểm Pose &amp; 21 điểm Hand từ CSV/ZIP, không cần video.
                </p>
              )}
            </div>

            <div className={styles.modeTabs} role="tablist" aria-label="Chế độ Motion Replay">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'replay'}
                className={`${styles.modeTab} ${activeTab === 'replay' ? styles.modeTabActive : ''}`}
                onClick={() => setActiveTab('replay')}
                data-testid="tab-replay"
              >
                <Activity size={12} aria-hidden="true" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'record'}
                className={`${styles.modeTab} ${activeTab === 'record' ? styles.modeTabActive : ''}`}
                onClick={() => setActiveTab('record')}
                data-testid="tab-record"
              >
                <Video size={12} aria-hidden="true" />
                <span>Quay &amp; Cắt (GPU)</span>
              </button>
            </div>
          </div>

          {isReplayLoadedView ? (
            <DatasetIntakePanel
              slots={slots}
              compact
              isParsing={isParsing}
              globalError={globalError}
              intakeNotice={intakeNotice}
              onFiles={handleFiles}
              onRemoveFile={removeFile}
              onClearAll={clearAll}
            />
          ) : null}
        </header>
      ) : null}

      {activeTab === 'record' ? (
        <LiveGpuRecordPanel onLoadFilesToReplay={handleLoadGpuFilesToReplay} />
      ) : !activeSequence ? (
        <DatasetIntakePanel
          slots={slots}
          isParsing={isParsing}
          globalError={globalError}
          intakeNotice={intakeNotice}
          onFiles={handleFiles}
          onRemoveFile={removeFile}
          onClearAll={clearAll}
          onRetryParse={retryParse}
        />
      ) : (
        <>
          <div className={`${styles.workspace} ${isFullscreen ? styles.workspaceFullscreen : ''}`}>
            <div className={styles.stageColumn}>
              <SkeletonCanvasStage
                sequence={activeSequence}
                frameIdx={playback.frameIdx}
                mediaTimeMs={playback.mediaTimeMs}
                actualFps={playback.actualFps}
                layers={layers}
                onToggleLayer={toggleLayer}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                selectedLandmark={selectedLandmark}
                hoveredLandmark={hoveredLandmark}
                onSelectLandmark={setSelectedLandmark}
                onHoverLandmark={setHoveredLandmark}
                isFullscreen={isFullscreen}
                onToggleFullscreen={toggleFullscreen}
                sequenceOptions={sequenceOptions}
                activeSequenceId={activeSequence.id}
                onSelectSequence={setActiveSequenceId}
                editMode={editMode}
                onToggleEditMode={handleToggleEditMode}
                editScope={editScope}
                onChangeEditScope={setEditScope}
                editVersion={editVersion}
                canUndo={undoStack.length > 0}
                undoCount={undoStack.length}
                onUndo={handleUndoEdit}
                onCommitEdit={handleCommitEdit}
                onLiveEdit={handleLiveEdit}
                onSaveDraft={handleSaveDraft}
                onClearDraft={handleClearDraft}
                onExportZip={handleExportEditedZip}
                draftStatus={draftStatus}
                savedEditCount={editsMap.size}
              />

              <PlaybackTransportBar
                frameIdx={playback.frameIdx}
                frameCount={activeSequence.frameCount}
                mediaTimeMs={playback.mediaTimeMs}
                startTimestampMs={activeSequence.startTimestampMs}
                durationMs={activeSequence.durationMs}
                isPlaying={playback.isPlaying}
                playbackRate={playback.playbackRate}
                loop={playback.loop}
                onTogglePlay={playback.togglePlay}
                onRestart={playback.restart}
                onStepFrame={playback.stepFrame}
                onSeekFrame={playback.seekToFrame}
                onSetSpeed={playback.setPlaybackRate}
                onToggleLoop={playback.toggleLoop}
              />
            </div>

            {!isFullscreen ? (
              <LandmarkInspectorPanel
                sequence={activeSequence}
                frameIdx={playback.frameIdx}
                selectedLandmark={selectedLandmark}
                hoveredLandmark={hoveredLandmark}
                onSelectLandmark={setSelectedLandmark}
                warnings={dataset?.warnings ?? []}
              />
            ) : null}
          </div>

          {!isFullscreen ? (
            <MotionTimelinePanel
              sequence={activeSequence}
              frameIdx={playback.frameIdx}
              onSeekFrame={playback.seekToFrame}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
