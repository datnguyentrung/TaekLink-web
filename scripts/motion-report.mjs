import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { defaults, createEngine } from '../src/features/motion-assessment/engine.ts'
const read = (name) => JSON.parse(readFileSync('.motion-local/' + name + '.json', 'utf8'))
const live = read('realtime')
const result = live.map((rt, index) => {
  const id = index + 1
  const { clip, stats, heap } = read('meta' + id)
  assert.equal(clip.name, rt.name)
  const config = defaults(clip.exercise, clip.view)
  function evaluate(frames) {
    const engine = createEngine(config)
    assert.ok(frames.every((f, i) => !i || f.t > frames[i - 1].t))
    const samples = frames.map((f) => engine.push(f))
    const reps = [...samples.flatMap((f) => f.events), ...engine.finish()]
    assert.equal(new Set(reps.map((r) => r.side + r.peak)).size, reps.length)
    const latency = frames.map((f) => f.latency).sort((a, b) => a - b)
    return {
      processed: frames.length,
      lost: samples.filter((s) => s.issue).length,
      latency: latency.reduce((a, b) => a + b, 0) / frames.length,
      p95: latency[Math.ceil(latency.length * 0.95) - 1],
      counts: [
        reps.length,
        ...['valid', 'invalid', 'unscorable'].map((v) => reps.filter((r) => r.status === v).length),
      ],
      left: reps.filter((r) => r.side === 'left').length,
      reps,
    }
  }
  const offline = evaluate(read(id))
  assert.equal(offline.processed, clip.ptsMs.length)
  const realtime = evaluate(read('live' + id))
  const round = (x) => Number(x.toFixed(1))
  console.log(
    id,
    offline.counts.join('/'),
    offline.left,
    offline.lost,
    round(stats.loadMs),
    round(stats.elapsedMs / 1000),
    round(offline.latency),
    round(offline.p95),
    round(heap / 1e6),
    realtime.processed,
    realtime.counts.join('/'),
    realtime.lost,
    round(rt.fps),
    round(rt.latency),
  )
  console.log(offline.reps.map((r) => r.side[0] + (r.peak / 1000).toFixed(2) + r.status[0]).join(' '))
  return {
    id,
    name: clip.name,
    rough: clip.rough,
    config,
    model: 'Pose Landmarker Lite float16 v1, tasks-vision 1.4.0 CPU',
    chrome: rt.chrome,
    offline: { ...stats, heap, ...offline },
    realtime: {
      loadMs: rt.loadMs,
      elapsedMs: rt.elapsedMs,
      dropped: rt.dropped,
      fps: rt.fps,
      ...realtime,
    },
  }
})
const save = (name, data) =>
  writeFileSync('docs/' + name + '.json', JSON.stringify(data, null, 2) + '\n')
save('motion-pilot', result)
save(
  'motion-annotations',
  result.map((r) => ({
    name: r.name,
    rough: r.rough,
    unit: 'ms',
    complete: false,
    labels: r.offline.reps.map(({ start, peak, end, side, status, reason }) => ({
      start,
      peak,
      end,
      side,
      status,
      reason,
      source: 'suggestion',
      confirmed: false,
      note: '',
    })),
  })),
)
