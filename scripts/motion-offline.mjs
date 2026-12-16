import { chromium } from 'playwright'
import fs from 'node:fs'
import { createServer } from 'vite'
const server = await createServer({
  server: { host: '127.0.0.1', port: 5198, strictPort: true, hmr: false },
})
await server.listen()
const b = await chromium.launch({ channel: 'chrome' })
try {
  const p = await b.newPage()
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 200))
  })
  await p.goto('http://127.0.0.1:5198/__motion/clips')
  console.log(b.version())
  const clips = await p.evaluate(async () => (await fetch('/__motion/clips')).json())
  if (!clips.length || clips.some((c) => !c.ptsMs?.length))
    throw Error('Expected MP4 clips with ffprobe timestamps')
  for (let i = 1; i <= clips.length; i++) {
    const data = await p.evaluate(async (i) => {
      const { scan } = await import('/src/features/motion-assessment/pose.ts')
      const clip = (await (await fetch('/__motion/clips')).json())[i - 1]
      const { frames, ...stats } = await scan(clip, new AbortController().signal, () => {})
      return JSON.stringify({ clip, frames, stats, heap: performance.memory.usedJSHeapSize })
    }, i)
    const { frames, ...record } = JSON.parse(data)
    if (frames.length !== record.clip.ptsMs.length || !frames.some((f) => f.people.length))
      throw Error('No reliable scan: ' + record.clip.name)
    console.log(
      i,
      record.clip.name,
      frames.length,
      frames.filter((f) => f.people.length).length,
      record.stats,
    )
    fs.writeFileSync('.motion-local/' + i + '.json', JSON.stringify(frames))
    fs.writeFileSync('.motion-local/meta' + i + '.json', JSON.stringify(record))
  }
} finally {
  await b.close()
  await server.close()
}
