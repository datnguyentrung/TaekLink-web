import { useMemo } from 'react'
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

type ChartProps = {
  samples: Sample[]
  config: Config
  time: number
  seek: (ms: number) => void
  reps: Rep[]
}
const colors = { valid: '#097a5a', invalid: '#c54a24', unscorable: '#64748b' }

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
          <rect width="600" height="110" fill="#f2f7fa" />
          <rect y="124" width="600" height="32" fill="#f4f3fc" />
          <g fill="none" strokeWidth="2">
            <path d={line} stroke="#007970" />
            <path d={confidence} stroke="#6555b5" />
            <line
              x2="600"
              y1={y(config.target)}
              y2={y(config.target)}
              stroke="#b36207"
              strokeDasharray="6 4"
            />
            <line x1={x(time)} x2={x(time)} y2="156" stroke="#10283f" />
          </g>
          {reps.map((r, i) => (
            <circle
              key={i}
              cx={x(r.peak)}
              cy={y(r.metrics.height)}
              r="5"
              stroke="white"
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
