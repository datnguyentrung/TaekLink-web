import { useEffect, useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle2, RotateCcw, Trophy, X } from 'lucide-react'
import { names } from '../profile'
import type { MotionLabState } from '../useMotionLab'
import styles from './roundResultModal.module.scss'

interface Props {
  open: boolean
  lab: MotionLabState
  onClose: () => void
  onRetry: () => void
  onDetails: () => void
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  alpha: number
  decay: number
  rotation: number
  spin: number
  shape: 'rect' | 'circle'
}

const PALETTE = ['#ffc83d', '#ff5252', '#4ade80', '#38bdf8', '#fb923c', '#ffffff']

/** Lightweight canvas fireworks / confetti burst shown inside the result dialog overlay. */
function FireworksCanvas({ active, intensity }: { active: boolean; intensity: 'high' | 'soft' }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!active) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = window.innerWidth * dpr
      canvas.height = window.innerHeight * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const particles: Particle[] = []
    const spawnBurst = (cx: number, cy: number, count: number, speed: number) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25
        const v = speed * (0.45 + Math.random() * 0.75)
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v - 1.2,
          size: 4 + Math.random() * 5,
          color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
          alpha: 1,
          decay: 0.011 + Math.random() * 0.012,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.22,
          shape: Math.random() > 0.45 ? 'rect' : 'circle',
        })
      }
    }

    const w = window.innerWidth
    const h = window.innerHeight
    const timers: number[] = []
    const bursts =
      intensity === 'high'
        ? [
            { delay: 0, x: w * 0.5, y: h * 0.34, count: 46, speed: 7.2 },
            { delay: 240, x: w * 0.24, y: h * 0.38, count: 34, speed: 6.2 },
            { delay: 420, x: w * 0.76, y: h * 0.32, count: 34, speed: 6.2 },
            { delay: 780, x: w * 0.38, y: h * 0.24, count: 30, speed: 5.8 },
            { delay: 1020, x: w * 0.64, y: h * 0.28, count: 30, speed: 5.8 },
          ]
        : [
            { delay: 0, x: w * 0.5, y: h * 0.34, count: 28, speed: 5.2 },
            { delay: 340, x: w * 0.32, y: h * 0.38, count: 18, speed: 4.4 },
            { delay: 560, x: w * 0.68, y: h * 0.36, count: 18, speed: 4.4 },
          ]

    for (const b of bursts) {
      if (b.delay === 0) spawnBurst(b.x, b.y, b.count, b.speed)
      else timers.push(window.setTimeout(() => spawnBurst(b.x, b.y, b.count, b.speed), b.delay))
    }

    let raf = 0
    const tick = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.12
        p.vx *= 0.985
        p.alpha -= p.decay
        p.rotation += p.spin
        if (p.alpha <= 0) {
          particles.splice(i, 1)
          continue
        }
        ctx.save()
        ctx.globalAlpha = p.alpha
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.fillStyle = p.color
        if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.62)
        else {
          ctx.beginPath()
          ctx.arc(0, 0, p.size / 2.2, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
      if (particles.length > 0 || timers.length > 0) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      window.removeEventListener('resize', resize)
      timers.forEach((id) => window.clearTimeout(id))
      cancelAnimationFrame(raf)
    }
  }, [active, intensity])

  return <canvas ref={ref} className={styles.fireworks} aria-hidden="true" />
}

export function RoundResultModal({ open, lab, onClose, onRetry, onDetails }: Props) {
  const { round, all, config } = lab
  const valid = all.filter((r) => r.status === 'valid').length
  const invalid = all.filter((r) => r.status === 'invalid').length
  const leftValid = all.filter((r) => r.side === 'left' && r.status === 'valid').length
  const rightValid = all.filter((r) => r.side === 'right' && r.status === 'valid').length
  const score = round.count
  const goal = round.goalReps
  const met = round.met
  const pct = Math.min(100, Math.round((score / Math.max(1, goal)) * 100))

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <FireworksCanvas active={open} intensity={met ? 'high' : 'soft'} />
        <Dialog.Content className={styles.dialog} data-met={met || undefined} aria-describedby={undefined}>
          <button type="button" className={styles.close} aria-label="Đóng" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>

          <div className={styles.badge} aria-hidden="true">
            {met ? <Trophy size={30} /> : <CheckCircle2 size={30} />}
          </div>

          <Dialog.Title className={styles.title}>
            {met ? 'Hoàn thành xuất sắc!' : 'Hết giờ!'}
          </Dialog.Title>
          <p className={styles.subtitle}>
            {names[config.exercise]} · {round.goalSeconds}s
          </p>

          <div className={styles.hero}>
            <b>{score}</b>
            <span>/{goal} lượt đạt</span>
          </div>

          <div className={styles.barWrap} aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
          <p className={styles.outcome}>
            {met ? `Vượt ${score - goal > 0 ? `+${score - goal}` : 'đạt'} mục tiêu (${pct}%)` : `Còn thiếu ${Math.max(0, goal - score)} lượt (${pct}%)`}
          </p>

          <dl className={styles.stats}>
            <div>
              <dt>Đã thử</dt>
              <dd>{all.length}</dd>
            </div>
            <div>
              <dt>Đạt</dt>
              <dd data-good="true">{valid}</dd>
            </div>
            <div>
              <dt>Chưa đạt</dt>
              <dd>{invalid}</dd>
            </div>
            <div>
              <dt>Trái / Phải</dt>
              <dd>
                {leftValid} / {rightValid}
              </dd>
            </div>
          </dl>

          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={onRetry}>
              <RotateCcw size={17} aria-hidden="true" />
              <span>Tập lại</span>
            </button>
            <button type="button" className={styles.secondary} onClick={onDetails}>
              <span>Xem chi tiết</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
