import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Config, Frame, Rep, Sample } from './types'
import './visual.css'

export type Options = {
  skeleton: boolean
  target: boolean
  labels: boolean
  angle: boolean
  raw: boolean
}
type OverlayProps = { sample?: Sample; frame?: Frame; options: Options; mirror: boolean }
const bones = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
  [28, 32],
]
const joints = Array.from(new Set(bones.flat()))

export function Overlay({ sample, frame, options, mirror }: OverlayProps) {
  if (!sample) return null
  const refinedLandmarks = !options.raw ? sample.refinedPose?.landmarks : undefined
  const useRefined = !!refinedLandmarks?.length
  const points =
    options.raw && frame?.people.length === 1
      ? frame.people[0]
      : useRefined
        ? refinedLandmarks!
        : sample.points
  if (!points.length) return null
  const ratio = frame?.aspect || 9 / 16
  const w = 500 * Math.max(1, ratio)
  const h = 500 / Math.min(1, ratio)
  // Mirror only image positions so joint IDs and text remain readable.
  const x = (id: number) => w * (mirror ? 1 - points[id].x : points[id].x)
  const y = (id: number) => h * points[id].y
  const { joint, issue, reached, targetY, phase } = sample
  const knee = sample.side === 'left' ? 25 : 26
  const accent = reached ? '#54ffa7' : '#ffdc65'
  const guide = h * targetY
  const isPredicted = (id: number) => {
    const lm = refinedLandmarks?.[id]
    return !!lm && (lm.source === 'MODEL_ESTIMATED' || lm.source === 'TEMPORAL_PREDICTED')
  }
  const available = joints.filter((i) => {
    if (!points[i] || !Number.isFinite(x(i) + y(i))) return false
    if (useRefined && !refinedLandmarks![i]?.renderable) return false
    return true
  })
  return (
    <svg
      className="mv-overlay"
      aria-hidden="true"
      viewBox={'0 0 ' + w + ' ' + h}
      preserveAspectRatio="none"
    >
      {options.skeleton && (
        <g opacity={issue ? 0.55 : 0.92} strokeLinecap="round">
          {bones.map(([a, b]) => {
            if (!available.includes(a) || !available.includes(b)) return null
            const predicted = useRefined && (isPredicted(a) || isPredicted(b))
            return (
              <line
                key={a + '-' + b}
                x1={x(a)}
                y1={y(a)}
                x2={x(b)}
                y2={y(b)}
                stroke={predicted ? '#fbbf24' : a % 2 ? '#63f5ec' : '#e8f4ff'}
                strokeWidth="3.4"
                strokeDasharray={predicted ? '6 4' : undefined}
                strokeOpacity={predicted ? 0.72 : 1}
              />
            )
          })}
          {available.map((i) => {
            const predicted = useRefined && isPredicted(i)
            return (
              <circle
                key={i}
                cx={x(i)}
                cy={y(i)}
                r={predicted ? '4.5' : '5'}
                fill={predicted ? '#fbbf24' : '#fff'}
                fillOpacity={predicted ? 0.8 : 1}
                stroke={predicted ? '#78350f' : '#113248'}
                strokeWidth="2"
              />
            )
          })}
        </g>
      )}
      {options.target && !issue && available.includes(joint) && (
        <g stroke={accent} fill={accent}>
          <rect
            x={w * 0.07}
            y={guide - 12}
            width={w * 0.86}
            height="15"
            rx="6"
            fillOpacity=".23"
            stroke="none"
          />
          <line
            x1={w * 0.07}
            x2={w * 0.93}
            y1={guide}
            y2={guide}
            strokeWidth="3.5"
            strokeDasharray="13 6"
          />
          <circle cx={x(joint)} cy={y(joint)} r={reached ? 22 : 16} strokeWidth="4" fillOpacity=".22" />
          {phase === 'raising' && !reached && y(joint) > guide + 52 && (
            <path
              transform={'translate(' + x(joint) + ' ' + (y(joint) - 25) + ')'}
              d="M0 0V-23 M-10 -13L0 -23L10 -13"
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </g>
      )}
      {options.labels &&
        available.map((i) => (
          <text key={i} x={Math.min(w - 25, x(i) + 7)} y={y(i) - 7}>
            {i}
          </text>
        ))}
      {options.angle && !issue && available.includes(knee) && (
        <text
          x={Math.max(32, Math.min(w - 32, x(knee) + (x(knee) < w / 2 ? 54 : -54)))}
          y={y(knee) + 6}
          textAnchor="middle"
          fontSize="21"
        >
          {Math.round(sample.angle)}°
        </text>
      )}
    </svg>
  )
}

export type CanvasOverlayState = {
  sample?: Sample
  frame?: Frame
  visualFrame?: Frame
}

type CanvasOverlayProps = {
  stateRef: RefObject<CanvasOverlayState | undefined>
  options: Options
  mirror: boolean
  active: boolean
  canvasRef?: RefObject<HTMLCanvasElement | null>
}

/**
 * rAF-driven Canvas 2D overlay reading directly from a ref to avoid
 * React re-renders on every camera frame during live tracking.
 */
export function CanvasOverlay({ stateRef, options, mirror, active, canvasRef: externalCanvasRef }: CanvasOverlayProps) {
  const internalCanvasRef = useRef<HTMLCanvasElement>(null)
  const canvasRef = externalCanvasRef ?? internalCanvasRef
  const optionsRef = useRef(options)
  const mirrorRef = useRef(mirror)
  useEffect(() => {
    optionsRef.current = options
    mirrorRef.current = mirror
  }, [options, mirror])

  useEffect(() => {
    if (!active) {
      const c = canvasRef.current
      if (c) {
        const ctx = c.getContext('2d')
        ctx?.clearRect(0, 0, c.width, c.height)
      }
      return
    }
    let rafId = 0
    const draw = () => {
      const canvas = canvasRef.current
      const st = stateRef.current
      const opts = optionsRef.current
      const mir = mirrorRef.current
      if (canvas) {
        const ratio = st?.frame?.aspect || 9 / 16
        const w = Math.round(500 * Math.max(1, ratio))
        const h = Math.round(500 / Math.min(1, ratio))
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, w, h)
          const sample = st?.sample
          const frame = st?.frame
          const points =
            opts.raw && frame?.people.length === 1
              ? frame.people[0]
              : st?.visualFrame?.people.length === 1
                ? st.visualFrame.people[0]
                : (sample?.points ?? [])
          if (sample && points.length) {
            const x = (id: number) => w * (mir ? 1 - points[id].x : points[id].x)
            const y = (id: number) => h * points[id].y
            const available = new Set(joints.filter((i) => points[i] && Number.isFinite(x(i) + y(i))))
            const { joint, issue, reached, targetY, phase } = sample
            const knee = sample.side === 'left' ? 25 : 26
            const accent = reached ? '#54ffa7' : '#ffdc65'
            const guide = h * targetY

            if (opts.skeleton) {
              ctx.save()
              ctx.globalAlpha = issue ? 0.45 : 0.92
              ctx.lineCap = 'round'
              ctx.lineWidth = 3.4
              for (const [a, b] of bones) {
                if (!available.has(a) || !available.has(b)) continue
                ctx.strokeStyle = a % 2 ? '#63f5ec' : '#e8f4ff'
                ctx.beginPath()
                ctx.moveTo(x(a), y(a))
                ctx.lineTo(x(b), y(b))
                ctx.stroke()
              }
              for (const i of available) {
                ctx.beginPath()
                ctx.arc(x(i), y(i), 5, 0, Math.PI * 2)
                ctx.fillStyle = '#fff'
                ctx.fill()
                ctx.lineWidth = 2
                ctx.strokeStyle = '#113248'
                ctx.stroke()
              }
              ctx.restore()
            }

            if (opts.target && !issue && available.has(joint)) {
              ctx.save()
              ctx.fillStyle = accent
              ctx.strokeStyle = accent
              ctx.globalAlpha = 0.23
              ctx.fillRect(w * 0.07, guide - 12, w * 0.86, 15)
              ctx.globalAlpha = 1
              ctx.lineWidth = 3.5
              ctx.setLineDash([13, 6])
              ctx.beginPath()
              ctx.moveTo(w * 0.07, guide)
              ctx.lineTo(w * 0.93, guide)
              ctx.stroke()
              ctx.setLineDash([])
              ctx.beginPath()
              ctx.arc(x(joint), y(joint), reached ? 22 : 16, 0, Math.PI * 2)
              ctx.globalAlpha = 0.22
              ctx.fill()
              ctx.globalAlpha = 1
              ctx.lineWidth = 4
              ctx.stroke()
              if (phase === 'raising' && !reached && y(joint) > guide + 52) {
                const jx = x(joint)
                const jy = y(joint) - 25
                ctx.lineWidth = 5
                ctx.lineCap = 'round'
                ctx.lineJoin = 'round'
                ctx.beginPath()
                ctx.moveTo(jx, jy)
                ctx.lineTo(jx, jy - 23)
                ctx.moveTo(jx - 10, jy - 13)
                ctx.lineTo(jx, jy - 23)
                ctx.lineTo(jx + 10, jy - 13)
                ctx.stroke()
              }
              ctx.restore()
            }

            if (opts.labels) {
              ctx.save()
              ctx.font = 'bold 14px sans-serif'
              ctx.fillStyle = '#fff'
              for (const i of available) {
                ctx.fillText(String(i), Math.min(w - 25, x(i) + 7), y(i) - 7)
              }
              ctx.restore()
            }

            if (opts.angle && !issue && available.has(knee)) {
              ctx.save()
              ctx.font = 'bold 21px sans-serif'
              ctx.textAlign = 'center'
              ctx.fillStyle = '#fff'
              ctx.fillText(
                `${Math.round(sample.angle)}°`,
                Math.max(32, Math.min(w - 32, x(knee) + (x(knee) < w / 2 ? 54 : -54))),
                y(knee) + 6,
              )
              ctx.restore()
            }
          }
        }
      }
      rafId = requestAnimationFrame(draw)
    }
    rafId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafId)
  }, [active, canvasRef, stateRef])

  return <canvas ref={canvasRef} className="mv-overlay" aria-hidden="true" />
}

type ChartProps = {
  samples: Sample[]
  config: Config
  time: number
  seek: (ms: number) => void
  reps: Rep[]
}
const colors = { valid: '#4ade80', invalid: '#fb923c', unscorable: '#94a3b8' }

export function Chart({ samples, config, time, seek, reps }: ChartProps) {
  const start = samples[0]?.t ?? 0
  const span = Math.max(1, (samples.at(-1)?.t ?? start) - start)
  const { min, max, line, confidence } = useMemo(() => {
    let min = Math.min(config.target, config.reset)
    let max = Math.max(config.target, config.start)
    for (const s of samples) {
      if (!s.issue) {
        min = Math.min(min, s.height)
        max = Math.max(max, s.height)
      }
    }
    min = Math.floor(min * 2) / 2 - 0.1
    max = Math.ceil(max * 2) / 2 + 0.1
    let line = ''
    let confidence = ''
    let broken = true
    for (const s of samples) {
      const x = ((600 * (s.t - start)) / span).toFixed(2)
      confidence += (confidence ? 'L' : 'M') + x + ',' + (156 - 32 * s.confidence).toFixed(2)
      if (!s.issue)
        line += (broken ? 'M' : 'L') + x + ',' + ((110 * (max - s.height)) / (max - min)).toFixed(2)
      broken = !!s.issue
    }
    return { min, max, line, confidence }
  }, [samples, config.target, config.reset, config.start, span, start])
  if (!samples.length) return null
  const y = (value: number) => (110 * (max - value)) / (max - min)
  const x = (ms: number) => (600 * (ms - start)) / span
  return (
    <figure className="mv-chart">
      <figcaption>
        <span>Độ cao / thân</span>
        <span>Mốc {config.target}</span>
        <span>Độ tin cậy</span>
      </figcaption>
      <div className="mv-plot">
        <div aria-hidden="true">
          <span>{max.toFixed(1)}</span>
          <span>{min.toFixed(1)}</span>
          <span>100%</span>
          <span>0%</span>
        </div>
        <svg
          viewBox="0 0 600 160"
          preserveAspectRatio="none"
          aria-label="Chọn thời điểm để tua"
          role="slider"
          tabIndex={0}
          aria-valuemin={start}
          aria-valuemax={start + span}
          aria-valuenow={Math.min(start + span, Math.max(start, time))}
          aria-valuetext={(time / 1000).toFixed(2) + ' giây'}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
            event.preventDefault()
            seek(
              Math.max(start, Math.min(start + span, time + (event.key === 'ArrowRight' ? 100 : -100))),
            )
          }}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            seek(start + ((event.clientX - box.left) / box.width) * span)
          }}
        >
          <rect width="600" height="110" fill="rgba(255,255,255,0.06)" />
          <rect y="124" width="600" height="32" fill="rgba(255,255,255,0.04)" />
          <g fill="none" strokeWidth="2">
            <path d={line} stroke="#6b97ff" />
            <path d={confidence} stroke="#a3abba" />
            <line
              x2="600"
              y1={y(config.target)}
              y2={y(config.target)}
              stroke="#fbbf24"
              strokeDasharray="6 4"
            />
            <line x1={x(time)} x2={x(time)} y2="156" stroke="#fff" />
          </g>
          {reps.map((r, i) => (
            <circle
              key={i}
              cx={x(r.peak)}
              cy={y(r.metrics.height)}
              r="5"
              stroke="#080a0f"
              strokeWidth="1.5"
              fill={colors[r.status]}
              onClick={(event) => {
                event.stopPropagation()
                seek(r.peak)
              }}
            >
              <title>
                {(r.peak / 1000).toFixed(2)} s · {r.reason}
              </title>
            </circle>
          ))}
        </svg>
      </div>
      <div className="mv-axis">
        <span>{(start / 1000).toFixed(1)} s</span>
        <span>{((start + span) / 1000).toFixed(1)} s</span>
      </div>
      <div className="mv-key">
        <span style={{ color: colors.valid }}>● Đạt</span>
        <span style={{ color: colors.invalid }}>● Chưa đạt</span>
        <span style={{ color: colors.unscorable }}>● Thiếu dữ liệu</span>
      </div>
    </figure>
  )
}
