// From the repository root with Chrome, ffprobe and the local pose.task installed.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 5213, strictPort: true, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5213/__motion/clips')
  const clips = await page.evaluate(async () => (await fetch('/__motion/clips')).json())
  if (!clips.length || clips.some((c) => !c.ptsMs?.length))
    throw Error('Expected videos with ffprobe timestamps')
  const results = []
  for (const [index, clip] of clips.entries()) {
    const data = await page.evaluate(async (clip) => {
      const { openPose } = await import('/src/features/motion-assessment/pose.ts')
      const { defaults, createEngine } = await import('/src/features/motion-assessment/engine.ts')
      const config = defaults(clip.exercise, clip.view)
      const engine = createEngine(config)
      const start = performance.now()
      const pose = await openPose()
      const loadMs = performance.now() - start
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.height = 600
      document.body.replaceChildren(video)
      const frames = []
      const reps = []
      let lost = 0
      let callback, timeout
      try {
        const playback = performance.now()
        await new Promise((resolve, reject) => {
          const next = (_, { mediaTime }) => {
            try {
              const t = mediaTime * 1000
              if (!frames.length || t > frames.at(-1).t) {
                const frame = pose.detect(video, t)
                frames.push(frame)
                const sample = engine.push(frame)
                if (sample.issue) lost++
                reps.push(...sample.events)
              }
              callback = video.requestVideoFrameCallback(next)
            } catch (e) {
              reject(e)
            }
          }
          video.onended = () => resolve()
          video.onerror = () => reject(Error(video.error.message))
          timeout = setTimeout(() => reject(Error('Playback stalled')), clip.ptsMs.at(-1) + 30000)
          video.src = clip.url
          callback = video.requestVideoFrameCallback(next)
          video.play().catch(reject)
        })
        const elapsedMs = performance.now() - playback
        reps.push(...engine.finish())
        if (!frames.length || frames.length > clip.ptsMs.length) throw Error('Unexpected sample count')
        const latencies = frames.map((f) => f.latency).sort((a, b) => a - b)
        return JSON.stringify({
          config,
          name: clip.name,
          frames,
          reps,
          lost,
          loadMs,
          elapsedMs,
          source: clip.ptsMs.length,
          processed: frames.length,
          dropped: clip.ptsMs.length - frames.length,
          decoderDropped: video.getVideoPlaybackQuality().droppedVideoFrames,
          fps: (frames.length * 1000) / elapsedMs,
          latency: latencies.reduce((sum, v) => sum + v, 0) / frames.length,
          p95Ms: latencies[Math.ceil(frames.length * 0.95) - 1],
          heapBytes: performance.memory?.usedJSHeapSize,
        })
      } finally {
        clearTimeout(timeout)
        video.cancelVideoFrameCallback(callback)
        video.removeAttribute('src')
        video.load()
        video.remove()
        pose.close()
      }
    }, clip)
    const { frames, ...result } = JSON.parse(data)
    results.push({ chrome: browser.version(), ...result })
    writeFileSync('.motion-local/live' + (index + 1) + '.json', JSON.stringify(frames))
    writeFileSync('.motion-local/realtime.json', JSON.stringify(results, null, 2))
    console.log(
      index + 1,
      result.name,
      result.processed,
      result.dropped,
      result.latency,
      result.reps.length,
    )
  }
} finally {
  await browser?.close()
  await server.close()
}
