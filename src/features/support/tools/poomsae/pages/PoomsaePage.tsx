import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Play, RefreshCw, RotateCcw, SlidersHorizontal, Upload, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { useRuleLibrary } from '../hooks/useRuleLibrary';
import { activeSet, editActive, selectSet } from '../storage/rule-sets';
import { stanceTolerancePct } from '../core/rules';
import { RuleSetSelect } from '../ui/RuleSetSelect';
import { useSession } from '../hooks/useSession';
import { clearHistory, entryFromReport, listHistory, saveHistory, withReview } from '../storage/history';
import { applyReview } from '../core/review';
import type { Decision, Decisions } from '../core/review';
import { writeForm, writeUseGpu } from '../storage/preferences';
import { clearRecordings, listRecordingIds, loadRecording, saveRecording } from '../storage/recordings';
import type { ScoreReport } from '../core/scoring';
import type { SkeletonTrack } from '../pipeline/session';
import type { HistoryEntry } from '../storage/history';
import { FormSelect } from '../ui/FormSelect';
import { ScoringModeSelect, type ScoringViewMode } from '../ui/ScoringModeSelect';
import { StanceToleranceField } from '../ui/StanceToleranceField';
import { GpuDialog } from '../ui/GpuDialog';
import { GpuSwitch } from '../../../workbench/GpuSwitch';
import { HistoryDrawer } from '../ui/HistoryDrawer';
import { IdlePanel } from '../ui/IdlePanel';
import { LivePrompt, UploadPrompt } from '../ui/Prompts';
import { VideoTrimCard } from '../ui/VideoTrimCard';
import { ResultModal } from '../ui/ResultModal';
import { ReviewPanel } from '../ui/ReviewPanel';
import { Inspector } from '../ui/Inspector';
import type { InspectorTab } from '../ui/Inspector';
import { Diagnostics, Notices, RunPanel } from '../ui/SessionPanel';
import { Stage } from '../ui/Stage';
import type { Mode } from '../ui/overlay-renderer';
import { Workspace } from '../../../workbench/Workspace';
import { BUSY_PHASES, formatClock } from '../ui/format';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from '../../../workbench/styles/workbench.module.scss';
import stage from '../ui/styles/stage.module.scss';

type Tab = 'upload' | 'live';

interface Replay {
  id: string;
  url: string;
  report: ScoreReport;
  track: SkeletonTrack;
}

export function PoomsaePage() {
  const { session, state } = useSession();
  const [tab, setTab] = useState<Tab>('upload');
  const [scoringMode, setScoringMode] = useState<ScoringViewMode>('front');
  const ruleSets = useRuleLibrary();
  const [modalOpen, setModalOpen] = useState(false);
  const [resultTab, setResultTab] = useState<InspectorTab>('overview');
  const [viewMode, setViewMode] = useState<Mode>(() => (window.matchMedia?.('(max-width: 639px)').matches ? 'subtle' : 'detailed'));
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [recordingIds, setRecordingIds] = useState<ReadonlySet<string>>(new Set());
  const [replay, setReplay] = useState<Replay | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{ file: File; url: string } | null>(null);
  const replayUrl = useRef<string | null>(null);
  const pendingUrl = useRef<string | null>(null);
  const labelRef = useRef('Video');
  const uploadRef = useRef<File | null>(null);
  const savedFor = useRef<unknown>(null);
  const entryRef = useRef<HistoryEntry | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const { phase, report, summary } = state;
  const baseReport = replay?.report ?? report;
  const reviewed = useMemo(() => baseReport && applyReview(baseReport, decisions), [baseReport, decisions]);
  const decide = useCallback(
    (id: string, decision: Decision) => {
      const next = { ...decisions, [id]: decision };
      setDecisions(next);
      const entry = entryRef.current;
      if (!entry || !baseReport) return;
      entryRef.current = withReview(entry, applyReview(baseReport, next), next);
      void saveHistory(entryRef.current)
        .then(listHistory)
        .then(setHistory)
        .catch(() => undefined);
    },
    [decisions, baseReport],
  );
  const busy = BUSY_PHASES.includes(phase);

  useEffect(() => {
    void listHistory().then(setHistory).catch(() => undefined);
    void listRecordingIds().then(setRecordingIds).catch(() => undefined);
    return () => {
      if (replayUrl.current) URL.revokeObjectURL(replayUrl.current);
      if (pendingUrl.current) URL.revokeObjectURL(pendingUrl.current);
    };
  }, []);

  const clearPendingUpload = useCallback(() => {
    if (pendingUrl.current) URL.revokeObjectURL(pendingUrl.current);
    pendingUrl.current = null;
    setPendingUpload(null);
  }, []);

  const closeReplay = useCallback(() => {
    if (replayUrl.current) URL.revokeObjectURL(replayUrl.current);
    replayUrl.current = null;
    setReplay(null);
    entryRef.current = null;
    setDecisions({});
  }, []);

  // A finished run: show the result once and keep it on this device, with its video so it can be replayed.
  useEffect(() => {
    if (phase !== 'done' || !report || savedFor.current === report) return;
    savedFor.current = report;
    setModalOpen(true);
    const entry = entryFromReport(report, {
      mode: state.mode ?? 'upload',
      label: state.mode === 'live' ? 'Camera trực tiếp' : labelRef.current,
      lostFrames: summary?.integrity.lost ?? 0,
    });
    entryRef.current = entry;
    setDecisions({});
    void saveHistory(entry)
      .then(listHistory)
      .then(setHistory)
      .catch(() => undefined);
    // The video stays in this browser (IndexedDB), only the newest few; it is never sent anywhere.
    const file = uploadRef.current;
    const rec = state.mode === 'live' ? session.getRecording() : file && { blob: file, mime: file.type };
    if (rec) {
      void saveRecording({ id: entry.id, mime: rec.mime, video: rec.blob, report, track: session.getSkeletonTrack() })
        .then(listRecordingIds)
        .then(setRecordingIds)
        .catch(() => session.notifyUser('Không lưu được bản ghi trên thiết bị (hết dung lượng?). Điểm vẫn được lưu.'));
    }
  }, [phase, report, summary, state.mode, session]);

  const switchTab = useCallback(
    (next: Tab) => {
      if (busy || next === tab) return;
      session.reset();
      closeReplay();
      clearPendingUpload();
      setModalOpen(false);
      setTab(next);
    },
    [busy, session, tab, closeReplay, clearPendingUpload],
  );

  const openReplay = useCallback(
    (id: string) => {
      void loadRecording(id)
        .then((rec) => {
          if (!rec) return;
          session.reset();
          closeReplay();
          const url = URL.createObjectURL(rec.video);
          replayUrl.current = url;
          setModalOpen(false);
          setResultTab('overview');
          setTab(history.find((h) => h.id === id)?.mode ?? 'live');
          setReplay({ id, url, report: rec.report, track: rec.track });
          entryRef.current = history.find((h) => h.id === id) ?? null;
          setDecisions(entryRef.current?.review ?? {});
        })
        .catch(() => undefined);
    },
    [session, closeReplay, history],
  );

  const retry = useCallback(() => {
    session.reset();
    closeReplay();
    clearPendingUpload();
    setModalOpen(false);
    setResultTab('overview');
  }, [session, closeReplay, clearPendingUpload]);

  const pickFile = useCallback(
    (file: File) => {
      closeReplay();
      clearPendingUpload();
      labelRef.current = file.name;
      uploadRef.current = file;
      const url = URL.createObjectURL(file);
      pendingUrl.current = url;
      setPendingUpload({ file, url });
    },
    [closeReplay, clearPendingUpload],
  );

  const startPendingUpload = useCallback(
    (range?: { startSec: number; endSec: number }) => {
      if (!pendingUpload) return;
      const file = pendingUpload.file;
      clearPendingUpload();
      setResultTab('overview');
      void session.startUpload(file, range);
    },
    [pendingUpload, clearPendingUpload, session],
  );

  const showDetail = useCallback(() => {
    setModalOpen(false);
    setResultTab('deds');
  }, []);

  const prompt = { disabled: busy, error: phase === 'error' ? state.error : null, onDismissError: retry };
  const setupControls = (
    <>
      <FormSelect
        value={state.formId}
        onChange={(id) => {
          writeForm(id);
          session.setForm(id);
        }}
      />
      <RuleSetSelect library={ruleSets.library} onChange={(id) => ruleSets.update((l) => selectSet(l, id))} />
      <ScoringModeSelect
        value={scoringMode}
        onChange={(mode) => {
          setScoringMode(mode);
          session.setViewMode(mode);
        }}
      />
      <StanceToleranceField
        value={stanceTolerancePct(activeSet(ruleSets.library).rules)}
        onChange={(pct) =>
          ruleSets.update((l) =>
            editActive(l, (rules) => ({
              ...rules,
              params: {
                ...rules.params,
                'camera.stanceTolerancePct': { on: true, min: 0, max: pct },
              },
            })),
          )
        }
      />
    </>
  );
  const emptySlot =
    tab === 'upload' ? (
      pendingUpload ? (
        <VideoTrimCard
          file={pendingUpload.file}
          url={pendingUpload.url}
          disabled={busy}
          onCancel={clearPendingUpload}
          onConfirm={startPendingUpload}
        />
      ) : (
        <UploadPrompt {...prompt} onPick={pickFile} />
      )
    ) : (
      <LivePrompt {...prompt} onOpen={() => void session.prepareLive()} />
    );

  const stageActions =
    phase === 'analyzing' ? (
      <button type="button" className={controls.quiet} data-role="close" onClick={retry} aria-label="Hủy phân tích" title="Hủy phân tích">
        <X size={20} className={controls.compactIcon} aria-hidden="true" />
        <span className={controls.label}>Hủy phân tích</span>
      </button>
    ) : phase === 'recognizing' ? (
      <>
        {state.modelError && (
          <button type="button" className={controls.primary} data-role="main" onClick={() => session.retryModel()}>
            <RefreshCw size={18} aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        )}
        <button type="button" className={controls.quiet} data-role="close" onClick={retry} aria-label="Hủy chấm điểm" title="Hủy chấm điểm">
          <X size={20} className={controls.compactIcon} aria-hidden="true" />
          <span className={controls.label}>Hủy chấm điểm</span>
        </button>
      </>
    ) : phase === 'ready' ? (
      <>
        <button type="button" className={controls.primary} data-role="main" onClick={() => session.startLive()} aria-label="Bắt đầu chấm điểm" title="Bắt đầu chấm điểm">
          <Play size={26} className={controls.compactIcon} fill="currentColor" aria-hidden="true" />
          <span className={controls.label}>Bắt đầu chấm điểm</span>
        </button>
        <button type="button" className={controls.quiet} data-role="close" onClick={retry} aria-label="Đóng camera" title="Đóng camera">
          <X size={20} className={controls.compactIcon} aria-hidden="true" />
          <span className={controls.label}>Đóng camera</span>
        </button>
      </>
    ) : phase === 'recording' ? (
      <>
        <span className={stage.timer}>
          <i aria-hidden="true" />
          {formatClock(state.elapsedSec)}
        </span>
        <button type="button" className={controls.stop} data-role="main" onClick={() => void session.finishLive()} aria-label="Kết thúc và chấm điểm" title="Kết thúc và chấm điểm">
          <i aria-hidden="true" />
          <span className={controls.label}>Kết thúc và chấm điểm</span>
        </button>
      </>
    ) : null;

  const runRemarks = (
    <>
      <Notices items={state.notices} />
      <Diagnostics state={state} />
    </>
  );

  const inspectorProps = { tab: resultTab, onTabChange: setResultTab, review: baseReport ? { base: baseReport, decisions, decide } : undefined };
  let content;
  if (replay) {
    content = <ReviewPanel key={replay.id} url={replay.url} report={reviewed!} track={replay.track} initialMode={viewMode} {...inspectorProps} />;
  } else if (phase === 'done' && state.reviewUrl && report?.detail) {
    content = (
      <ReviewPanel key={state.reviewUrl} url={state.reviewUrl} report={reviewed!} track={session.getSkeletonTrack()} summary={summary} initialMode={viewMode} footer={runRemarks} {...inspectorProps} />
    );
  } else {
    const showResult = phase === 'done' && report;
    content = (
      <Workspace
        flush={Boolean(showResult)}
        arena={<Stage session={session} state={state} emptySlot={emptySlot} actions={stageActions} viewMode={viewMode} onViewModeChange={setViewMode} />}
        panel={
          busy || phase === 'ready' ? (
            <RunPanel state={state} />
          ) : showResult ? (
            <Inspector report={reviewed!} summary={summary} footer={runRemarks} {...inspectorProps} />
          ) : (
            <IdlePanel setup={setupControls} />
          )
        }
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <h1>Chấm điểm Poomsae</h1>
        <div className={controls.segmented} role="tablist" aria-label="Chế độ chấm điểm">
          <button type="button" role="tab" aria-selected={tab === 'upload'} disabled={busy} onClick={() => switchTab('upload')}>
            <Upload size={15} aria-hidden="true" /> Tải video
          </button>
          <button type="button" role="tab" aria-selected={tab === 'live'} disabled={busy} onClick={() => switchTab('live')}>
            <Camera size={15} aria-hidden="true" /> Camera
          </button>
        </div>
        <div className={styles.barActions}>
          <Link to={ROUTES.SUPPORT_POOMSAE_LIMITS} target="_blank" className={controls.barButton} aria-label="Thông số chấm điểm (mở tab mới)">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>Thông số</span>
          </Link>
          <GpuSwitch
            checked={state.useGpu}
            missing={state.gpuMissing}
            disabled={busy || phase === 'ready'}
            onChange={(next) => {
              writeUseGpu(next);
              session.setUseGpu(next);
            }}
          />
          <HistoryDrawer
            items={history}
            recordingIds={recordingIds}
            onOpen={openReplay}
            disabled={busy || phase === 'ready'}
            onClear={() => {
              void clearHistory()
                .then(() => setHistory([]))
                .catch(() => undefined);
              void clearRecordings()
                .then(() => setRecordingIds(new Set()))
                .catch(() => undefined);
            }}
          />
          {replay ? (
            <button type="button" className={controls.barButton} onClick={closeReplay} aria-label="Đóng bản xem lại">
              <X size={16} aria-hidden="true" />
              <span>Đóng bản xem lại</span>
            </button>
          ) : (
            phase === 'done' && (
              <>
                <button type="button" className={controls.barButton} onClick={() => void session.rescore()} aria-label="Chấm lại">
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Chấm lại</span>
                </button>
                <button type="button" className={controls.barButton} data-strong onClick={retry} aria-label="Chấm bài mới">
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Chấm bài mới</span>
                </button>
              </>
            )
          )}
        </div>
      </header>

      {content}

      <GpuDialog prompt={state.gpuPrompt} onAnswer={(useCpu) => session.resolveGpuPrompt(useCpu)} />

      <ResultModal
        open={modalOpen && phase === 'done'}
        report={reviewed}
        summary={summary}
        onClose={() => setModalOpen(false)}
        onDetail={showDetail}
        onRetry={retry}
      />
    </div>
  );
}

export default PoomsaePage;
