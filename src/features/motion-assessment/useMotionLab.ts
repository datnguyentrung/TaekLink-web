import { useEffect, useMemo, useRef, useState } from 'react'
import { scan } from './pose'
import { camera, replay, type Live, type Recording } from './session'
import { profile } from './profile'
import type { CanvasOverlayState, Options } from './Visual'
import type { Clip, Config, Rep } from './types'
import { useRound } from './useRound'
import { playMotionSuccessTone } from '../motion-core/motion-feedback-audio'

export const formats = { '9:16': 9 / 16, '3:4': 3 / 4, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, Gốc: 0 }
export type Format = keyof typeof formats
export type StartMode = 'auto' | 'manual' | 'punch'
export const startModeLabels: Record<StartMode, string> = {
  auto: 'Tự động đếm ngược (3-2-1)',
  manual: 'Thủ công bắt đầu',
  punch: 'Chạm để bắt đầu',
}
const readStartMode = (): StartMode => {
  try {
    const saved = localStorage.getItem('motion.camera.startMode')
    if (saved === 'auto' || saved === 'manual' || saved === 'punch') return saved
  } catch {
    /* Private browsing */
  }
  return 'auto'
}
const empty: Clip = { name: '', url: '', exercise: 'raise', view: 'front', fps: 30, rough: '' }
// The sample clips are private recordings that only the dev server lists, so builds are camera-only.
export const localClips = import.meta.env.DEV
export const initial: Options = { skeleton: true, target: true, labels: false, angle: false, raw: false }
type Cache = Record<string, { recording: Recording; config: Config }>
const insecure = 'Trình duyệt chỉ mở camera qua HTTPS hoặc localhost. Hãy mở trang bằng địa chỉ https (ví dụ qua đường hầm) rồi thử lại.'
const problems: Record<string, string> = {
  NotAllowedError: 'Bạn chưa cho phép dùng camera. Mở quyền camera cho trang này trong trình duyệt rồi thử lại.',
  NotFoundError: 'Không tìm thấy camera trên thiết bị này.',
  NotReadableError: 'Camera đang được ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại.',
}
const cameraProblem = (e: unknown) =>
  (e instanceof Error && problems[e.name]) || 'Không mở được camera. ' + (e instanceof Error ? e.message : String(e))

/** Everything Motion Lab does: source, clips, camera session, offline scan and playback. */
export function useMotionLab() {
  const [clips, setClips] = useState<Clip[]>([])
  const [clip, choose] = useState(empty)
  const [config, set] = useState(() => profile(empty.exercise, empty.view))
  const [cache, save] = useState<Cache>({})
  const [tab, show] = useState(0)
  const [student, preview] = useState(false)
  const [cam, source] = useState(true)
  const [front, face] = useState(true)
  const [simVideo, setSimVideo] = useState(false)
  const [delegate, setDelegate] = useState<'CPU' | 'GPU'>('GPU')
  const [scanMaxEdge, setScanMaxEdge] = useState<number>(640)
  const [scanNumPoses, setScanNumPoses] = useState<1 | 2>(1)
  const [scanMode, setScanMode] = useState<'sequential' | 'seek'>('sequential')
  const [actualDelegate, setActualDelegate] = useState<{ mode: 'CPU' | 'GPU'; fallback: boolean } | null>(null)
  const [mirror, flip] = useState(true)
  const [singlePerson, setSinglePerson] = useState(true)
  const [fastShutter, setFastShutter] = useState(true)
  const [startMode, setStartModeState] = useState<StartMode>(readStartMode)
  const [roundArmed, setRoundArmed] = useState(false)
  const [triggerCountdown, setTriggerCountdown] = useState<number | undefined>(undefined)
  const [targetHit, setTargetHit] = useState(false)
  const [holdProgress, setHoldProgress] = useState(0)
  const [hasPose, setHasPose] = useState(false)
  const targetPos = { x: 0.5, y: 0.24 }
  const [roundBaseIndex, setRoundBaseIndex] = useState(0)
  const [frozenReps, setFrozenReps] = useState<Rep[] | null>(null)
  const triggerTimerRef = useRef<number | null>(null)
  const punchHitRef = useRef(false)
  const punchHoldStartRef = useRef<number | null>(null)
  const lastHoldPctRef = useRef(0)
  const startModeRef = useRef<StartMode>(startMode)
  const roundArmedRef = useRef(roundArmed)
  const mirrorRef = useRef(mirror)
  const hasPoseRef = useRef(hasPose)
  useEffect(() => {
    hasPoseRef.current = hasPose
  }, [hasPose])
  useEffect(() => {
    startModeRef.current = startMode
  }, [startMode])
  useEffect(() => {
    roundArmedRef.current = roundArmed
  }, [roundArmed])
  useEffect(() => {
    mirrorRef.current = mirror
  }, [mirror])
  const liveRawCountRef = useRef(0)
  function clearTriggerTimer() {
    if (triggerTimerRef.current !== null) {
      window.clearInterval(triggerTimerRef.current)
      triggerTimerRef.current = null
    }
  }
  function triggerCountdownStart() {
    if (!hasPoseRef.current || roundArmedRef.current || triggerTimerRef.current !== null) return
    setTriggerCountdown(3)
    const started = performance.now()
    triggerTimerRef.current = window.setInterval(() => {
      const left = Math.ceil((3000 - (performance.now() - started)) / 1000)
      if (left <= 0) {
        clearTriggerTimer()
        setTriggerCountdown(undefined)
        setTargetHit(false)
        punchHitRef.current = false
        setRoundBaseIndex(liveRawCountRef.current)
        setFrozenReps(null)
        setRoundArmed(true)
      } else {
        setTriggerCountdown(left)
      }
    }, 100)
  }
  function changeStartMode(next: StartMode) {
    setStartModeState(next)
    try {
      localStorage.setItem('motion.camera.startMode', next)
    } catch {
      /* Session only */
    }
  }
  const [live, stream] = useState<Live>()
  const liveRef = useRef<CanvasOverlayState | undefined>(undefined)
  const liveLogRef = useRef<
    {
      t: number
      dt: number
      latency: number
      dropped: number
      fps: number
      phase: string
      issue: string
      height: number
      angle: number
      reached: boolean
      confidence: number
      side: string
      eventsCount: number
    }[]
  >([])
  const [liveLogCount, setLiveLogCount] = useState(0)
  const [active, start] = useState(false)
  const [options, toggle] = useState<Options>(initial)
  const [time, clock] = useState(0)
  const [duration, length] = useState(0)
  const [format, setFormat] = useState<Format>(() => {
    try {
      const saved = localStorage.getItem('motion.camera.format')
      if (saved && Object.hasOwn(formats, saved)) return saved as Format
    } catch {
      /* Private browsing */
    }
    return '9:16'
  })
  const [size, setSize] = useState({ width: 0, height: 0 })
  function measure(v: HTMLVideoElement) {
    if (v.videoHeight) setSize({ width: v.videoWidth, height: v.videoHeight })
  }
  const angleRef = useRef(0)
  const [rotation, rotate] = useState(0)
  const angle = cam ? rotation : 0
  const sideways = angle % 180 !== 0
  const rawAspect = size.height ? size.width / size.height : 9 / 16
  const aspect = sideways ? 1 / rawAspect : rawAspect
  function turn() {
    angleRef.current = (rotation + 90) % 360
    rotate(angleRef.current)
  }
  const display = cam && formats[format] ? formats[format] : aspect
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const [error, warn] = useState('')
  const [clipsError, setClipsError] = useState('')
  const [progress, report] = useState('')
  const [sound, mute] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const task = useRef<AbortController | null>(null)
  const busy = !!progress
  const locked = active || busy
  const recording = cache[clip.name]?.recording
  const analysis = useMemo(
    () => (recording ? replay(clip, config, recording) : undefined),
    [clip, config, recording],
  )
  const results = useMemo(
    () =>
      tab === 3
        ? clips.flatMap((c) => {
            const item = cache[c.name]
            return item ? [replay(c, item.config, item.recording).result] : []
          })
        : [],
    [cache, clips, tab],
  )
  function select(c: Clip) {
    if (c.name === clip.name) {
      show(0)
      return
    }
    choose(c)
    set(cache[c.name]?.config ?? profile(c.exercise, c.view))
    show(0)
    clock(0)
    rate(1)
    play(false)
    warn('')
    length(0)
  }
  useEffect(() => {
    const controller = new AbortController()
    if (localClips) fetch('/__motion/clips', { signal: controller.signal })
      .then((r) => r.json())
      .then((list: Clip[]) => {
        setClips(list)
        if (list.length) {
          choose(list[0])
          set(profile(list[0].exercise, list[0].view))
        } else setClipsError('Chưa có video MP4 trong public/video_test_task.')
      })
      .catch(() => {
        if (!controller.signal.aborted) setClipsError('Không đọc được danh sách video cục bộ.')
      })
    const close = () => task.current?.abort()
    window.addEventListener('pagehide', close)
    return () => {
      controller.abort()
      close()
      void audio.current?.close()
      window.removeEventListener('pagehide', close)
    }
  }, [])
  async function run(list: Clip[]) {
    video.current?.pause()
    warn('')
    const job = (task.current = new AbortController())
    try {
      for (const [i, c] of list.entries()) {
        const cfg =
          c.name === clip.name &&
          (list.length === 1 || (config.exercise === c.exercise && config.view === c.view))
            ? config
            : profile(c.exercise, c.view)
        const update = (
          n: number,
          stats?: { decodeMs: number; inferMs: number; count: number; total: number },
        ) => {
          const base = i + 1 + '/' + list.length + ' · ' + Math.round(100 * n) + '%'
          if (!stats || stats.count === 0) return report(base)
          const avgDecode = (stats.decodeMs / stats.count).toFixed(0)
          const avgInfer = (stats.inferMs / stats.count).toFixed(0)
          report(`${base} · Seek ${avgDecode}ms · AI ${avgInfer}ms (${stats.count}/${stats.total})`)
        }
        update(0)
        const recording = await scan(c, job.signal, update, delegate, {
          maxEdge: scanMaxEdge,
          numPoses: scanNumPoses,
          mode: scanMode,
        })
        save((prev) => ({ ...prev, [c.name]: { config: cfg, recording } }))
      }
      if (list.length === 1 && list[0] === clip && tab !== 3) seek(0)
    } catch (e) {
      if (!job.signal.aborted) warn('Không phân tích được video. Kiểm tra mô hình và tệp video. ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      report('')
    }
  }
  // A simulated camera plays a local clip, so it needs no secure context.
  const secure = window.isSecureContext || simVideo
  async function begin() {
    if (!secure) return warn(insecure)
    const job = (task.current = new AbortController())
    warn('')
    stream(undefined)
    liveRef.current = undefined
    liveLogRef.current = []
    setLiveLogCount(0)
    setActualDelegate(null)
    clearTriggerTimer()
    punchHitRef.current = false
    punchHoldStartRef.current = null
    lastHoldPctRef.current = 0
    setHoldProgress(0)
    setTargetHit(false)
    setHasPose(false)
    setTriggerCountdown(undefined)
    setRoundBaseIndex(0)
    setFrozenReps(null)
    setRoundArmed(startMode === 'auto')
    liveRawCountRef.current = 0
    round.clear()
    start(true)
    try {
      await camera(
        video.current!,
        config,
        front,
        job.signal,
        (next) => {
          setLiveLogCount(liveLogRef.current.length)
          stream(next)
        },
        () => angleRef.current,
        simVideo ? clip.url : undefined,
        delegate,
        (mode, fallback) => setActualDelegate({ mode, fallback }),
        {
          singlePerson,
          fastShutter,
          calibrationMs: startMode === 'auto' ? 3000 : 0,
          enableDualPipeline: false,
          enableTelemetry: true,
          onVisualUpdate: (next) => {
            liveRawCountRef.current = next.reps.length
            const prev = liveLogRef.current.at(-1)
            liveLogRef.current.push({
              t: Number(next.frame.t.toFixed(2)),
              dt: prev ? Number((next.frame.t - prev.t).toFixed(2)) : 0,
              latency: Number(next.frame.latency.toFixed(2)),
              dropped: next.dropped,
              fps: Number(next.fps.toFixed(2)),
              phase: next.sample.phase,
              issue: next.sample.issue,
              height: Number(next.sample.height.toFixed(4)),
              angle: Number(next.sample.angle.toFixed(2)),
              reached: next.sample.reached,
              confidence: Number(next.sample.confidence.toFixed(4)),
              side: next.sample.side,
              eventsCount: next.sample.events.length,
            })
            // Always show the skeleton while live camera runs so the user can test framing before countdown finishes.
            liveRef.current = {
              sample: next.sample,
              frame: next.frame,
              visualFrame: next.visualFrame,
            }
            const detected = next.frame.people.length === 1 && !next.sample.issue
            if (detected !== hasPoseRef.current) {
              hasPoseRef.current = detected
              setHasPose(detected)
            }
            // Punch-to-start: hold either hand inside the fixed upper-center target for 2 seconds.
            if (
              detected &&
              startModeRef.current === 'punch' &&
              !roundArmedRef.current &&
              !punchHitRef.current
            ) {
              const p = next.frame.people[0]
              const targetX = 0.5
              const targetY = 0.24
              const hitRadius = 0.13
              const HOLD_MS = 2000
              const hands = [p[15], p[16], p[19], p[20]].filter(Boolean)
              const inside = hands.some((h) => {
                const vis = Math.min(h.visibility ?? 1, h.presence ?? 1)
                if (vis < 0.4) return false
                const hx = mirrorRef.current ? 1 - h.x : h.x
                const hy = h.y
                return Math.hypot(hx - targetX, hy - targetY) <= hitRadius
              })
              if (inside) {
                const nowMs = performance.now()
                if (punchHoldStartRef.current === null) punchHoldStartRef.current = nowMs
                const progress = Math.min(1, (nowMs - punchHoldStartRef.current) / HOLD_MS)
                const pct = Math.round(progress * 100)
                if (pct !== lastHoldPctRef.current) {
                  lastHoldPctRef.current = pct
                  setHoldProgress(progress)
                }
                if (progress >= 1) {
                  punchHitRef.current = true
                  punchHoldStartRef.current = null
                  setHoldProgress(1)
                  setTargetHit(true)
                  if (audio.current && sound) playMotionSuccessTone(audio.current)
                  window.setTimeout(() => triggerCountdownStart(), 180)
                }
              } else if (punchHoldStartRef.current !== null || lastHoldPctRef.current !== 0) {
                punchHoldStartRef.current = null
                lastHoldPctRef.current = 0
                setHoldProgress(0)
              }
            } else if (punchHoldStartRef.current !== null || lastHoldPctRef.current !== 0) {
              punchHoldStartRef.current = null
              lastHoldPctRef.current = 0
              setHoldProgress(0)
            }
          },
        },
      )
    } catch (e) {
      if (!job.signal.aborted) warn(cameraProblem(e))
    } finally {
      start(false)
    }
  }
  useEffect(() => {
    if (!playing || cam) return
    const el = video.current!
    let id = 0
    const useMedia = !!el.requestVideoFrameCallback
    const tick = (_: number, meta?: VideoFrameCallbackMetadata) => {
      clock((meta?.mediaTime ?? el.currentTime) * 1000)
      id = useMedia ? el.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)
    }
    tick(0)
    return () => (useMedia ? el.cancelVideoFrameCallback(id) : cancelAnimationFrame(id))
  }, [playing, cam])
  function seek(t: number) {
    const el = video.current!
    el.pause()
    el.currentTime = Math.max(0, Math.min(duration, t)) / 1000
    clock(el.currentTime * 1000)
  }
  const index = recording?.frames.findLastIndex((f) => f.t <= time + 0.01) ?? -1
  const sample = cam ? live?.sample : analysis?.samples[index]
  const frame = cam ? live?.frame : recording?.frames[index]
  const rawAll = cam ? (live?.reps ?? []) : (analysis?.result.reps ?? [])
  const rawReps = cam ? rawAll : rawAll.filter((r) => r.end <= time + 0.01)
  const rawValid = rawReps.filter((r) => r.status === 'valid').length
  const liveReady =
    cam && active && live?.startedAt !== undefined && (startMode === 'auto' || roundArmed)
  const round = useRound({ valid: rawValid, cam, active, ready: liveReady })
  // Freeze displayed round reps when time expires so overview "Đạt" always matches the final round score.
  useEffect(() => {
    if (!cam) return
    if (round.state.expired) {
      setFrozenReps((prev) => prev ?? rawAll.slice(roundBaseIndex))
    } else if (round.state.startedAt === null) {
      setFrozenReps(null)
    }
  }, [cam, round.state.expired, round.state.startedAt, rawAll, roundBaseIndex])
  // Keep round-scoped slice in sync when user manually resets the round.
  const lastPulseRef = useRef(round.state.pulse)
  useEffect(() => {
    if (round.state.pulse !== lastPulseRef.current) {
      lastPulseRef.current = round.state.pulse
      setRoundBaseIndex(rawAll.length)
      setFrozenReps(null)
    }
  }, [round.state.pulse, rawAll.length])
  useEffect(() => () => clearTriggerTimer(), [])
  const all = cam ? (frozenReps ?? rawAll.slice(roundBaseIndex)) : rawAll
  const reps = cam ? all : rawReps
  const valid = reps.filter((r) => r.status === 'valid').length
  const last = reps.at(-1)
  const now = cam ? (frame?.t ?? 0) : time
  const recent =
    (cam ? active : playing) && last && now - last.end < 850 && now >= last.end ? last : undefined
  const awaitingStart = cam && active && startMode !== 'auto' && !roundArmed
  const effectiveCountdown = startMode === 'auto' ? live?.countdown : triggerCountdown
  const preparing = cam && active && (startMode === 'auto' ? live?.startedAt === undefined : !roundArmed)
  const starting = cam && active && liveReady && now - (live?.startedAt ?? now) < 900
  const prompt = cam
    ? active
      ? (live?.prompt ?? 'Đang mở camera…')
      : 'Đứng trong khung, để lộ cả hai cổ chân'
    : ''
  const feedback =
    prompt ||
    sample?.issue ||
    (sample?.reached ? sample.feedback : recent?.reason) ||
    sample?.feedback ||
    'Phân tích video để xem hướng dẫn'
  const prior = useRef(0)
  const priorConfig = useRef(config)
  useEffect(() => {
    if (
      config === priorConfig.current &&
      valid > prior.current &&
      sound &&
      (cam ? active : playing) &&
      audio.current
    ) {
      playMotionSuccessTone(audio.current)
    }
    priorConfig.current = config
    prior.current = valid
  }, [valid, sound, cam, active, playing, config])
  function exportLiveLog() {
    const samples = liveLogRef.current
    if (!samples.length) return
    const latencies = samples.map((s) => s.latency)
    const avgLatencyMs = latencies.reduce((a, b) => a + b, 0) / latencies.length
    const maxLatencyMs = Math.max(...latencies)
    const payload = {
      source: simVideo ? 'simulated-video' : 'camera',
      clipName: simVideo ? clip.name : null,
      requestedDelegate: delegate,
      actualDelegate: actualDelegate?.mode ?? delegate,
      delegateFallback: actualDelegate?.fallback ?? false,
      exercise: config.exercise,
      view: config.view,
      config,
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      summary: {
        processed: live?.processed ?? samples.length,
        dropped: live?.dropped ?? samples.at(-1)?.dropped ?? 0,
        finalFps: Number((live?.fps ?? samples.at(-1)?.fps ?? 0).toFixed(2)),
        avgLatencyMs: Number(avgLatencyMs.toFixed(2)),
        maxLatencyMs: Number(maxLatencyMs.toFixed(2)),
        repCount: live?.reps.length ?? 0,
        validCount: live?.reps.filter((r) => r.status === 'valid').length ?? 0,
      },
      reps: live?.reps ?? [],
      samples,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const tag = simVideo ? clip.name.replace(/\.[^.]+$/, '') : 'camera'
    a.href = url
    a.download = `motion-log-${tag}-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  const complete = cam ? live && !active : duration > 0 && time >= duration - 1
  const fps = cam ? live?.fps : analysis ? 1000 / analysis.result.latency : 0
  const step = (n: number) => {
    const pts = clip.ptsMs
    if (!pts) return seek(time + (n * 1000) / clip.fps)
    const i = pts.findLastIndex((t) => t <= time + 0.01)
    seek(pts[Math.min(pts.length - 1, Math.max(0, i + n))] + 0.1)
  }
  function changeFormat(next: Format) {
    setFormat(next)
    try {
      localStorage.setItem('motion.camera.format', next)
    } catch {
      /* Session only */
    }
  }
  function toggleSound() {
    if (!sound) {
      audio.current ??= new AudioContext()
      void audio.current.resume()
    }
    mute(!sound)
  }
  function changeSource(next: boolean) {
    if (next === cam) return
    setSize({ width: 0, height: 0 })
    source(next)
    show(0)
    flip(next && !simVideo && front)
    stream(undefined)
    round.clear()
    clock(0)
    play(false)
    warn('')
    rate(1)
    length(0)
  }
  return {
    clips, clip, select, config, set, tab, show, student, preview, cam, changeSource, front, face, simVideo, setSimVideo,
    delegate, setDelegate, scanMaxEdge, setScanMaxEdge, scanNumPoses, setScanNumPoses, scanMode, setScanMode,
    actualDelegate, setActualDelegate, mirror, flip, singlePerson, setSinglePerson, fastShutter, setFastShutter,
    startMode, changeStartMode, awaitingStart, hasPose, targetHit, holdProgress, targetPos, effectiveCountdown, triggerCountdownStart,
    live, stream, liveRef, liveLogCount, exportLiveLog, active, begin, run, task, video, clipsError, secure,
    options, toggle, time, clock, duration, length, format, changeFormat, size, measure, angle, rotate: turn, sideways,
    aspect, display, playing, play, speed, rate, error, warn, progress, busy, locked, sound, toggleSound, recording,
    analysis, results, seek, step, sample, frame, all, reps, valid, round, recent, preparing, starting, prompt,
    feedback, complete, fps,
  }
}

export type MotionLabState = ReturnType<typeof useMotionLab>
