import { createServer } from 'node:http'
import { attachMotionRoomWs, MOTION_ROOM_WS_PATH } from './motion-room-ws.ts'

const port = Number(process.env.PORT ?? 8090)
const host = process.env.HOST ?? '0.0.0.0'

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, wsPath: MOTION_ROOM_WS_PATH }))
    return
  }
  res.writeHead(404)
  res.end()
})

attachMotionRoomWs(server, MOTION_ROOM_WS_PATH)

server.listen(port, host, () => {
  console.log(`Motion Lab WebSocket server listening on ws://${host}:${port}${MOTION_ROOM_WS_PATH}`)
})
