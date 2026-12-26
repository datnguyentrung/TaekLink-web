import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import clsx from 'clsx'
import { Camera, Maximize, Minimize, Pause, Play, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react'
import controls from '../../support/workbench/styles/controls.module.scss'
import { usePageFullscreen } from '../../support/workbench/usePageFullscreen'
import { MotionFeedback } from '../../motion-core/MotionFeedback'
import { names, views } from '../profile'
import { CanvasOverlay, Chart, Overlay } from '../Visual'
import { initial, type MotionLabState } from '../useMotionLab'
import { Choices, Goals } from './Fields'
import { Reps, TimeLeft, Timer } from './RoundHud'
import { RoundOverlay } from './RoundOverlay'
import { RoundResultModal } from './RoundResultModal'
import { NoPoseBanner, StartTarget } from './StartTarget'
import { useAutoHide } from './useAutoHide'
import immersive from './immersive.module.scss'
import styles from './lab.module.scss'

const seconds = (ms: number) => (ms / 1000).toFixed(2)
const phone = () => window.matchMedia('(max-width: 767px), (max-height: 500px)').matches

interface Props {
  lab: MotionLabState
  settingsOpen: boolean
  onSettings: () => void
  onResults: () => void
  overlayCanvasRef?: RefObject<HTMLCanvasElement | null>
}

/**
 * The picture and everything needed while moving. It keeps one place in the tree: layout changes are CSS only, so
 * the video element, the camera and the inference session are never remounted.
 */
export function Stage({ lab, settingsOpen, onSettings, onResults, overlayCanvasRef }: Props) {
  const { cam, active, student, video, round, config, sample, options, mirror, aspect, display, angle, sideways } = lab
  const { full, toggle } = usePageFullscreen()
  const [resultDismissed, setResultDismissed] = useState(false)
  useEffect(() => {
    if (!round.state.expired) setResultDismissed(false)
  }, [round.state.expired])

  // A phone gets the whole screen while the camera runs; give it back once it stops.
  const autoFull = useRef(false)
  const wasActive = useRef(active)
  useEffect(() => {
    if (wasActive.current && !active && autoFull.current) {
      autoFull.current = false
      if (full) toggle()
    }
    wasActive.current = active
  }, [active, full, toggle])

  function openCamera() {
    if (lab.secure && phone() && !full) {
      autoFull.current = true
      toggle()
    }
    void lab.begin()
  }

  const hud = cam && (active || round.count > 0 || round.state.expired)
  const needsClip = (!cam || lab.simVideo) && !lab.clip.url
  const message = lab.error || (!cam || lab.simVideo ? lab.clipsError : '')
  // Watched from across the room: the picture fills the screen and everything else lies over it.
  const over = cam && active && full
  const { visible, ref: controlsRef, toggle: toggleControls, touch } = useAutoHide(over, settingsOpen || !!message || round.state.expired)
  const fullButton = (
    <button type="button" className={styles.iconButton} aria-label={full ? 'Thu nhỏ' : 'Toàn màn hình'} onClick={toggle}>
      {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
    </button>
  )
  const soundButton = (
    <button type="button" className={styles.iconButton} aria-label="Âm thanh" aria-pressed={lab.sound} onClick={lab.toggleSound}>
      {lab.sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
    </button>
  )

  return (
    <div className={clsx(styles.stage, over && immersive.stage)} data-full={full || undefined} data-active={active || undefined}>
      {/* A tap on the picture is a shortcut; Tab brings the buttons back from the keyboard. */}
      <div className={styles.view} onClick={over ? toggleControls : undefined}>
        <div className={styles.board} data-hud={(hud && !over) || undefined} data-wide={display > 1 || undefined} style={{ '--ratio': display } as CSSProperties}>
        {hud && !over && <Reps round={round} preparing={!!lab.preparing} />}
        <div className={styles.cell}>
          <div className={styles.frame} style={{ '--ratio': display } as CSSProperties}>
            <div className={styles.crop} style={{ width: Math.max(1, aspect / display) * 100 + '%', height: Math.max(1, display / aspect) * 100 + '%' }}>
              <video
                key={cam ? 'camera' : lab.clip.name}
                ref={video}
                muted
                playsInline
                preload="auto"
                src={cam ? undefined : lab.clip.url || undefined}
                style={{
                  width: sideways ? 100 / aspect + '%' : '100%',
                  height: sideways ? 100 * aspect + '%' : '100%',
                  transform: 'translate(-50%,-50%) scaleX(' + (mirror ? -1 : 1) + ') rotate(' + angle + 'deg)',
                }}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  lab.measure(v)
                  if (!cam) lab.length(v.duration * 1000)
                }}
                onResize={(e) => {
                  const v = e.currentTarget
                  if (v.videoHeight) lab.measure(v)
                }}
                onPlay={() => lab.play(true)}
                onPause={(e) => {
                  lab.play(false)
                  if (!cam) lab.clock(e.currentTarget.currentTime * 1000)
                }}
                onEnded={() => {
                  if (!cam) lab.clock(lab.duration)
                }}
              />
              {cam ? (
                <CanvasOverlay
                  stateRef={lab.liveRef}
                  active={active}
                  canvasRef={overlayCanvasRef}
                  options={
                    lab.preparing
                      ? { ...options, target: options.target, skeleton: !student && options.skeleton }
                      : student
                        ? { ...initial, skeleton: false }
                        : options
                  }
                  mirror={mirror}
                />
              ) : (
                <Overlay sample={sample} frame={lab.frame} options={student ? { ...initial, skeleton: false } : options} mirror={mirror} />
              )}
            </div>
            {cam && !active && (
              <div className={styles.hint}>
                <svg viewBox="0 0 100 180" width="72" aria-hidden="true">
                  <circle cx="50" cy="23" r="13" />
                  <path d="M50 40V96L30 157M50 96L70 157M13 89L30 51H70L87 89" />
                </svg>
                <strong>Lộ rõ cả hai cổ chân</strong>
                <p>
                  Góc {views[config.view].toLowerCase()} · đứng lệch hai bàn chân, giữ yên 3 giây. Chỉ nâng trong tầm thoải mái.
                </p>
                <small>Video được xử lý ngay trên máy bạn.</small>
              </div>
            )}
            {!cam && <div className={styles.chip}><b key={lab.valid}>{lab.valid}</b> đạt</div>}
          </div>
          <MotionFeedback
            preparing={lab.preparing && lab.effectiveCountdown !== undefined}
            countdown={lab.effectiveCountdown}
            prompt={lab.prompt}
            result={lab.recent && { id: lab.recent.end, status: lab.recent.status, reason: lab.recent.reason }}
            starting={lab.starting}
            swing={config.exercise === 'swing'}
          />
          {cam && active && !lab.hasPose && !round.state.expired && <NoPoseBanner />}
          {lab.awaitingStart && lab.effectiveCountdown === undefined && (lab.startMode === 'manual' || lab.startMode === 'punch') && (
            <StartTarget
              mode={lab.startMode}
              hasPose={lab.hasPose}
              x={lab.targetPos.x}
              y={lab.targetPos.y}
              holdProgress={lab.holdProgress}
              hit={lab.targetHit}
              onManualStart={lab.triggerCountdownStart}
            />
          )}
        </div>
        {hud && !over && <Timer round={round} />}
        </div>
      </div>

      {over && <RoundOverlay round={round} preparing={!!lab.preparing} lost={!!sample?.issue} cue={lab.recent?.reason === lab.feedback && lab.recent.status !== 'valid' ? '' : lab.feedback} />}

      <div ref={controlsRef} className={styles.controls} inert={!visible} data-hidden={!visible || undefined} onPointerDown={touch} onKeyDown={touch}>
        {student && !over && <h2 className={styles.exercise}>{names[config.exercise]}</h2>}
        {message ? (
          <p className={styles.cue} data-lost="true" role="alert">
            {message}
          </p>
        ) : (
          (active || !cam) && !over && (
            <p className={styles.cue} data-lost={!!sample?.issue}>
              {lab.feedback}
            </p>
          )
        )}
        {cam && !lab.secure && !message && (
          <p className={styles.cue} data-lost="true">
            Camera chỉ mở được qua HTTPS hoặc localhost.
          </p>
        )}
        {student && !over && (
          <p className={styles.note}>
            {lab.complete ? (
              `Kết thúc · ${round.count} lần đạt`
            ) : cam ? (
              <>
                Mục tiêu · {round.goalReps} lượt trong {round.goalSeconds}s (<TimeLeft round={round} /> còn lại)
              </>
            ) : (
              'Mục tiêu thử · 10 lần trong tầm thoải mái'
            )}
          </p>
        )}
        {lab.progress && (
          <div className={styles.row} role="status">
            <span>Đang phân tích {lab.progress}</span>
            <button type="button" className={clsx(controls.secondary, styles.small)} onClick={() => lab.task.current?.abort()}>
              Hủy
            </button>
          </div>
        )}
        {!active && !student && <Choices lab={lab} />}
        {cam && !active && <Goals lab={lab} />}
        {!cam && (
          <>
            {/* The height chart is the scrubber once there is something to plot. */}
            {lab.analysis && !student ? (
              <Chart samples={lab.analysis.samples} config={config} time={lab.time} seek={lab.seek} reps={lab.all} />
            ) : (
            <input
              className={styles.seek}
              aria-label="Tua video"
              type="range"
              min={0}
              max={lab.duration}
              step={1}
              value={lab.time}
              onChange={(e) => lab.seek(+e.target.value)}
            />
            )}
            <div className={styles.transport}>
              <button
                type="button"
                className={styles.iconButton}
                disabled={!lab.duration || lab.busy}
                aria-label={lab.playing ? 'Tạm dừng' : 'Phát'}
                onClick={() => (lab.playing ? video.current!.pause() : void video.current!.play())}
              >
                {lab.playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </button>
              <button type="button" className={styles.iconButton} aria-label="Về đầu" onClick={() => lab.seek(0)}>
                <RotateCcw aria-hidden="true" />
              </button>
              {!student && (
                <>
                  <button type="button" className={styles.iconButton} aria-label="Lùi một khung" onClick={() => lab.step(-1)}>
                    −1f
                  </button>
                  <button type="button" className={styles.iconButton} aria-label="Tới một khung" onClick={() => lab.step(1)}>
                    +1f
                  </button>
                  <select
                    className={styles.speed}
                    aria-label="Tốc độ"
                    value={lab.speed}
                    onChange={(e) => {
                      lab.rate(+e.target.value)
                      video.current!.playbackRate = +e.target.value
                    }}
                  >
                    {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                      <option key={n} value={n}>
                        {n}×
                      </option>
                    ))}
                  </select>
                  <span className={styles.time}>
                    {seconds(lab.time)} / {seconds(lab.duration)} s
                  </span>
                </>
              )}
            </div>
          </>
        )}
        <div className={styles.dock}>
          {cam && active && (
            <button type="button" className={styles.iconButton} aria-label="Đếm lại (Space)" title="Đếm lại (Space)" onClick={round.reset}>
              <RotateCcw aria-hidden="true" />
            </button>
          )}
          {cam ? (
            <button
              type="button"
              className={clsx(active ? controls.stop : controls.primary, styles.main)}
              disabled={!active && (needsClip || !lab.secure)}
              aria-label={active ? 'Dừng camera' : 'Mở camera'}
              title={active ? 'Dừng camera' : 'Mở camera'}
              onClick={() => (active ? lab.task.current?.abort() : openCamera())}
            >
              {active ? <i aria-hidden="true" /> : <Camera size={22} aria-hidden="true" />}
              {!active && <span>Mở camera</span>}
            </button>
          ) : (
            (!student || !lab.analysis) && (
              <button type="button" className={clsx(controls.primary, styles.main)} disabled={lab.locked || !lab.clip.name} onClick={() => lab.run([lab.clip])}>
                {lab.analysis ? 'Phân tích lại' : 'Phân tích video'}
              </button>
            )
          )}
          {soundButton}
          {full && (
            <button type="button" className={styles.iconButton} aria-label="Cài đặt hình" onClick={onSettings}>
              <SlidersHorizontal aria-hidden="true" />
            </button>
          )}
          {fullButton}
        </div>
        {!active && !student && lab.all.length > 0 && (
          <button type="button" className={clsx(controls.textButton, styles.toResults)} onClick={onResults}>
            Xem kết quả ({lab.all.length} lượt)
          </button>
        )}
      </div>
      <RoundResultModal
        open={cam && round.state.expired && !resultDismissed}
        lab={lab}
        onClose={() => setResultDismissed(true)}
        onRetry={() => {
          setResultDismissed(false)
          round.reset()
        }}
        onDetails={() => {
          setResultDismissed(true)
          onResults()
        }}
      />
    </div>
  )
}
