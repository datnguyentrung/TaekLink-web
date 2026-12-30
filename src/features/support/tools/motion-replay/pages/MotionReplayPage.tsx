import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Activity } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { usePageFullscreen } from '@/features/support/workbench/usePageFullscreen';
import { DatasetIntakePanel } from '../components/DatasetIntakePanel';
import { LandmarkInspectorPanel } from '../components/LandmarkInspectorPanel';
import { MotionTimelinePanel } from '../components/MotionTimelinePanel';
import { PlaybackTransportBar } from '../components/PlaybackTransportBar';
import { SkeletonCanvasStage } from '../components/SkeletonCanvasStage';
import { useDatasetLoader } from '../hooks/useDatasetLoader';
import { useMotionPlayback } from '../hooks/useMotionPlayback';
import type { LayerVisibility, SelectedLandmark, ViewMode } from '../types';
import styles from '../styles/motionReplay.module.scss';

export default function MotionReplayPage() {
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
  const { full: isFullscreen, toggle: toggleFullscreen } = usePageFullscreen(Boolean(dataset));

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

  return (
    <div
      className={`${styles.page} ${activeSequence ? styles.pageLoaded : ''} ${isFullscreen ? styles.pageFullscreen : ''}`}
    >
      {!isFullscreen ? (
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
              {dataset ? (
                <p className={styles.pageSub}>
                  {dataset.stats.totalFrames.toLocaleString('vi-VN')}f · {dataset.sequences.length} chuỗi ·{' '}
                  {dataset.stats.parseDurationMs} ms
                </p>
              ) : (
                <p className={styles.pageSub}>
                  Tái hiện khung xương 33 điểm Pose &amp; 21 điểm Hand từ CSV/ZIP, không cần video.
                </p>
              )}
            </div>
          </div>

          {activeSequence ? (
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

      {!activeSequence ? (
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
