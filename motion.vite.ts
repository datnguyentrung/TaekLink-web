import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { attachMotionRoomWs, MOTION_ROOM_WS_PATH } from './server/motion-room-ws.ts'

const folder = 'video_test_task'
// Private recordings and scratch images that must not be published.
const unpublished = [folder, '.temp']
function inventory(root: string) {
  if (!existsSync(root)) return []
  return readdirSync(root)
    .filter((name) => /\.mp4$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'vi'))
    .map((name) => {
      const label = name.normalize('NFC').toLowerCase()
      const exercise = label.includes('chạy')
        ? 'run'
        : label.includes('vẩy')
          ? 'flick'
          : label.includes('hất')
            ? 'swing'
            : 'raise'
      const view = label.includes('ngang') ? (label.includes('chính diện') ? 'mixed' : 'side') : 'front'
      const rough = label.match(/khoảng [^_]+/)?.[0] ?? ''
      let ptsMs: number[] | undefined
      let fps = 30
      try {
        const raw = execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-select_streams',
            'v:0',
            '-show_entries',
            'stream=r_frame_rate:frame=best_effort_timestamp_time',
            '-of',
            'json',
            resolve(root, name),
          ],
          { encoding: 'utf8', windowsHide: true },
        )
        const { frames, streams } = JSON.parse(raw)
        const [n, d] = streams[0].r_frame_rate.split('/').map(Number)
        fps = n / d || fps
        ptsMs = frames.map(
          (f: { best_effort_timestamp_time: string }) => Number(f.best_effort_timestamp_time) * 1000,
        )
      } catch {
        console.warn('Motion Lab: ffprobe unavailable, assuming 30 fps', name)
      }
      return {
        name,
        exercise,
        view,
        rough,
        fps,
        ptsMs,
        url: '/' + folder + '/' + encodeURIComponent(name),
      }
    })
}

export function motionLab(): Plugin {
  return {
    name: 'local-motion-lab',
    // Keep private recordings outside every production output, even during build.
    config: () => ({ build: { copyPublicDir: false } }),
    writeBundle({ dir }) {
      if (!dir) return
      for (const entry of readdirSync('public')) {
        if (!unpublished.includes(entry.toLowerCase()))
          cpSync(resolve('public', entry), resolve(dir, entry), { recursive: true })
      }
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        attachMotionRoomWs(server.httpServer as Parameters<typeof attachMotionRoomWs>[0], MOTION_ROOM_WS_PATH)
      }
    },
    configureServer(server) {
      if (server.httpServer) {
        attachMotionRoomWs(server.httpServer as Parameters<typeof attachMotionRoomWs>[0], MOTION_ROOM_WS_PATH)
      }
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? ''
        if (url === MOTION_ROOM_WS_PATH) return next()
        let path: string
        try {
          path = decodeURIComponent(url).replaceAll('\\', '/').toLowerCase()
        } catch {
          return next()
        }
        if (!['/__motion/', '/' + folder + '/', '/.motion-local/'].some((x) => path.includes(x)))
          return next()
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
          path.includes('/.motion-local/')
        ) {
          res.statusCode = 403
          return res.end()
        }
        if (url === '/__motion/clips') {
          res.setHeader('Content-Type', 'application/json')
          return res.end(JSON.stringify(inventory(resolve('public', folder))))
        }
        if (url === '/__motion/pose.task') {
          const file = '.motion-local/pose.task'
          if (!existsSync(file)) {
            res.statusCode = 404
            return res.end()
          }
          res.setHeader('Content-Type', 'application/octet-stream')
          return res.end(readFileSync(file))
        }
        next()
      })
    },
  }
}
