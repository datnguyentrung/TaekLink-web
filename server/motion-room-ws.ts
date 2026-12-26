import type { Server as HttpServer, IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { randomInt, randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'

export const MOTION_ROOM_WS_PATH = '/__motion/ws'
const ROOM_ID_LENGTH = 4
const MAX_VIEWERS_PER_ROOM = 12

export type MotionRoomHudState = {
  visible: boolean
  count: number
  goalReps: number
  goalSeconds: number
  remainingMs: number
  met: boolean
  expired: boolean
  preparing: boolean
  feedback: string
  lost: boolean
}

export type MotionRoomMediaState = {
  active: boolean
  source: 'camera' | 'video'
  aspect: number
  displayRatio: number
  exercise: string
  hud?: MotionRoomHudState
}

export const DEFAULT_MEDIA_STATE: MotionRoomMediaState = {
  active: false,
  source: 'camera',
  aspect: 9 / 16,
  displayRatio: 9 / 16,
  exercise: 'raise',
}

export type MotionRoomClientMessage =
  | { type: 'create_room' }
  | { type: 'join_room'; roomId: string }
  | { type: 'media_state'; state: MotionRoomMediaState }
  | { type: 'rtc_offer'; targetId: string; sdp: unknown }
  | { type: 'rtc_answer'; targetId: string; sdp: unknown }
  | { type: 'rtc_ice'; targetId: string; candidate: unknown }
  | { type: 'ping' }

export type MotionRoomErrorCode = 'ROOM_NOT_FOUND' | 'INVALID_ROOM_ID' | 'ROOM_FULL' | 'BAD_MESSAGE'

export type MotionRoomServerMessage =
  | { type: 'room_created'; roomId: string; hostId: string }
  | {
      type: 'room_joined'
      roomId: string
      viewerId: string
      hostId: string
      hostConnected: boolean
      mediaState: MotionRoomMediaState
    }
  | { type: 'room_error'; code: MotionRoomErrorCode; message: string }
  | { type: 'viewer_joined'; viewerId: string; viewerCount: number }
  | { type: 'viewer_left'; viewerId: string; viewerCount: number }
  | { type: 'media_state'; state: MotionRoomMediaState }
  | { type: 'rtc_offer'; fromId: string; sdp: unknown }
  | { type: 'rtc_answer'; fromId: string; sdp: unknown }
  | { type: 'rtc_ice'; fromId: string; candidate: unknown }
  | { type: 'host_left' }
  | { type: 'pong' }

type PeerEntry = {
  id: string
  socket: WebSocket
  role: 'host' | 'viewer' | null
  roomId: string | null
}

type RoomEntry = {
  roomId: string
  host: PeerEntry
  viewers: Map<string, PeerEntry>
  mediaState: MotionRoomMediaState
}

export function normalizeRoomId(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, ROOM_ID_LENGTH)
}

function generateRoomId(existing: Set<string>): string {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const id = String(randomInt(0, 10 ** ROOM_ID_LENGTH)).padStart(ROOM_ID_LENGTH, '0')
    if (!existing.has(id)) return id
  }
  for (let n = 0; n < 10 ** ROOM_ID_LENGTH; n += 1) {
    const id = String(n).padStart(ROOM_ID_LENGTH, '0')
    if (!existing.has(id)) return id
  }
  throw new Error('Không còn mã phòng khả dụng.')
}

function sendJson(socket: WebSocket, message: MotionRoomServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message))
  }
}

function sanitizeMediaState(raw: unknown): MotionRoomMediaState | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.active !== 'boolean') return null
  const source = r.source === 'video' ? 'video' : 'camera'
  const aspect = typeof r.aspect === 'number' && Number.isFinite(r.aspect) && r.aspect > 0 ? r.aspect : 9 / 16
  const displayRatio =
    typeof r.displayRatio === 'number' && Number.isFinite(r.displayRatio) && r.displayRatio > 0
      ? r.displayRatio
      : aspect
  const exercise = typeof r.exercise === 'string' ? r.exercise.slice(0, 64) : 'raise'
  let hud: MotionRoomHudState | undefined
  if (r.hud && typeof r.hud === 'object') {
    const h = r.hud as Record<string, unknown>
    hud = {
      visible: Boolean(h.visible),
      count: typeof h.count === 'number' && Number.isFinite(h.count) ? h.count : 0,
      goalReps: typeof h.goalReps === 'number' && Number.isFinite(h.goalReps) ? h.goalReps : 0,
      goalSeconds: typeof h.goalSeconds === 'number' && Number.isFinite(h.goalSeconds) ? h.goalSeconds : 0,
      remainingMs: typeof h.remainingMs === 'number' && Number.isFinite(h.remainingMs) ? h.remainingMs : 0,
      met: Boolean(h.met),
      expired: Boolean(h.expired),
      preparing: Boolean(h.preparing),
      feedback: typeof h.feedback === 'string' ? h.feedback.slice(0, 200) : '',
      lost: Boolean(h.lost),
    }
  }
  return hud ? { active: r.active, source, aspect, displayRatio, exercise, hud } : { active: r.active, source, aspect, displayRatio, exercise }
}

export function createMotionRoomManager() {
  const rooms = new Map<string, RoomEntry>()
  const peers = new Map<WebSocket, PeerEntry>()

  function removePeerFromRoom(peer: PeerEntry): void {
    if (!peer.roomId) return
    const room = rooms.get(peer.roomId)
    const previousRole = peer.role
    peer.roomId = null
    peer.role = null
    if (!room) return

    if (previousRole === 'host' && room.host === peer) {
      rooms.delete(room.roomId)
      for (const viewer of room.viewers.values()) {
        viewer.roomId = null
        viewer.role = null
        sendJson(viewer.socket, { type: 'host_left' })
      }
      room.viewers.clear()
      return
    }

    if (previousRole === 'viewer' && room.viewers.delete(peer.id)) {
      sendJson(room.host.socket, {
        type: 'viewer_left',
        viewerId: peer.id,
        viewerCount: room.viewers.size,
      })
    }
  }

  function register(socket: WebSocket): PeerEntry {
    const peer: PeerEntry = {
      id: randomUUID(),
      socket,
      role: null,
      roomId: null,
    }
    peers.set(socket, peer)
    return peer
  }

  function unregister(socket: WebSocket): void {
    const peer = peers.get(socket)
    if (!peer) return
    removePeerFromRoom(peer)
    peers.delete(socket)
  }

  function handleRawMessage(socket: WebSocket, raw: string): void {
    const peer = peers.get(socket)
    if (!peer) return

    let msg: MotionRoomClientMessage
    try {
      msg = JSON.parse(raw) as MotionRoomClientMessage
    } catch {
      sendJson(socket, {
        type: 'room_error',
        code: 'BAD_MESSAGE',
        message: 'Dữ liệu gửi lên không hợp lệ.',
      })
      return
    }

    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      sendJson(socket, {
        type: 'room_error',
        code: 'BAD_MESSAGE',
        message: 'Thông điệp không hợp lệ.',
      })
      return
    }

    switch (msg.type) {
      case 'ping': {
        sendJson(socket, { type: 'pong' })
        return
      }
      case 'create_room': {
        removePeerFromRoom(peer)
        const roomId = generateRoomId(new Set(rooms.keys()))
        peer.role = 'host'
        peer.roomId = roomId
        rooms.set(roomId, {
          roomId,
          host: peer,
          viewers: new Map(),
          mediaState: { ...DEFAULT_MEDIA_STATE },
        })
        sendJson(socket, { type: 'room_created', roomId, hostId: peer.id })
        return
      }
      case 'join_room': {
        const roomId = typeof msg.roomId === 'string' ? normalizeRoomId(msg.roomId) : ''
        if (roomId.length !== ROOM_ID_LENGTH) {
          sendJson(socket, {
            type: 'room_error',
            code: 'INVALID_ROOM_ID',
            message: 'Mã phòng phải gồm đúng 4 chữ số.',
          })
          return
        }
        const room = rooms.get(roomId)
        if (!room) {
          sendJson(socket, {
            type: 'room_error',
            code: 'ROOM_NOT_FOUND',
            message: `Không tìm thấy phòng ${roomId}. Hãy kiểm tra lại mã phòng.`,
          })
          return
        }
        if (room.viewers.size >= MAX_VIEWERS_PER_ROOM) {
          sendJson(socket, {
            type: 'room_error',
            code: 'ROOM_FULL',
            message: `Phòng ${roomId} đã đủ số người xem tối đa (${MAX_VIEWERS_PER_ROOM}).`,
          })
          return
        }
        removePeerFromRoom(peer)
        peer.role = 'viewer'
        peer.roomId = roomId
        room.viewers.set(peer.id, peer)
        sendJson(socket, {
          type: 'room_joined',
          roomId,
          viewerId: peer.id,
          hostId: room.host.id,
          hostConnected: room.host.socket.readyState === WebSocket.OPEN,
          mediaState: room.mediaState,
        })
        sendJson(room.host.socket, {
          type: 'viewer_joined',
          viewerId: peer.id,
          viewerCount: room.viewers.size,
        })
        return
      }
      case 'media_state': {
        if (peer.role !== 'host' || !peer.roomId) return
        const room = rooms.get(peer.roomId)
        if (!room || room.host !== peer) return
        const state = sanitizeMediaState(msg.state)
        if (!state) return
        room.mediaState = state
        for (const viewer of room.viewers.values()) {
          sendJson(viewer.socket, { type: 'media_state', state })
        }
        return
      }
      case 'rtc_offer': {
        if (peer.role !== 'host' || !peer.roomId) return
        const room = rooms.get(peer.roomId)
        if (!room || room.host !== peer) return
        const target = room.viewers.get(msg.targetId)
        if (target) {
          sendJson(target.socket, { type: 'rtc_offer', fromId: peer.id, sdp: msg.sdp })
        }
        return
      }
      case 'rtc_answer': {
        if (peer.role !== 'viewer' || !peer.roomId) return
        const room = rooms.get(peer.roomId)
        if (!room || room.host.id !== msg.targetId) return
        sendJson(room.host.socket, { type: 'rtc_answer', fromId: peer.id, sdp: msg.sdp })
        return
      }
      case 'rtc_ice': {
        if (!peer.roomId) return
        const room = rooms.get(peer.roomId)
        if (!room) return
        if (peer.role === 'host') {
          const target = room.viewers.get(msg.targetId)
          if (target) {
            sendJson(target.socket, { type: 'rtc_ice', fromId: peer.id, candidate: msg.candidate })
          }
        } else if (peer.role === 'viewer' && room.host.id === msg.targetId) {
          sendJson(room.host.socket, { type: 'rtc_ice', fromId: peer.id, candidate: msg.candidate })
        }
        return
      }
      default: {
        sendJson(socket, {
          type: 'room_error',
          code: 'BAD_MESSAGE',
          message: 'Loại thông điệp không được hỗ trợ.',
        })
      }
    }
  }

  function getRoomCount(): number {
    return rooms.size
  }

  return { register, unregister, handleRawMessage, getRoomCount }
}

const attachedServers = new WeakSet<HttpServer>()

export function attachMotionRoomWs(httpServer: HttpServer, path: string = MOTION_ROOM_WS_PATH): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true })
  const manager = createMotionRoomManager()

  wss.on('connection', (socket) => {
    manager.register(socket)
    socket.on('message', (data) => {
      manager.handleRawMessage(socket, String(data))
    })
    socket.on('close', () => {
      manager.unregister(socket)
    })
    socket.on('error', () => {
      manager.unregister(socket)
    })
  })

  if (!attachedServers.has(httpServer)) {
    attachedServers.add(httpServer)
    httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      let pathname: string
      try {
        pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      } catch {
        return
      }
      // Leave Vite HMR and any other upgrade endpoints untouched.
      if (pathname !== path) return
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req)
      })
    })
  }

  return wss
}
