import { useEffect, useRef, type CSSProperties } from 'react'
import clsx from 'clsx'
import { CameraOff, LogOut, Maximize, Minimize, RefreshCw } from 'lucide-react'
import { usePageFullscreen } from '../../support/workbench/usePageFullscreen'
import { Workspace } from '../../support/workbench/Workspace'
import controls from '../../support/workbench/styles/controls.module.scss'
import bench from '../../support/workbench/styles/workbench.module.scss'
import { clock } from '../round'
import labStyles from '../ui/lab.module.scss'
import { useMotionRoomViewer } from './useMotionRoomViewer'
import styles from './room.module.scss'

interface Props {
  roomId: string
  onLeave: () => void
}

export function MotionRoomViewer({ roomId, onLeave }: Props) {
  const viewer = useMotionRoomViewer(roomId)
  const { full, toggle } = usePageFullscreen()
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    if (viewer.remoteStream) {
      el.srcObject = viewer.remoteStream
      void el.play().catch(() => {
        /* Browser autoplay retry handled by muted + playsInline */
      })
    } else {
      el.srcObject = null
    }
  }, [viewer.remoteStream, viewer.mediaState.active])

  const hud = viewer.mediaState.hud
  const showHud = Boolean(viewer.mediaState.active && hud?.visible)
  const displayRatio = viewer.mediaState.displayRatio || 9 / 16
  const isLive = viewer.status === 'connected' && !viewer.hostLeft && viewer.mediaState.active

  const statusText =
    viewer.status === 'connecting'
      ? 'Đang kết nối…'
      : viewer.status === 'error'
        ? 'Không thể vào phòng'
        : viewer.hostLeft
          ? 'Chủ phòng đã rời'
          : isLive
            ? 'Trực tiếp'
            : 'Camera đang tắt'

  const arena = (
    <div className={labStyles.stage} data-full={full || undefined}>
      <div className={labStyles.view}>
        <div
          className={labStyles.board}
          data-hud={showHud || undefined}
          data-wide={displayRatio > 1 || undefined}
          style={{ '--ratio': displayRatio } as CSSProperties}
        >
          {showHud && hud && (
            <div className={labStyles.reps} data-met={hud.met} style={{ '--chars': Math.max(2, String(hud.count).length) } as CSSProperties}>
              <p>
                <b>{hud.count}</b>
                <span>/{hud.goalReps} lượt đạt</span>
              </p>
              <div className={labStyles.meter} aria-hidden="true">
                <i style={{ width: `${Math.min(100, (hud.count / Math.max(1, hud.goalReps)) * 100)}%` }} />
              </div>
              <small>{hud.met ? 'Đạt mục tiêu!' : hud.expired ? `Thiếu ${hud.goalReps - hud.count} lượt` : hud.preparing ? 'Chờ sẵn sàng…' : 'Đang tập'}</small>
            </div>
          )}

          <div className={labStyles.cell}>
            <div className={labStyles.frame} style={{ '--ratio': displayRatio } as CSSProperties}>
              {viewer.status === 'error' ? (
                <div className={styles.viewerStandby} role="alert">
                  <CameraOff size={40} aria-hidden="true" />
                  <strong>Không thể vào phòng</strong>
                  <p>{viewer.error || 'Vui lòng kiểm tra lại mã phòng và thử lại.'}</p>
                  <div className={styles.formActions}>
                    <button type="button" className={controls.primary} onClick={viewer.reconnect}>
                      <RefreshCw size={16} aria-hidden="true" />
                      <span>Thử lại</span>
                    </button>
                    <button type="button" className={controls.secondary} onClick={onLeave}>
                      Quay lại
                    </button>
                  </div>
                </div>
              ) : viewer.hostLeft ? (
                <div className={styles.viewerStandby} role="status">
                  <CameraOff size={40} aria-hidden="true" />
                  <strong>Chủ phòng đã đóng phòng</strong>
                  <p>Phiên phát trực tiếp đã kết thúc.</p>
                  <button type="button" className={controls.primary} onClick={onLeave}>
                    Về màn hình chọn phòng
                  </button>
                </div>
              ) : !viewer.mediaState.active ? (
                <div className={styles.viewerStandby} role="status">
                  <CameraOff size={44} aria-hidden="true" />
                  <strong>Camera đang tắt</strong>
                  <p>
                    {viewer.status === 'connecting'
                      ? 'Đang kết nối tới phòng trực tuyến…'
                      : 'Đang chờ chủ phòng bật camera. Video sẽ tự động hiển thị ngay khi bắt đầu.'}
                  </p>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    className={styles.viewerVideo}
                    autoPlay
                    playsInline
                    muted
                    controls={false}
                    disablePictureInPicture
                    onContextMenu={(event) => event.preventDefault()}
                  />
                  {!viewer.remoteStream && (
                    <div className={styles.viewerOverlayStatus} role="status">
                      Đang nhận hình ảnh từ chủ phòng…
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {showHud && hud && (
            <div
              className={labStyles.timer}
              data-low={hud.remainingMs <= 5000 && !hud.expired}
              data-expired={hud.expired}
              style={{ '--chars': Math.max(2, clock(hud.remainingMs).length) } as CSSProperties}
            >
              <b>{clock(hud.remainingMs)}</b>
              <small>{hud.expired ? 'Hết giờ' : `còn lại / ${hud.goalSeconds}s`}</small>
            </div>
          )}
        </div>
      </div>

      <div className={styles.viewerFooter}>
        <div className={styles.readOnlyNote}>
          {showHud && hud?.feedback ? hud.feedback : 'Chế độ chỉ xem'}
        </div>
        <button
          type="button"
          className={labStyles.iconButton}
          aria-label={full ? 'Thu nhỏ' : 'Toàn màn hình'}
          onClick={toggle}
        >
          {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
        </button>
      </div>
    </div>
  )

  return (
    <div className={clsx(bench.page, labStyles.lab)}>
      <div className={bench.bar}>
        <div className={styles.viewerBarTitle}>
          <h1>Motion Lab</h1>
          <span className={styles.hostPill}>
            <span className={styles.statusDot} data-state={viewer.status} aria-hidden="true" />
            <span className={styles.roomCodeLabel}>{viewer.roomId}</span>
          </span>
          <span className={styles.viewerStatus} data-live={isLive || undefined}>
            {statusText}
          </span>
        </div>

        <div className={bench.barActions}>
          <button type="button" className={controls.barButton} aria-label="Rời phòng" onClick={onLeave}>
            <LogOut size={16} aria-hidden="true" />
            <span>Rời phòng</span>
          </button>
        </div>
      </div>

      <Workspace solo arena={arena} panel={null} />
    </div>
  )
}
