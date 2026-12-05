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

/** Bỏ qua sự kiện media do chính code đồng bộ gây ra (seek/pause/play) trong khoảng này. */
const PROGRAMMATIC_GUARD_MS = 600;
/** Gộp chuỗi sự kiện seeked khi người dùng kéo thanh tua thành một lệnh seek. */
const USER_SEEK_DEBOUNCE_MS = 150;

function PracticeVideo({
  source,
  status,
  mediaOffsetMs,
  receivedAt,
  operator,
  send,
  onFinished,
  onAspectRatioChange,
}: {
  source: string;
  status: PracticeStatus;
  mediaOffsetMs: number;
  receivedAt: number;
  operator: boolean;
  send: (command: PracticeCommand) => void;
  onFinished: () => void;
  onAspectRatioChange: (aspectRatio: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const guardUntilRef = useRef(0);
  const lastSeekAtRef = useRef(0);
  const syncRateRef = useRef(1);
  const seekTimerRef = useRef<number | null>(null);
  // Giá trị mới nhất cho event handler/interval, tránh closure cũ.
  const latestRef = useRef({ status, mediaOffsetMs, receivedAt, operator, send });

  useEffect(() => {
    latestRef.current = { status, mediaOffsetMs, receivedAt, operator, send };
  }, [status, mediaOffsetMs, receivedAt, operator, send]);

  const guard = useCallback(() => {
    guardUntilRef.current = performance.now() + PROGRAMMATIC_GUARD_MS;
  }, []);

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
      guard();
      lastSeekAtRef.current = performance.now();
      el.currentTime = Math.max(0, positionMs) / 1000;
    },
    [guard],
  );

  const expectedNow = () => {
    const l = latestRef.current;
    return expectedPositionMs(l.status, l.mediaOffsetMs, l.receivedAt, performance.now());
  };

  // Mỗi snapshot: đưa video về đúng trạng thái + vị trí mà server công bố.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const target = expectedPositionMs(status, mediaOffsetMs, receivedAt, performance.now());
    const sinceSeek = performance.now() - lastSeekAtRef.current;

    if (status === 'RUNNING') {
      // Video đã hết thì không play lại (play() trên video ended sẽ quay về 0:00).
      if (el.ended) return;
      // Lần bắt đầu chạy (đang paused) luôn căn lại; đang chạy thì chỉ sửa khi lệch quá ngưỡng.
      if (!el.seeking && shouldReseek(el.currentTime * 1000, target, sinceSeek, el.paused)) {
        setSyncRate(1);
        seekTo(target);
      } else if (!el.seeking && !el.paused && el.readyState >= 3) {
        setSyncRate(syncPlaybackRate(el.currentTime * 1000, target));
      }
      if (el.paused) {
        guard();
        void el.play().catch(() => {});
      }
      return;
    }

    guard();
    setSyncRate(1);
    if (!el.paused) el.pause();
    if (status !== 'FINISHED' && status !== 'CLOSED') {
      // Dừng/tua khi chưa chạy: khớp tuyệt đối với vị trí server, ngưỡng nhỏ hơn.
      if (Math.abs(el.currentTime * 1000 - target) > 50) seekTo(target);
    }
  }, [status, mediaOffsetMs, receivedAt, seekTo, guard, setSyncRate]);

  // Giữa hai snapshot: kiểm tra trôi định kỳ (video bị buffer/khựng) và tự căn lại.
  useEffect(() => {
    const id = window.setInterval(() => {
      const el = videoRef.current;
      if (!el || latestRef.current.status !== 'RUNNING') return;
      if (el.paused || el.ended || el.seeking || el.readyState < 3) return;
      const target = expectedNow();
      if (
        shouldReseek(el.currentTime * 1000, target, performance.now() - lastSeekAtRef.current)
      ) {
        setSyncRate(1);
        seekTo(target);
      } else {
        setSyncRate(syncPlaybackRate(el.currentTime * 1000, target));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [seekTo, setSyncRate]);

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
    if (!el || el.ended || performance.now() < guardUntilRef.current) return;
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
    if (!el || l.status === 'RUNNING' || performance.now() < guardUntilRef.current) return;
    guard();
    el.pause();
    if (!l.operator) return;
    if (l.status === 'WAITING') l.send({ type: 'start' });
    else if (l.status === 'PAUSED') l.send({ type: 'resume' });
  };

  // Operator tua tới/lùi -> mọi thiết bị nhảy tới cùng vị trí (kéo thanh tua được gộp lại).
  const handleSeeked = () => {
    const el = videoRef.current;
    if (!el || performance.now() < guardUntilRef.current) return;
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
      onSeeked={handleSeeked}
      // Chỉ cho phép tốc độ bù trôi do bộ đồng bộ chọn.
      onRateChange={(e) => {
        if (e.currentTarget.playbackRate !== syncRateRef.current) {
          e.currentTarget.playbackRate = syncRateRef.current;
        }
      }}
      onEnded={() => {
        guard();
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
  const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null);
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

  useEffect(() => {
    setVideoAspectRatio(null);
  }, [snapshot.videoUrl]);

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
