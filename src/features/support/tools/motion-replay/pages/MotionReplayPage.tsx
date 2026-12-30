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
  const { full: isFullscreen, toggle: toggleFullscreen } = usePageFullscreen(
    activeTab === 'replay' && Boolean(dataset),
  );

  const sequences = dataset?.sequences ?? [];
  const activeSequence = useMemo(() => {
    if (sequences.length === 0) return null;
    return sequences.find((s) => s.id === activeSequenceId) ?? sequences[0];
  }, [activeSequenceId, sequences]);

  // Keep activeSequenceId and default viewMode synced with newly loaded datasets
  useEffect(() => {
    if (!dataset || dataset.sequences.length === 0) {
      setActiveSequenceId('');
      setSelectedLandmark(null);
      setHoveredLandmark(null);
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
  }, [dataset]);

  const playback = useMotionPlayback(activeSequence);

  const toggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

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
