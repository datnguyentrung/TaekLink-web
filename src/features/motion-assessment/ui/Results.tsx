import { useState } from 'react'
import clsx from 'clsx'
import { Download } from 'lucide-react'
import controls from '../../support/workbench/styles/controls.module.scss'
import { names, views } from '../profile'
import type { Rep } from '../types'
import type { MotionLabState } from '../useMotionLab'
import styles from './lab.module.scss'

const seconds = (ms: number) => (ms / 1000).toFixed(2)
const status = { valid: 'Đạt', invalid: 'Chưa đạt', unscorable: 'Thiếu dữ liệu' }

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
    <div className={styles.log}>
      {reps.map((r, i) => (
        <details key={i} className={styles.fold}>
          <summary>
            <span data-status={r.status}>{status[r.status]}</span> {r.side === 'left' ? 'Trái' : 'Phải'} · {seconds(r.peak)} s
            {r.reason && <small>{r.reason}</small>}
          </summary>
          <div className={styles.buttons}>
            {[r.start, r.peak, r.end].map((t, k) => (
              <button key={k} type="button" className={clsx(controls.secondary, styles.small)} disabled={!seek} onClick={() => seek?.(t)}>
                {['Đầu', 'Đỉnh', 'Cuối'][k]} {seconds(t)} s
              </button>
            ))}
          </div>
          <p className={styles.note}>
            {Object.entries(r.metrics)
              .map(([k, v]) => k + ' ' + v.toFixed(2))
              .join(' · ')}
          </p>
        </details>
      ))}
    </div>
  )
}

function download(name: string, data: unknown) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Raw numbers, kept out of the way. The telemetry dump is only built while it is open. */
function Diagnostics({ lab }: { lab: MotionLabState }) {
  const { cam, sample, frame, config, live, recording, actualDelegate, delegate } = lab
  const [raw, setRaw] = useState(false)
  return (
    <details className={styles.fold}>
      <summary>Chẩn đoán và xuất log</summary>
      {sample && (
        <p className={styles.note}>
          {sample.phase} · Tin cậy {Math.round(sample.confidence * 100)}% · {lab.fps?.toFixed(1)} FPS · {frame?.latency.toFixed(1)} ms
          {!sample.issue && ` · Độ cao ${sample.height.toFixed(2)} / ${config.target} thân · Gối ${sample.angle.toFixed(0)}°`}
        </p>
      )}
      {cam && live && (
        <p className={styles.note}>
          {actualDelegate ? `Delegate: ${actualDelegate.mode}${actualDelegate.fallback ? ' (fallback từ GPU)' : ''}` : `Delegate: ${delegate}`}
          {' · '}
          {live.processed} khung đã đo · {live.dropped} bỏ qua
          {live.cameraFps ? ` · Cam ${Math.round(live.cameraFps)} FPS` : ''}
          {live.workerMode ? ` · ${live.workerMode}` : ''}
          {live.profile ? ` · ${live.profile}` : ''}
          {live.telemetry
            ? ` · P50 ${live.telemetry.latencyMs.p50.toFixed(1)}ms / P95 ${live.telemetry.latencyMs.p95.toFixed(1)}ms / Max ${live.telemetry.latencyMs.max.toFixed(1)}ms`
            : ''}
        </p>
      )}
      {!cam && recording && (
        <p className={styles.note}>
          Delegate: {recording.delegate ?? 'CPU'}
          {recording.fallback ? ' (fallback từ GPU)' : ''} · {recording.frames.length} khung · Tổng {(recording.elapsedMs / 1000).toFixed(2)}s
          (Seek/Decode {(recording.decodeMs / 1000).toFixed(2)}s · AI {(recording.inferMs / 1000).toFixed(2)}s · TB{' '}
          {(recording.inferMs / Math.max(1, recording.frames.length)).toFixed(1)} ms/khung)
        </p>
      )}
      {cam && live && lab.liveLogCount > 0 && (
        <button type="button" className={clsx(controls.secondary, styles.small)} onClick={lab.exportLiveLog}>
          <Download size={15} aria-hidden="true" /> Xuất log ({lab.liveLogCount} khung)
        </button>
      )}
      {cam && live?.telemetry && (
        <details className={styles.fold} onToggle={(e) => setRaw(e.currentTarget.open)}>
          <summary>Telemetry thô</summary>
          {raw && <pre>{JSON.stringify(live.telemetry, null, 2)}</pre>}
          <button type="button" className={clsx(controls.secondary, styles.small)} onClick={() => download(`motion-telemetry-${Date.now()}.json`, live.telemetry)}>
            <Download size={15} aria-hidden="true" /> Xuất Telemetry JSON
          </button>
        </details>
      )}
    </details>
  )
}

export function Results({ lab }: { lab: MotionLabState }) {
  const { cam, config, all, round } = lab
  // The panel describes the whole clip; only the number on the picture follows playback.
  const of = (status: Rep['status'], reps = all) => reps.filter((r) => r.status === status).length
  const goal = cam ? round.goalReps : all.length
  const done = cam ? round.count : of('valid')
  return (
    <>
      <section className={styles.score}>
        <h2>{names[config.exercise]}</h2>
        <p className={styles.note}>
          {views[config.view]} ·{' '}
          {config.exercise === 'run' ? `Một lần cho mỗi chân nâng · ${countPairs(all)} cặp luân phiên` : 'Nâng rồi hạ chân về tư thế ban đầu'}
        </p>
        <p className={styles.big} data-met={cam && round.met}>
          <b>{done}</b>
          <span>/{goal} lượt đạt</span>
        </p>
        <div className={styles.meter} aria-hidden="true">
          <i style={{ width: `${Math.min(100, (100 * done) / Math.max(1, goal))}%` }} />
        </div>
      </section>
      <dl className={styles.stats}>
        {(
          [
            ['Đã thử', all.length],
            ['Đạt', of('valid')],
            ['Chưa đạt', of('invalid')],
            ['Thiếu dữ liệu', of('unscorable')],
            ...(['left', 'right'] as const).map((side) => {
              const reps = all.filter((r) => r.side === side)
              return [side === 'left' ? 'Trái đạt' : 'Phải đạt', `${of('valid', reps)}/${reps.length}`]
            }),
          ] as const
        ).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h3>
          {cam ? 'Phiên camera' : 'Toàn video'} · {all.length} lần
        </h3>
        {all.length ? (
          <Timeline reps={all} seek={cam ? undefined : lab.seek} />
        ) : (
          <p className={styles.note}>
            {cam ? 'Chưa có lượt nào. Mở camera và giữ toàn thân trong khung.' : 'Chọn “Phân tích video” để quét từng khung hình, sau đó phát lại hoặc tua tới từng đỉnh.'}
          </p>
        )}
      </section>
      <Diagnostics lab={lab} />
    </>
  )
}
