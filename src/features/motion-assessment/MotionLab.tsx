import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Camera,
  Maximize,
  Minimize,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { scan } from './pose'
import { camera, replay, type Live, type Recording } from './session'
import { Profiles } from './Profiles'
import { profile, names, views } from './profile'
import { Annotations, Benchmark } from './Review'
import { CanvasOverlay, Chart, Overlay, type CanvasOverlayState, type Options } from './Visual'
import type { Clip, Config, Exercise, Rep, View } from './types'
import { MotionFeedback } from '../motion-core/MotionFeedback'
import { playMotionSuccessTone } from '../motion-core/motion-feedback-audio'
import './lab.css'

const formats = { '9:16': 9 / 16, '3:4': 3 / 4, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, Gốc: 0 }
type Format = keyof typeof formats
const empty: Clip = { name: '', url: '', exercise: 'raise', view: 'front', fps: 30, rough: '' }
const seconds = (ms: number) => (ms / 1000).toFixed(2)
const status = { valid: 'Đạt', invalid: 'Chưa đạt', unscorable: 'Thiếu dữ liệu' }
const optionsText = {
  skeleton: 'Khung xương',
  target: 'Mốc',
  labels: 'Tên khớp',
  angle: 'Góc gối',
  raw: 'Điểm thô',
}
// The sample clips are private recordings that only the dev server lists, so builds are camera-only.
const localClips = import.meta.env.DEV
const tabs = ['Phân tích', 'Thông số', 'Gán nhãn', 'Benchmark']
const initial = { skeleton: true, target: true, labels: false, angle: false, raw: false }
type Cache = Record<string, { recording: Recording; config: Config }>

function countPairs(reps: Rep[]) {
  let pairs = 0,
    prev: Rep | undefined
  for (const rep of reps) {
    if (prev && prev.side !== rep.side && rep.metrics.alternating === 1) {
      pairs++
      prev = undefined
    } else prev = rep
  }
  return pairs
}
function Timeline({ reps, seek }: { reps: Rep[]; seek?: (t: number) => void }) {
  return (
    <div className="ml-log">
      {reps.map((r, i) => (
        <details key={i}>
          <summary>
            <span className={r.status}>{status[r.status]}</span> {r.side === 'left' ? 'Trái' : 'Phải'} ·{' '}
            {seconds(r.peak)} s · {r.reason}
          </summary>
          <div className="ml-row">
            {[r.start, r.peak, r.end].map((t, k) => (
              <button key={k} disabled={!seek} onClick={() => seek?.(t)}>
                {['Đầu', 'Đỉnh', 'Cuối'][k]} {seconds(t)} s
              </button>
            ))}
          </div>
          <p>
            {Object.entries(r.metrics)
              .map(([k, v]) => k + ' ' + v.toFixed(2))
              .join(' · ')}
          </p>
        </details>
      ))}
    </div>
  )
}

export default function MotionLab() {
  const [clips, setClips] = useState<Clip[]>([])
  const [clip, choose] = useState(empty)
  const [config, set] = useState(() => profile(empty.exercise, empty.view))
  const [cache, save] = useState<Cache>({})
  const [tab, show] = useState(0)
  const [student, preview] = useState(false)
  const [cam, source] = useState(true)
  const [front, face] = useState(true)
  const [simVideo, setSimVideo] = useState(false)
  const [delegate, setDelegate] = useState<'CPU' | 'GPU'>('CPU')
  const [scanMaxEdge, setScanMaxEdge] = useState<number>(640)
  const [scanNumPoses, setScanNumPoses] = useState<1 | 2>(1)
  const [scanMode, setScanMode] = useState<'sequential' | 'seek'>('sequential')
  const [actualDelegate, setActualDelegate] = useState<{ mode: 'CPU' | 'GPU'; fallback: boolean } | null>(null)
  const [mirror, flip] = useState(true)
  const [singlePerson, setSinglePerson] = useState(true)
  const [fastShutter, setFastShutter] = useState(true)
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
  const [goalSeconds, setGoalSeconds] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('motion.camera.goalSeconds'))
      if (Number.isFinite(saved) && saved >= 1) return Math.round(saved)
    } catch {
      /* Private browsing */
    }
    return 30
  })
  const [goalReps, setGoalReps] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('motion.camera.goalReps'))
      if (Number.isFinite(saved) && saved >= 1) return Math.round(saved)
    } catch {
      /* Private browsing */
    }
    return 10
  })
  const [countOffset, setCountOffset] = useState(0)
  const [roundStartedAt, setRoundStartedAt] = useState<number | null>(null)
  const [remainingMs, setRemainingMs] = useState(() => goalSeconds * 1000)
  const [roundExpired, setRoundExpired] = useState(false)
  const [frozenCount, setFrozenCount] = useState<number | null>(null)
  const [resetPulse, setResetPulse] = useState(0)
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
  const rotateButton = cam && (
    <button
      aria-label="Xoay camera"
      onClick={() => {
        angleRef.current = (rotation + 90) % 360
        rotate(angleRef.current)
      }}
    >
      ↻ {angle}°
    </button>
  )
  const display = cam && formats[format] ? formats[format] : aspect
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const [error, warn] = useState('')
  const [progress, report] = useState('')
  const [sound, mute] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const screen = useRef<HTMLDivElement>(null)
  const [expanded, expand] = useState(false)
  useEffect(() => {
    const sync = () =>
      expand(!!document.fullscreenElement && document.fullscreenElement === screen.current)
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) expand(false)
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', exit)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', exit)
    }
  }, [])
  async function fullscreen() {
    if (expanded) {
      if (document.fullscreenElement) await document.exitFullscreen()
      expand(false)
    } else {
      try {
        await screen.current!.requestFullscreen()
      } catch {
        expand(true)
      }
    }
  }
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
        } else warn('Chưa có video MP4 trong public/video_test_task.')
      })
      .catch(() => {
        if (!controller.signal.aborted) warn('Không đọc được danh sách video cục bộ.')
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
      if (!job.signal.aborted) warn('Kiểm tra mô hình và video. ' + String(e))
    } finally {
      report('')
    }
  }
  async function begin() {
    const job = (task.current = new AbortController())
    warn('')
    stream(undefined)
    liveRef.current = undefined
    liveLogRef.current = []
    setLiveLogCount(0)
    setActualDelegate(null)
    setCountOffset(0)
    setRoundStartedAt(null)
    setRemainingMs(goalSeconds * 1000)
    setRoundExpired(false)
    setFrozenCount(null)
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
          enableDualPipeline: false,
          enableTelemetry: true,
          onVisualUpdate: (next) => {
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
            liveRef.current =
              next.startedAt !== undefined
                ? {
                    sample: next.sample,
                    frame: next.frame,
                    visualFrame: next.visualFrame,
                  }
                : undefined
          },
        },
      )
    } catch (e) {
      if (!job.signal.aborted) warn('Không thể mở camera. ' + String(e))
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
  const all = cam ? (live?.reps ?? []) : (analysis?.result.reps ?? [])
  const reps = cam ? all : all.filter((r) => r.end <= time + 0.01)
  const valid = reps.filter((r) => r.status === 'valid').length
  const validRef = useRef(valid)
  const countOffsetRef = useRef(countOffset)
  const goalSecondsRef = useRef(goalSeconds)
  const liveReady = cam && active && live?.startedAt !== undefined
  const liveReadyRef = useRef(liveReady)
  useLayoutEffect(() => {
    validRef.current = valid
    countOffsetRef.current = countOffset
    goalSecondsRef.current = goalSeconds
    liveReadyRef.current = liveReady
  })

  function updateGoalSeconds(nextRaw: number) {
    const next = Math.max(1, Math.min(3600, Math.round(Number.isFinite(nextRaw) ? nextRaw : 1)))
    setGoalSeconds(next)
    try {
      localStorage.setItem('motion.camera.goalSeconds', String(next))
    } catch {
      /* Session only */
    }
    if (roundStartedAt === null || roundExpired) {
      setRemainingMs(next * 1000)
    }
  }
  function updateGoalReps(nextRaw: number) {
    const next = Math.max(1, Math.min(999, Math.round(Number.isFinite(nextRaw) ? nextRaw : 1)))
    setGoalReps(next)
    try {
      localStorage.setItem('motion.camera.goalReps', String(next))
    } catch {
      /* Session only */
    }
  }
  function resetRound() {
    setCountOffset(validRef.current)
    setFrozenCount(null)
    setRoundExpired(false)
    setRemainingMs(goalSecondsRef.current * 1000)
    setRoundStartedAt(liveReadyRef.current ? performance.now() : null)
    setResetPulse((n) => n + 1)
  }

  // Leaving the live camera ends the running round.
  if ((!cam || !active) && roundStartedAt !== null) setRoundStartedAt(null)

  useEffect(() => {
    if (!cam || !active) return
    if (liveReady && roundStartedAt === null && !roundExpired) {
      setCountOffset(validRef.current)
      setFrozenCount(null)
      setRemainingMs(goalSecondsRef.current * 1000)
      setRoundStartedAt(performance.now())
    }
  }, [cam, active, liveReady, roundStartedAt, roundExpired])

  useEffect(() => {
    if (!cam || !active || roundStartedAt === null || roundExpired) return
    const targetMs = goalSeconds * 1000
    const tick = () => {
      const left = Math.max(0, targetMs - (performance.now() - roundStartedAt))
      setRemainingMs(left)
      if (left <= 0) {
        setRoundExpired(true)
        setFrozenCount(Math.max(0, validRef.current - countOffsetRef.current))
      }
    }
    tick()
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [cam, active, roundStartedAt, roundExpired, goalSeconds])

  useEffect(() => {
    if (!cam) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      e.preventDefault()
      resetRound()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cam])

  const countedValid = Math.max(0, valid - countOffset)
  const displayCount = cam ? (frozenCount !== null ? frozenCount : countedValid) : valid
  const goalMet = cam && displayCount >= goalReps
  const goalProgress = Math.min(1, displayCount / Math.max(1, goalReps))
  const remainingLabel =
    remainingMs < 10_000 ? `${(Math.max(0, remainingMs) / 1000).toFixed(1)}s` : `${Math.ceil(remainingMs / 1000)}s`
  const last = reps.at(-1)
  const now = cam ? (frame?.t ?? 0) : time
  const recent =
    (cam ? active : playing) && last && now - last.end < 850 && now >= last.end ? last : undefined
  const preparing = cam && active && live?.startedAt === undefined
  const starting = cam && active && live?.startedAt !== undefined && now - live.startedAt < 900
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
  function changeSource(next: boolean) {
    if (next === cam) return
    setSize({ width: 0, height: 0 })
    source(next)
    show(0)
    flip(next && !simVideo && front)
    stream(undefined)
    setCountOffset(0)
    setRoundStartedAt(null)
    setRemainingMs(goalSeconds * 1000)
    setRoundExpired(false)
    setFrozenCount(null)
    clock(0)
    play(false)
    warn('')
    rate(1)
    length(0)
  }
  return (
    <main className={'ml ' + (student ? 'ml-student' : '')}>
      <header>
        <div className="ml-row">
          <Activity size={26} />
          <strong>TaekLink</strong>
          <span>Motion Lab</span>
        </div>
        <button
          onClick={() => {
            preview(!student)
            show(0)
          }}
        >
          {student ? 'Về phòng lab' : 'Học viên'}
        </button>
      </header>
      <div className="ml-body">
        {!student && (
          <nav className="ml-row">
            {localClips && ['Video', 'Camera'].map((v, i) => (
              <button
                key={v}
                disabled={locked}
                aria-pressed={cam === !!i}
                onClick={() => changeSource(!!i)}
              >
                {v}
              </button>
            ))}
            <span>Chỉ trên máy · R&D 5.0</span>
          </nav>
        )}
        {!cam && error && <p role="alert">{error}</p>}
        {!student && (
          <div className="ml-select">
            {!cam ? (
              <label>
                Video thử nghiệm
                <select
                  disabled={locked}
                  value={clip.name}
                  onChange={(e) => select(clips.find((c) => c.name === e.target.value)!)}
                >
                  {clips.map((c) => (
                    <option key={c.name}>{c.name}</option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label>
                  Camera
                  <select
                    disabled={locked}
                    value={simVideo ? 'video' : front ? 'front' : 'rear'}
                    onChange={(e) => {
                      const v = e.target.value
                      if (v === 'video') {
                        setSimVideo(true)
                        flip(false)
                      } else {
                        setSimVideo(false)
                        face(v === 'front')
                        flip(v === 'front')
                      }
                      stream(undefined)
                    }}
                  >
                    <option value="front">Trước</option>
                    <option value="rear">Sau</option>
                    {localClips && <option value="video">Video (giả lập)</option>}
                  </select>
                </label>
                {simVideo && (
                  <label>
                    Video thử nghiệm
                    <select
                      disabled={locked}
                      value={clip.name}
                      onChange={(e) => select(clips.find((c) => c.name === e.target.value)!)}
                    >
                      {clips.map((c) => (
                        <option key={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            <label>
              Xử lý
              <select
                disabled={locked}
                value={delegate}
                onChange={(e) => {
                  setDelegate(e.target.value as 'CPU' | 'GPU')
                  setActualDelegate(null)
                }}
              >
                <option value="CPU">CPU</option>
                <option value="GPU">GPU</option>
              </select>
            </label>
            {!cam && (
              <>
                <label>
                  Chế độ quét
                  <select
                    disabled={locked}
                    value={scanMode}
                    onChange={(e) => setScanMode(e.target.value as 'sequential' | 'seek')}
                  >
                    <option value="sequential">Tuần tự (không seek)</option>
                    <option value="seek">Seek từng PTS</option>
                  </select>
                </label>
                <label>
                  Độ phân giải AI
                  <select
                    disabled={locked}
                    value={scanMaxEdge}
                    onChange={(e) => setScanMaxEdge(Number(e.target.value))}
                  >
                    <option value={640}>640px (nhanh)</option>
                    <option value={480}>480px (rất nhanh)</option>
                    <option value={0}>Gốc</option>
                  </select>
                </label>
                <label>
                  Số người
                  <select
                    disabled={locked}
                    value={scanNumPoses}
                    onChange={(e) => setScanNumPoses(Number(e.target.value) as 1 | 2)}
                  >
                    <option value={1}>1 người (nhanh)</option>
                    <option value={2}>2 người (kiểm tra trùng)</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Bài tập
              <select
                disabled={locked}
                value={config.exercise}
                onChange={(e) => {
                  set(profile(e.target.value as Exercise, config.view))
                  stream(undefined)
                }}
              >
                {Object.entries(names).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Góc nhìn
              <select
                disabled={locked}
                value={config.view}
                onChange={(e) => {
                  set(profile(config.exercise, e.target.value as View))
                  stream(undefined)
                }}
              >
                {Object.entries(views).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {progress && (
          <div className="ml-row">
            <strong>Đang phân tích {progress}</strong>
            <button onClick={() => task.current?.abort()}>Hủy</button>
          </div>
        )}
        <div className="ml-grid">
          <section className="ml-stage">
            {student && <h2>{names[config.exercise]}</h2>}
            {cam && (
              <div className="ml-row">
                <label>
                  Khung hình{' '}
                  <select
                    value={format}
                    onChange={(e) => {
                      const next = e.target.value as Format
                      setFormat(next)
                      try {
                        localStorage.setItem('motion.camera.format', next)
                      } catch {
                        /* Session only */
                      }
                    }}
                  >
                    {Object.keys(formats).map((f) => (
                      <option key={f} value={f}>
                        {f === 'Gốc' ? 'Gốc · tự động' : f}
                      </option>
                    ))}
                  </select>
                </label>
                {rotateButton}
                <label>
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={singlePerson}
                    onChange={(e) => setSinglePerson(e.target.checked)}
                  />{' '}
                  1 người (nhanh hơn)
                </label>
                <label>
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={fastShutter}
                    onChange={(e) => setFastShutter(e.target.checked)}
                  />{' '}
                  Ưu tiên 60fps / màn trập nhanh
                </label>
                <label className="ml-goal-input">
                  Giây{' '}
                  <input
                    type="number"
                    min={1}
                    max={3600}
                    step={1}
                    value={goalSeconds}
                    onChange={(e) => updateGoalSeconds(Number(e.target.value))}
                  />
                </label>
                <label className="ml-goal-input">
                  Lượt{' '}
                  <input
                    type="number"
                    min={1}
                    max={999}
                    step={1}
                    value={goalReps}
                    onChange={(e) => updateGoalReps(Number(e.target.value))}
                  />
                </label>
                <button type="button" onClick={resetRound} title="Reset số lần đã đếm (phím Space)">
                  <RotateCcw />
                  Reset (Space)
                </button>
                {active && size.width > 0 && (
                  <small>
                    Camera {size.width} × {size.height}
                    {Math.abs(display - aspect) > 0.001
                      ? display < aspect
                        ? ' · Cắt hai bên'
                        : ' · Cắt trên dưới'
                      : ''}
                  </small>
                )}
              </div>
            )}
            <div ref={screen} className={expanded ? 'ml-screen ml-expanded' : 'ml-screen'}>
              <div
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  aspectRatio: display,
                  width: 'min(100%, ' + display * (expanded ? 100 : cam ? 68 : 56) + 'dvh)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%,-50%)',
                    width: Math.max(1, aspect / display) * 100 + '%',
                    height: Math.max(1, display / aspect) * 100 + '%',
                  }}
                >
                  <video
                    key={cam ? 'camera' : clip.name}
                    ref={video}
                    muted
                    playsInline
                    preload="auto"
                    src={cam ? undefined : clip.url || undefined}
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '50%',
                      width: sideways ? 100 / aspect + '%' : '100%',
                      height: sideways ? 100 * aspect + '%' : '100%',
                      display: 'block',
                      maxWidth: 'none',
                      transform:
                        'translate(-50%,-50%) scaleX(' +
                        (mirror ? -1 : 1) +
                        ') rotate(' +
                        angle +
                        'deg)',
                    }}
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget
                      measure(v)
                      if (!cam) length(v.duration * 1000)
                    }}
                    onResize={(e) => {
                      const v = e.currentTarget
                      if (v.videoHeight) measure(v)
                    }}
                    onPlay={() => play(true)}
                    onPause={(e) => {
                      play(false)
                      if (!cam) clock(e.currentTarget.currentTime * 1000)
                    }}
                    onEnded={() => {
                      if (!cam) clock(duration)
                    }}
                  />
                  {cam ? (
                    <CanvasOverlay
                      stateRef={liveRef}
                      active={active}
                      options={
                        preparing
                          ? { ...options, target: false, skeleton: !student && options.skeleton }
                          : student
                            ? { ...initial, skeleton: false }
                            : options
                      }
                      mirror={mirror}
                    />
                  ) : (
                    <Overlay
                      sample={sample}
                      frame={frame}
                      options={student ? { ...initial, skeleton: false } : options}
                      mirror={mirror}
                    />
                  )}
                </div>
              </div>
              {cam && !active && (
                <div className="ml-guide">
                  <svg
                    viewBox="0 0 100 180"
                    width="94"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5"
                    strokeLinecap="round"
                  >
                    <circle cx="50" cy="23" r="13" />
                    <path d="M50 40V96L30 157M50 96L70 157M13 89L30 51H70L87 89" />
                  </svg>
                </div>
              )}
              <button
                className="ml-expand"
                aria-label={expanded ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
                onClick={fullscreen}
              >
                {expanded ? <Minimize /> : <Maximize />}
              </button>
              <MotionFeedback
                preparing={preparing}
                countdown={live?.countdown}
                prompt={prompt}
                result={recent && { id: recent.end, status: recent.status, reason: recent.reason }}
                starting={starting}
                swing={config.exercise === 'swing'}
              />
              {expanded && (
                <div className="ml-tools">
                  {rotateButton}
                  {cam && (
                    <>
                      <label className="ml-goal-input" aria-label="Số giây mục tiêu">
                        Giây{' '}
                        <input
                          type="number"
                          min={1}
                          max={3600}
                          step={1}
                          value={goalSeconds}
                          onChange={(e) => updateGoalSeconds(Number(e.target.value))}
                        />
                      </label>
                      <label className="ml-goal-input" aria-label="Số lượt mục tiêu">
                        Lượt{' '}
                        <input
                          type="number"
                          min={1}
                          max={999}
                          step={1}
                          value={goalReps}
                          onChange={(e) => updateGoalReps(Number(e.target.value))}
                        />
                      </label>
                      <button type="button" onClick={resetRound} title="Reset số lần đã đếm (phím Space)">
                        <RotateCcw />
                        Reset (Space)
                      </button>
                    </>
                  )}
                  <span>{error || progress || feedback}</span>
                  {cam ? (
                    <button onClick={() => (active ? task.current?.abort() : void begin())}>
                      {active ? 'Dừng camera' : 'Mở camera'}
                    </button>
                  ) : (
                    <button
                      disabled={!duration || busy}
                      onClick={() => (playing ? video.current!.pause() : void video.current!.play())}
                    >
                      {playing ? 'Tạm dừng' : 'Phát'}
                    </button>
                  )}
                </div>
              )}
              {cam ? (
                <>
                  <div
                    className="ml-count ml-count-goal ml-count-left"
                    data-met={goalMet}
                    data-expired={roundExpired}
                    data-pulse={resetPulse}
                  >
                    <span className="ml-count-reps">
                      <b key={`${resetPulse}-${displayCount}`}>{displayCount}</b>
                      <small>/{goalReps} lượt</small>
                    </span>
                    <div className="ml-count-bar" aria-hidden="true">
                      <span style={{ width: `${goalProgress * 100}%` }} />
                    </div>
                    <div className="ml-count-meta">
                      {roundExpired
                        ? goalMet
                          ? 'Đạt mục tiêu!'
                          : `Thiếu ${Math.max(0, goalReps - displayCount)} lượt`
                        : goalMet
                          ? 'Đạt mục tiêu! · Space để reset'
                          : preparing
                            ? 'Chờ sẵn sàng…'
                            : 'Space để reset'}
                    </div>
                  </div>
                  <div
                    className="ml-count ml-count-timer-box ml-count-right"
                    data-low={remainingMs <= 5000 && !roundExpired}
                    data-expired={roundExpired}
                    data-met={goalMet}
                  >
                    <b>{remainingLabel}</b>
                    <div className="ml-count-meta">
                      {roundExpired ? 'Hết giờ' : `Mục tiêu ${goalSeconds}s`}
                    </div>
                  </div>
                </>
              ) : (
                <div className="ml-count">
                  <b key={valid}>{valid}</b> đạt{' '}
                </div>
              )}
            </div>
            <div className="ml-cue" data-lost={!!sample?.issue || (cam && !!error)}>
              {cam && error ? <span role="alert">{error}</span> : feedback}
            </div>
            {student && (
              <>
                <progress max={cam ? goalReps : 10} value={displayCount} />
                <p>
                  {complete
                    ? 'Kết thúc · ' + displayCount + ' lần đạt'
                    : cam
                      ? `Mục tiêu · ${goalReps} lượt trong ${goalSeconds}s (${remainingLabel} còn lại)`
                      : 'Mục tiêu thử · 10 lần trong tầm thoải mái'}
                </p>
              </>
            )}
            {!cam && (
              <>
                <input
                  aria-label="Tua video"
                  type="range"
                  min={0}
                  max={duration}
                  step={1}
                  value={time}
                  onChange={(e) => seek(+e.target.value)}
                />
                <div className="ml-row">
                  <button
                    className="ml-go"
                    disabled={!duration || busy}
                    aria-label={playing ? 'Tạm dừng' : 'Phát'}
                    onClick={() => (playing ? video.current!.pause() : void video.current!.play())}
                  >
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <button aria-label="Về đầu" onClick={() => seek(0)}>
                    <RotateCcw />
                  </button>
                  {!student && (
                    <>
                      <button onClick={() => step(-1)}>−1f</button>
                      <button onClick={() => step(1)}>+1f</button>
                      <select
                        aria-label="Tốc độ"
                        value={speed}
                        onChange={(e) => {
                          rate(+e.target.value)
                          video.current!.playbackRate = +e.target.value
                        }}
                      >
                        {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                          <option key={n} value={n}>
                            {n}×
                          </option>
                        ))}
                      </select>
                      <span>
                        {seconds(time)} / {seconds(duration)} s
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
            <div className="ml-row">
              {cam ? (
                <button
                  className="ml-go"
                  onClick={() => (active ? task.current?.abort() : void begin())}
                >
                  <Camera />
                  {active ? 'Dừng camera' : 'Mở camera'}
                </button>
              ) : (
                (!student || !analysis) && (
                  <button className="ml-go" disabled={locked || !clip.name} onClick={() => run([clip])}>
                    {analysis ? 'Phân tích lại' : 'Phân tích video'}
                  </button>
                )
              )}
              <button
                aria-label="Âm thanh"
                aria-pressed={sound}
                onClick={() => {
                  if (!sound) {
                    audio.current ??= new AudioContext()
                    void audio.current.resume()
                  }
                  mute(!sound)
                }}
              >
                {sound ? <Volume2 /> : <VolumeX />}
              </button>
              {!student && (
                <label>
                  <input type="checkbox" checked={mirror} onChange={() => flip(!mirror)} /> Gương
                </label>
              )}
            </div>
            {!student && (
              <div className="ml-row">
                {(Object.keys(initial) as (keyof Options)[]).map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={options[k]}
                      onChange={() => toggle({ ...options, [k]: !options[k] })}
                    />{' '}
                    {optionsText[k]}
                  </label>
                ))}
              </div>
            )}
            {cam && !active && (
              <p>
                Góc {views[config.view].toLowerCase()} · Đứng lệch hai bàn chân, giữ yên 3 giây. Chỉ nâng
                trong tầm thoải mái.
              </p>
            )}
          </section>
          {!student && (
            <section className="ml-panel">
              <nav className="ml-row">
                {tabs.map((v, i) =>
                  cam && i >= 2 ? null : (
                    <button key={v} aria-pressed={tab === i} onClick={() => show(i)}>
                      {v}
                    </button>
                  ),
                )}
              </nav>
              {tab === 0 && (
                <>
                  <h2>{names[config.exercise]}</h2>
                  <p>
                    {views[config.view]} ·{' '}
                    {config.exercise === 'run'
                      ? 'Một lần cho mỗi chân nâng · ' + countPairs(reps) + ' cặp luân phiên'
                      : 'Nâng rồi hạ chân về tư thế ban đầu'}
                  </p>
                  <div className="ml-stats">
                    {['Đã thử', 'Đạt', 'Chưa đạt', 'Thiếu dữ liệu'].map((v, i) => (
                      <div key={v}>
                        {v}
                        <b>
                          {i
                            ? reps.filter((r) => r.status === Object.keys(status)[i - 1]).length
                            : reps.length}
                        </b>
                      </div>
                    ))}
                  </div>
                  <p>
                    {['left', 'right']
                      .map((s, i) => {
                        const rr = reps.filter((r) => r.side === s)
                        return (
                          (i ? 'Phải' : 'Trái') +
                          ' ' +
                          rr.filter((r) => r.status === 'valid').length +
                          '/' +
                          rr.length +
                          ' đạt'
                        )
                      })
                      .join(' · ')}
                  </p>
                  {sample ? (
                    <>
                      <p>
                        {sample.phase} · Tin cậy {Math.round(sample.confidence * 100)}% ·{' '}
                        {fps?.toFixed(1)} FPS · {frame?.latency.toFixed(1)} ms
                      </p>
                      {!sample.issue && (
                        <p>
                          Độ cao {sample.height.toFixed(2)} / {config.target} thân · Gối{' '}
                          {sample.angle.toFixed(0)}°
                        </p>
                      )}
                    </>
                  ) : (
                    <p>
                      {cam
                        ? 'Giữ toàn thân trong khung.'
                        : 'Chọn “Phân tích video” để quét từng khung hình, sau đó phát lại hoặc tua tới từng đỉnh.'}
                    </p>
                  )}
                  {cam && live && (
                    <div className="ml-row">
                      <span>
                        {actualDelegate
                          ? `Delegate: ${actualDelegate.mode}${actualDelegate.fallback ? ' (fallback từ GPU)' : ''}`
                          : `Delegate: ${delegate}`}{' '}
                        · {live.processed} khung đã đo · {live.dropped} bỏ qua
                      </span>
                      {liveLogCount > 0 && (
                        <button onClick={exportLiveLog}>Xuất log ({liveLogCount} khung)</button>
                      )}
                    </div>
                  )}
                  {!cam && recording && (
                    <p>
                      Delegate: {recording.delegate ?? 'CPU'}
                      {recording.fallback ? ' (fallback từ GPU)' : ''} · {recording.frames.length} khung · Tổng{' '}
                      {(recording.elapsedMs / 1000).toFixed(2)}s (Seek/Decode{' '}
                      {(recording.decodeMs / 1000).toFixed(2)}s · AI{' '}
                      {(recording.inferMs / 1000).toFixed(2)}s · TB{' '}
                      {(recording.inferMs / Math.max(1, recording.frames.length)).toFixed(1)} ms/khung)
                    </p>
                  )}
                  {cam && live && (
                    <p>
                      {live.processed} khung đã đo · {live.dropped} bỏ qua
                      {live.cameraFps ? ` · Cam ${Math.round(live.cameraFps)} FPS` : ''}
                      {live.delegate ? ` · ${live.delegate}` : ''}
                      {live.workerMode ? ` · ${live.workerMode}` : ''}
                      {live.profile ? ` · ${live.profile}` : ''}
                      {live.telemetry
                        ? ` · P50 ${live.telemetry.latencyMs.p50.toFixed(1)}ms / P95 ${live.telemetry.latencyMs.p95.toFixed(1)}ms / Max ${live.telemetry.latencyMs.max.toFixed(1)}ms`
                        : ''}
                    </p>
                  )}
                  {cam && live?.telemetry && (
                    <details>
                      <summary>Telemetry & Diagnostics</summary>
                      <pre>{JSON.stringify(live.telemetry, null, 2)}</pre>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([JSON.stringify(live.telemetry, null, 2)], {
                            type: 'application/json',
                          })
                          const url = URL.createObjectURL(blob)
                          const a = document.createElement('a')
                          a.href = url
                          a.download = `motion-telemetry-${Date.now()}.json`
                          a.click()
                          setTimeout(() => URL.revokeObjectURL(url), 1000)
                        }}
                      >
                        Xuất Telemetry JSON
                      </button>
                    </details>
                  )}
                  {!cam && analysis && (
                    <Chart
                      samples={analysis.samples}
                      config={config}
                      time={time}
                      seek={seek}
                      reps={all}
                    />
                  )}
                  <h3>
                    {cam ? 'Phiên camera' : 'Toàn video'} · {all.length} lần
                  </h3>
                  <Timeline reps={all} seek={cam ? undefined : seek} />
                </>
              )}
              {tab === 1 && (
                <fieldset disabled={busy}>
                  <Profiles
                    config={config}
                    set={(c) => {
                      set(c)
                      if (!active) stream(undefined)
                    }}
                  />
                </fieldset>
              )}
              {tab === 2 && clip.name && <Annotations clip={clip} time={time} reps={all} seek={seek} />}
              {tab === 3 && (
                <Benchmark clips={clips} results={results} run={run} busy={busy} select={select} />
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
