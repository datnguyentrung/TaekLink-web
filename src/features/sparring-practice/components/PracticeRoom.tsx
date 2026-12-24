import clsx from 'clsx';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { practiceApi } from '../data/practiceApi';
import type { PracticeCommand, PracticeStatus } from '../domain/practice.types';
import { expectedPositionMs, shouldReseek, syncPlaybackRate } from '../domain/practiceSync';
import {
  formatPracticeStatusLabel,
  getPracticeWinnerLabel,
  usePracticeCountdown,
} from '../hooks/usePracticeCountdown';
import { usePracticeRoom } from '../hooks/usePracticeRoom';
import styles from './practice.module.scss';

/** Gộp chuỗi sự kiện seeked khi người dùng kéo thanh tua thành một lệnh seek. */
const USER_SEEK_DEBOUNCE_MS = 150;

function PracticeVideo({
  source,
  status,
  mediaOffsetMs,
  receivedAt,
  timelineVersion,
  operator,
  send,
  onFinished,
  onAspectRatioChange,
}: {
  source: string;
  status: PracticeStatus;
  mediaOffsetMs: number;
  receivedAt: number;
  timelineVersion?: number;
  operator: boolean;
  send: (command: PracticeCommand) => void;
  onFinished: () => void;
  onAspectRatioChange: (aspectRatio: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const programmaticPause = useRef(false);
  const programmaticPlay = useRef(false);
  const programmaticSeek = useRef<number | null>(null);
  const appliedVersion = useRef<number | undefined>(undefined);
  const pendingAlignment = useRef(true);
  const localSeek = useRef<{ version: number | undefined; until: number } | null>(null);
  const lastSeekAtRef = useRef(0);
  const syncRateRef = useRef(1);
  const seekTimerRef = useRef<number | null>(null);
  // Giá trị mới nhất cho event handler/interval, tránh closure cũ.
  const latestRef = useRef({ status, mediaOffsetMs, receivedAt, timelineVersion, operator, send });

  useEffect(() => {
    latestRef.current = { status, mediaOffsetMs, receivedAt, timelineVersion, operator, send };
  }, [status, mediaOffsetMs, receivedAt, timelineVersion, operator, send]);

  const setSyncRate = useCallback((rate: number) => {
    syncRateRef.current = rate;
    if (videoRef.current && videoRef.current.playbackRate !== rate) {
      videoRef.current.playbackRate = rate;
    }
  }, []);

  const seekTo = useCallback(
    (positionMs: number) => {
      const el = videoRef.current;
      if (!el) return;
      programmaticSeek.current = Math.max(0, positionMs) / 1000;
      lastSeekAtRef.current = performance.now();
      el.currentTime = Math.max(0, positionMs) / 1000;
    },
    [],
  );

  const syncVideo = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    const l = latestRef.current;
    if (l.timelineVersion !== appliedVersion.current) {
      appliedVersion.current = l.timelineVersion;
      pendingAlignment.current = true;
    }
    if (localSeek.current) {
      if (localSeek.current.version === l.timelineVersion && performance.now() < localSeek.current.until) return;
      localSeek.current = null;
    }
    const target = expectedPositionMs(l.status, l.mediaOffsetMs, l.receivedAt, performance.now());
    if (l.status !== 'RUNNING') {
      setSyncRate(1);
      if (!el.paused) { programmaticPause.current = true; el.pause(); }
    }
    if (el.readyState < 1 || el.seeking) return;
    if (pendingAlignment.current) {
      setSyncRate(1);
      if (Math.abs(el.currentTime * 1000 - target) > 50) seekTo(target);
      pendingAlignment.current = false;
    } else if (l.status === 'RUNNING') {
      if (el.ended || el.readyState < 3) return;
      if (shouldReseek(el.currentTime * 1000, target, performance.now() - lastSeekAtRef.current)) {
        setSyncRate(1);
        seekTo(target);
      } else {
        setSyncRate(syncPlaybackRate(el.currentTime * 1000, target));
      }
    }
    if (l.status === 'RUNNING' && el.paused) {
      programmaticPlay.current = true;
      void el.play().catch(() => { programmaticPlay.current = false; });
    }
  }, [seekTo, setSyncRate]);

  useEffect(() => {
    pendingAlignment.current = true;
    programmaticSeek.current = null;
  }, [source, status]);
  useEffect(() => { syncVideo(); }, [status, mediaOffsetMs, receivedAt, timelineVersion, syncVideo]);
  useEffect(() => {
    const id = window.setInterval(syncVideo, 500);
    return () => window.clearInterval(id);
  }, [syncVideo]);

  useEffect(
    () => () => {
      if (seekTimerRef.current !== null) window.clearTimeout(seekTimerRef.current);
    },
    [],
  );

  const syncAspectRatio = useCallback(() => {
    const el = videoRef.current;
    if (el && el.videoWidth > 0 && el.videoHeight > 0) {
      onAspectRatioChange(el.videoWidth / el.videoHeight);
    }
  }, [onAspectRatioChange]);

  // Operator bấm Pause trên player -> mọi thiết bị cùng dừng tại khung hình đang xem.
  const handlePause = () => {
    const el = videoRef.current;
    // 'pause' cũng bắn ngay trước 'ended'; đó không phải thao tác của người dùng.
    if (programmaticPause.current) { programmaticPause.current = false; return; }
    if (!el || el.ended) return;
    const l = latestRef.current;
    if (l.operator && l.status === 'RUNNING') {
      l.send({ type: 'pause', positionMs: Math.round(el.currentTime * 1000) });
    }
  };

  // Operator bấm Play trên player -> hỏi server bắt đầu/tiếp tục (có đếm ngược 3-2-1 cho mọi thiết bị).
  // Video chỉ thật sự chạy khi server chuyển RUNNING, nên tạm giữ lại ở trạng thái dừng.
  const handlePlay = () => {
    const el = videoRef.current;
    const l = latestRef.current;
    if (programmaticPlay.current) { programmaticPlay.current = false; return; }
    if (!el || l.status === 'RUNNING') return;
    programmaticPause.current = true;
    el.pause();
    if (!l.operator) return;
    if (l.status === 'WAITING') l.send({ type: 'start' });
    else if (l.status === 'PAUSED') l.send({ type: 'resume' });
  };

  // Operator tua tới/lùi -> mọi thiết bị nhảy tới cùng vị trí (kéo thanh tua được gộp lại).
  const handleSeeked = () => {
    const el = videoRef.current;
    if (!el) return;
    const expected = programmaticSeek.current;
    programmaticSeek.current = null;
    if (expected !== null && Math.abs(el.currentTime - expected) < 0.05) return;
    localSeek.current = { version: latestRef.current.timelineVersion, until: performance.now() + 5000 };
    const l = latestRef.current;
    if (!l.operator) return;
    if (l.status !== 'RUNNING' && l.status !== 'PAUSED' && l.status !== 'WAITING') return;
    if (seekTimerRef.current !== null) window.clearTimeout(seekTimerRef.current);
    seekTimerRef.current = window.setTimeout(() => {
      seekTimerRef.current = null;
      const current = videoRef.current;
      if (!current) return;
      latestRef.current.send({ type: 'seek', positionMs: Math.round(current.currentTime * 1000) });
    }, USER_SEEK_DEBOUNCE_MS);
  };

  return (
    <video
      ref={videoRef}
      src={source}
      controls={operator}
      controlsList="nodownload noplaybackrate"
      playsInline
      onPause={handlePause}
      onPlay={handlePlay}
      onSeeking={() => {
        const el = videoRef.current;
        if (el && (programmaticSeek.current === null || Math.abs(el.currentTime - programmaticSeek.current) > 0.05)) {
          localSeek.current = { version: latestRef.current.timelineVersion, until: performance.now() + 5000 };
        }
      }}
      onSeeked={handleSeeked}
      onCanPlay={syncVideo}
      // Chỉ cho phép tốc độ bù trôi do bộ đồng bộ chọn.
      onRateChange={(e) => {
        if (e.currentTarget.playbackRate !== syncRateRef.current) {
          e.currentTarget.playbackRate = syncRateRef.current;
        }
      }}
      onEnded={() => {
        videoRef.current?.pause();
        onFinished();
      }}
      onLoadedMetadata={syncAspectRatio}
      onLoadedData={syncAspectRatio}
      className={styles.videoPlayer}
    />
  );
}

export function PracticeRoom() {
  const navigate = useNavigate();
  const { roomCode = '' } = useParams<{ roomCode: string }>();
  const { snapshot, receivedAt, operator, error, send } = usePracticeRoom(roomCode, 'operator');

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [videoAspect, setVideoAspect] = useState<{ url: string | null; ratio: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  const countdownSeconds = usePracticeCountdown(
    snapshot.status,
    snapshot.countdownEndsAtEpochMs,
  );
  const isCountdown = snapshot.status === 'COUNTDOWN';
  const isFinished = snapshot.status === 'FINISHED' || snapshot.status === 'CLOSED';
  const canStart = snapshot.videoUploaded
    && snapshot.consensusJudges > 0
    && snapshot.judges.filter((judge) => judge.connected && judge.ready).length >= snapshot.consensusJudges
    && (snapshot.status === 'WAITING' || snapshot.status === 'PAUSED');
  const statusLabel = formatPracticeStatusLabel(snapshot.status, countdownSeconds);
  const winnerLabel = getPracticeWinnerLabel(snapshot.redScore, snapshot.blueScore);

  // A ratio only applies to the video it was measured from.
  const videoAspectRatio = videoAspect?.url === snapshot.videoUrl ? videoAspect.ratio : null;
  const setVideoAspectRatio = useCallback(
    (ratio: number) => setVideoAspect({ url: snapshot.videoUrl, ratio }),
    [snapshot.videoUrl],
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setStageSize((prev) =>
          prev.width === rect.width && prev.height === rect.height
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fittedStyle =
    snapshot.videoUrl &&
    videoAspectRatio &&
    stageSize.width > 0 &&
    stageSize.height > 0
      ? videoAspectRatio > stageSize.width / stageSize.height
        ? {
            width: stageSize.width,
            height: Math.round(stageSize.width / videoAspectRatio),
          }
        : {
            width: Math.round(stageSize.height * videoAspectRatio),
            height: stageSize.height,
          }
      : undefined;

  const finishVideo = useCallback(() => {
    if (operator && snapshot.status === 'RUNNING') {
      send({ type: 'videoEnded' });
    }
  }, [operator, send, snapshot.status]);

  const upload = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4';
    input.onchange = async () => {
      const file = input.files?.[0];
      const probe = document.createElement('video');
      if (!file) return;
      if (
        file.type !== 'video/mp4' ||
        !probe.canPlayType(file.type) ||
        file.size > 524_288_000
      ) {
        setUploadError('Chỉ nhận video MP4 có thể phát trên trình duyệt, tối đa 500 MB.');
        return;
      }
      setUploading(true);
      setUploadError(null);
      try {
        const grant = await practiceApi.uploadUrl(roomCode);
        const response = await fetch(grant.uploadUrl, {
          method: 'PUT',
          headers: { 'content-type': 'video/mp4' },
          body: file,
        });
        if (!response.ok) throw new Error('storage-upload-failed');
        await practiceApi.uploadComplete(roomCode, grant.objectPath);
      } catch {
        setUploadError(
          'Không thể tải video. Kiểm tra bucket Supabase private "sparring-practice-videos" và cấu hình backend.',
        );
      } finally {
        setUploading(false);
      }
    };
    input.click();
  };

  const startButtonLabel =
    snapshot.status === 'PAUSED'
      ? 'TIẾP TỤC'
      : isCountdown
        ? `ĐANG ĐẾM NGƯỢC (${countdownSeconds ?? 3}s)…`
        : snapshot.status === 'RUNNING'
          ? 'ĐANG CHẤM ĐIỂM'
          : isFinished
            ? 'ĐÃ KẾT THÚC'
            : 'BẮT ĐẦU';

  return (
    <div className={styles.roomPage}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.backBtn}
            aria-label="Quay lại"
            onClick={() => navigate(ROUTES.TKD_PRACTICE)}
          >
            <ArrowLeft size={20} />
          </button>
          <span className={styles.headerTitle}>TẬP LÀM TRỌNG TÀI · PHÒNG {roomCode}</span>
        </div>
        <div className={styles.statusBadge}>{statusLabel}</div>
      </header>

      <div className={styles.content}>
        <div ref={stageRef} className={styles.videoStage}>
          <div
            className={clsx(styles.videoFrame, !fittedStyle && styles.videoFrameFallback)}
            style={fittedStyle}
          >
            {snapshot.videoUrl ? (
              <PracticeVideo
                source={snapshot.videoUrl}
                status={snapshot.status}
                mediaOffsetMs={snapshot.mediaOffsetMs}
                receivedAt={receivedAt}
                timelineVersion={snapshot.timelineVersion}
                operator={operator}
                send={send}
                onFinished={finishVideo}
                onAspectRatioChange={setVideoAspectRatio}
              />
            ) : (
              <span className={styles.emptyVideoText}>Chưa có video</span>
            )}

            {isCountdown ? (
              <div className={styles.countdownOverlay}>
                <div className={styles.countdownEyebrow}>CHUẨN BỊ BẮT ĐẦU</div>
                <div className={styles.countdownRing}>
                  <span className={styles.countdownDigit}>{countdownSeconds ?? 3}</span>
                </div>
                <div className={styles.countdownSubtext}>
                  Video và chấm điểm sẽ tự động chạy khi hết đếm ngược
                </div>
              </div>
            ) : null}

            {isFinished ? (
              <div className={styles.finishedOverlay}>
                <div className={styles.finishedCard}>
                  <div className={styles.finishedBadge}>
                    {snapshot.status === 'CLOSED' ? 'PHÒNG ĐÃ ĐÓNG' : winnerLabel}
                  </div>
                  <h3 className={styles.finishedTitle}>KẾT THÚC</h3>
                  <div className={styles.finishedScoreRow}>
                    <div className={clsx(styles.scoreBox, styles.redScoreBox)}>
                      <span className={styles.scoreSideLabel}>ĐỎ</span>
                      <span className={styles.scoreBoxValue}>{snapshot.redScore}</span>
                    </div>
                    <span className={styles.scoreDash}>—</span>
                    <div className={clsx(styles.scoreBox, styles.blueScoreBox)}>
                      <span className={styles.scoreSideLabel}>XANH</span>
                      <span className={styles.scoreBoxValue}>{snapshot.blueScore}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <aside className={styles.panel}>
          <div className={styles.scoreHeaderCard}>
            <h2 className={styles.scoreTitle}>
              Điểm: Đỏ {snapshot.redScore} — {snapshot.blueScore} Xanh
            </h2>
            {isFinished ? (
              <div className={styles.panelFinishedPill}>KẾT THÚC · {winnerLabel}</div>
            ) : null}
          </div>

          <p className={styles.metaText}>
            Đồng thuận {snapshot.consensusJudges}/{snapshot.maximumJudges} · cửa sổ{' '}
            {snapshot.scoringWindowSeconds == null ? '—' : `${snapshot.scoringWindowSeconds}s`}
          </p>

          <div className={styles.judges}>
            {snapshot.judges.map((j) => (
              <div
                key={j.position}
                className={clsx(styles.judge, j.connected ? styles.online : styles.offline)}
              >
                Giám định {j.position}:{' '}
                {j.connected ? (j.ready ? 'Sẵn sàng' : 'Đang chờ') : 'Mất kết nối'}
              </div>
            ))}
          </div>

          {operator ? (
            <>
              <button
                type="button"
                onClick={upload}
                disabled={uploading || snapshot.videoUploaded}
                className={styles.actionBtn}
              >
                {uploading
                  ? 'Đang tải video…'
                  : snapshot.videoUploaded
                    ? 'Video đã sẵn sàng'
                    : 'Tải video MP4'}
              </button>

              <button
                type="button"
                disabled={!canStart}
                onClick={() =>
                  send({
                    type: snapshot.status === 'PAUSED' ? 'resume' : 'start',
                  })
                }
                className={styles.startBtn}
              >
                {startButtonLabel}
              </button>

              <button
                type="button"
                onClick={() => send({ type: 'reset' })}
                className={styles.actionBtn}
              >
                Đặt lại kết quả
              </button>
            </>
          ) : null}

          {error ? <div className={styles.error}>{error}</div> : null}
          {uploadError ? <div className={styles.error}>{uploadError}</div> : null}
        </aside>
      </div>
    </div>
  );
}
