import { useState } from 'react'
import type { Clip, Mark, Rep, Result, Side, Status } from './types'
import { compare, toleranceMs } from './metrics'
import './review.css'

type Label = Mark & { note: string; confirmed: boolean; source: 'manual' | 'suggestion' }
type Review = { labels: Label[]; complete: boolean }
type Props = { clip: Clip; time: number; reps: Rep[]; seek: (ms: number) => void }
type BenchProps = {
  clips: Clip[]
  results: Result[]
  run: (clips: Clip[]) => void
  busy: boolean
  select: (clip: Clip) => void
}
const sides = { left: 'Trái', right: 'Phải' }
const statuses = { valid: 'Đạt', invalid: 'Chưa đạt', unscorable: 'Thiếu dữ liệu' }
const angles = { front: 'Chính diện', side: 'Ngang', mixed: 'Đổi góc' }
const keys = Object.keys(statuses) as Status[]
const moments = { start: 'Bắt đầu', peak: 'Đỉnh', end: 'Kết thúc' }
const storageKey = (clip: Clip) => 'motion-review.1.' + clip.name
const seconds = (t: number) => (t / 1000).toFixed(2) + ' s'
const percent = (n: number | null) => (n === null ? '—' : (100 * n).toFixed(1) + '%')
const describeMark = (m: Mark) => sides[m.side] + ' · ' + seconds(m.peak) + ' · ' + statuses[m.status]

function load(clip: Clip): Review {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(clip)) || 'null')
    if (Array.isArray(saved?.labels)) return saved
  } catch {
    /* Storage may be unavailable in private mode. */
  }
  return { labels: [], complete: false }
}

function download(name: string, data: unknown) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function draft({ start, peak, end, side, status, reason }: Mark, source: Label['source']): Label {
  return { start, peak, end, side, status, reason, source, confirmed: false, note: '' }
}

export function Annotations(props: Props) {
  return <Editor key={props.clip.name} {...props} />
}

function Editor({ clip, time, reps, seek }: Props) {
  const [review, setReview] = useState(() => load(clip))
  const [failed, setFailed] = useState(false)
  const { labels, complete } = review
  const now = Math.round(time)
  const duration = (clip.ptsMs?.at(-1) ?? Infinity) + 1000 / clip.fps + 1
  function save(next: Review) {
    setReview(next)
    try {
      localStorage.setItem(storageKey(clip), JSON.stringify(next))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  function replace(next: Label[]) {
    save({ labels: next, complete: false })
  }
  const candidates = reps.filter(
    (rep) => !labels.some((l) => l.side === rep.side && l.peak === rep.peak),
  )
  const ready = labels.every((l) => l.confirmed)
  return (
    <section className="mr-review">
      <h3>Đánh dấu từng lần</h3>
      <p>{clip.name}</p>
      <p>
        Ước lượng từ tên tệp · {clip.rough || 'Không có'} · {reps.length} gợi ý AI
      </p>
      <div className="mr-actions">
        <button
          onClick={() =>
            replace([
              ...labels,
              draft(
                { start: now, peak: now, end: now, side: 'left', status: 'unscorable', reason: '' },
                'manual',
              ),
            ])
          }
        >
          + Thêm tại {seconds(now)}
        </button>
        <button
          disabled={!candidates.length}
          onClick={() => replace([...labels, ...candidates.map((r) => draft(r, 'suggestion'))])}
        >
          Nhập gợi ý AI ({candidates.length})
        </button>
        <button
          onClick={() =>
            download(clip.name + '.review', { clip, unit: 'ms', ...review, suggestions: reps })
          }
        >
          Xuất nhãn JSON
        </button>
      </div>
      <p>Chọn một mốc để tua. Dùng “Gán” để lấy thời điểm hiện tại. Mỗi thay đổi cần xác nhận lại.</p>
      {failed && <p role="alert">Không lưu được trên máy. Hãy xuất JSON trước khi rời trang.</p>}
      {labels.map((l, i) => {
        const patch = (changes: Partial<Label>) =>
          replace(labels.map((old, j) => (j === i ? { ...old, confirmed: false, ...changes } : old)))
        const valid =
          l.start >= 0 &&
          l.start < l.peak &&
          l.peak < l.end &&
          l.end <= duration &&
          !labels.some(
            (other, j) => j !== i && l.side === other.side && Math.abs(l.peak - other.peak) < 1,
          )
        return (
          <details key={i} open={labels.length === 1 || undefined}>
            <summary>
              #{i + 1} · {describeMark(l)} · {l.source === 'manual' ? 'Thủ công' : 'Từ AI'} ·{' '}
              {l.confirmed ? 'Đã xác nhận' : 'Bản nháp'}
            </summary>
            <div className="mr-grid">
              {(Object.keys(moments) as (keyof typeof moments)[]).map((k) => (
                <div key={k}>
                  <label>
                    {moments[k]} (ms)
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={l[k]}
                      onChange={(e) => patch({ [k]: Number(e.target.value) })}
                    />
                  </label>
                  <div className="mr-actions">
                    <button onClick={() => seek(l[k])}>Tua</button>
                    <button onClick={() => patch({ [k]: now })}>Gán</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mr-grid">
              <label>
                Chân
                <select value={l.side} onChange={(e) => patch({ side: e.target.value as Side })}>
                  <option value="left">Trái</option>
                  <option value="right">Phải</option>
                </select>
              </label>
              <label>
                Kết quả
                <select value={l.status} onChange={(e) => patch({ status: e.target.value as Status })}>
                  {keys.map((k) => (
                    <option key={k} value={k}>
                      {statuses[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Lý do
              <input value={l.reason} onChange={(e) => patch({ reason: e.target.value })} />
            </label>
            <label>
              Ghi chú người duyệt
              <input value={l.note} onChange={(e) => patch({ note: e.target.value })} />
            </label>
            {!valid && <p>Đặt mốc tăng dần trong video và tránh trùng đỉnh cùng chân.</p>}
            <div className="mr-actions">
              <label>
                <input
                  type="checkbox"
                  disabled={!valid}
                  checked={l.confirmed}
                  onChange={(e) => patch({ confirmed: e.target.checked })}
                />{' '}
                Tôi xác nhận lần này
              </label>
              <button onClick={() => replace(labels.filter((_, j) => i !== j))}>Xóa nhãn</button>
            </div>
          </details>
        )
      })}
      <label>
        <input
          type="checkbox"
          checked={complete}
          disabled={!ready}
          onChange={(e) => save({ labels, complete: e.target.checked })}
        />{' '}
        Tôi đã rà soát toàn bộ video và xác nhận đủ {labels.length} lần
      </label>
    </section>
  )
}

function Score({ score }: { score: ReturnType<typeof compare> }) {
  return (
    <>
      <p>
        Sai số {score.error} · Tuyệt đối {score.absoluteError} · TP {score.tp} · FP {score.fp} · FN{' '}
        {score.fn}
      </p>
      <p>
        Precision {percent(score.precision)} · Recall {percent(score.recall)} · F1 {percent(score.f1)}
      </p>
      <details>
        <summary>
          Nhận nhầm đạt {score.falseAccept} · Loại nhầm {score.falseReject}
        </summary>
        <table>
          <caption>Hàng là nhãn đã duyệt, cột là dự đoán cho các cặp khớp</caption>
          <thead>
            <tr>
              <th>Nhãn</th>
              {keys.map((k) => (
                <th key={k}>{statuses[k]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <th>{statuses[k]}</th>
                {keys.map((c) => (
                  <td key={c}>{score.matrix[k][c]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>Đếm dư · {score.extra.map(describeMark).join(' / ') || '—'}</p>
        <p>Bỏ sót · {score.missed.map(describeMark).join(' / ') || '—'}</p>
      </details>
    </>
  )
}

export function Benchmark({ clips, results, run, busy, select }: BenchProps) {
  const rows = clips.map((clip) => {
    const result = results.find((r) => r.clip.name === clip.name)
    const { complete, labels } = load(clip)
    const truth = complete && labels.every((l) => l.confirmed) ? labels : null
    const score =
      truth && result && result.config.exercise === clip.exercise ? compare(truth, result.reps) : null
    return { clip, truth, result, score }
  })
  return (
    <section className="mr-review">
      <h3>Đối chiếu theo video</h3>
      <p>
        Mỗi lần nâng một chân tính một lần. Ghép một–một cùng chân, đỉnh lệch tối đa {toleranceMs} ms.
        Chỉ tính độ chính xác sau khi duyệt cả video.
      </p>
      <div className="mr-actions">
        <button disabled={busy || !clips.length} onClick={() => run(clips)}>
          Chạy tất cả ({clips.length})
        </button>
        <button
          disabled={!results.length}
          onClick={() => download('motion-benchmark', { unit: 'ms', toleranceMs, rows })}
        >
          Xuất báo cáo JSON
        </button>
      </div>
      {(Object.keys(angles) as Clip['view'][]).map((view) => {
        const group = rows.filter((r) => r.clip.view === view && r.result)
        if (!group.length) return null
        const lost = group.reduce((n, r) => n + r.result!.lost, 0)
        const frames = group.reduce((n, r) => n + r.result!.processed, 0)
        const reviewed = group.filter((r) => r.score)
        const error = reviewed.reduce((n, r) => n + r.score!.absoluteError, 0)
        return (
          <p key={view}>
            {angles[view]} · {group.length} video · Mất dấu {percent(frames ? lost / frames : null)} ·
            Sai số tuyệt đối trung bình {reviewed.length ? (error / reviewed.length).toFixed(2) : '—'} (
            {reviewed.length} video đã đối chiếu)
          </p>
        )
      })}
      {rows.map(({ clip, truth, result, score }) => (
        <article key={clip.name}>
          <strong>
            {angles[clip.view]} · {clip.name}
          </strong>
          <p>
            Ước lượng từ tên tệp · {clip.rough || '—'} · Đã duyệt toàn bộ · {truth?.length ?? 'Chưa'}
          </p>
          {result && (
            <>
              <b>
                {result.config.exercise} · {angles[result.config.view]} · Dự đoán {result.reps.length}
              </b>
              <p>
                {keys
                  .map((k) => statuses[k] + ' ' + result.reps.filter((r) => r.status === k).length)
                  .join(' · ')}
              </p>
              {result.config.exercise !== clip.exercise && (
                <p>Bài đã chọn khác bài gốc nên bỏ qua đối chiếu.</p>
              )}
              {score && <Score score={score} />}
              <p>
                {((1000 * result.processed) / Math.max(1, result.elapsedMs)).toFixed(1)} khung/s ·{' '}
                {result.latency.toFixed(1)} ms mỗi lượt suy luận · Tải {seconds(result.loadMs)} · Mất dấu{' '}
                {result.lost}/{result.processed} (
                {percent(result.processed ? result.lost / result.processed : null)})
              </p>
              <details>
                <summary>
                  {result.model} · {result.config.version}
                </summary>
                <pre>{JSON.stringify(result.config, null, 2)}</pre>
              </details>
            </>
          )}
          <div className="mr-actions">
            <button disabled={busy} onClick={() => run([clip])}>
              {result ? 'Chạy lại' : 'Phân tích'}
            </button>
            <button disabled={busy} onClick={() => select(clip)}>
              Xem video
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}
