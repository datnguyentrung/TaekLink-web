import { envConfig } from '@/config/env.config'
import { getSupabaseClient } from '@/lib/supabase.client'
import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  DEFAULT_MEDIA_STATE,
  resolveMotionWsUrl,
  type MotionRoomClientMessage,
  type MotionRoomMediaState,
  type MotionRoomServerMessage,
} from './roomTypes'

export type SignalingMode = 'ws' | 'supabase'

export function resolveSignalingMode(): SignalingMode {
  // Explicit WS URL always wins (e.g. self-hosted Render/Railway/VPS WS server).
  if (envConfig.motionWsUrl) return 'ws'
  // Otherwise prefer Supabase Realtime so Vercel static deployments work out of the box.
  if (getSupabaseClient()) return 'supabase'
  // Local dev/preview fallback using the Vite WebSocket plugin on /__motion/ws.
  return 'ws'
}

export function generateFourDigitRoomId(): string {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)
  return String(bytes[0] % 10000).padStart(4, '0')
}

export type RoomTransportCallbacks = {
  onMessage: (message: MotionRoomServerMessage) => void
  onError: (message: string) => void
  onClose: () => void
}

export type RoomTransport = {
  mode: SignalingMode
  send: (message: MotionRoomClientMessage) => void
  close: () => void
}

type BroadcastPayload =
  | { type: 'viewer_hello'; viewerId: string }
  | { type: 'viewer_bye'; viewerId: string }
  | { type: 'media_state'; state: MotionRoomMediaState }
  | { type: 'host_left'; hostId: string }
  | { type: 'rtc_offer'; targetId: string; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_answer'; targetId: string; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_ice'; targetId: string; fromId: string; candidate: RTCIceCandidateInit }

function createWsTransport(
  initialMessage: MotionRoomClientMessage,
  callbacks: RoomTransportCallbacks,
): RoomTransport {
  const ws = new WebSocket(resolveMotionWsUrl())

  ws.onopen = () => {
    ws.send(JSON.stringify(initialMessage))
  }

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as MotionRoomServerMessage
      callbacks.onMessage(msg)
    } catch {
      /* Ignore malformed message */
    }
  }

  ws.onerror = () => {
    callbacks.onError('Không kết nối được máy chủ phòng trực tuyến.')
  }

  ws.onclose = () => {
    callbacks.onClose()
  }

  const heartbeat = window.setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ping' } satisfies MotionRoomClientMessage))
    }
  }, 25000)

  return {
    mode: 'ws',
    send(message) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message))
      }
    },
    close() {
      window.clearInterval(heartbeat)
      ws.close()
    },
  }
}

function getHostPresence(
  channel: RealtimeChannel,
): { hostId: string; mediaState: MotionRoomMediaState } | null {
  const state = channel.presenceState()
  for (const entries of Object.values(state)) {
    for (const entry of entries as Array<Record<string, unknown>>) {
      if (entry.role === 'host' && typeof entry.hostId === 'string') {
        const mediaState =
          entry.mediaState && typeof entry.mediaState === 'object'
            ? (entry.mediaState as MotionRoomMediaState)
            : { ...DEFAULT_MEDIA_STATE }
        return { hostId: entry.hostId, mediaState }
      }
    }
  }
  return null
}

function createSupabaseHostTransport(callbacks: RoomTransportCallbacks): RoomTransport {
  const supabase = getSupabaseClient()
  if (!supabase) {
    window.setTimeout(() => callbacks.onError('Chưa cấu hình Supabase Realtime.'), 0)
    return { mode: 'supabase', send() {}, close() {} }
  }

  const hostId = crypto.randomUUID()
  const roomId = generateFourDigitRoomId()
  const viewers = new Set<string>()
  let subscribed = false
  let closed = false

  const channel = supabase.channel(`motion-room:${roomId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: hostId },
    },
  })

  const broadcast = (payload: BroadcastPayload) => {
    if (closed) return
    void channel.send({ type: 'broadcast', event: 'signal', payload })
  }

  channel
    .on('broadcast', { event: 'signal' }, ({ payload }) => {
      if (closed || !payload || typeof payload !== 'object') return
      const msg = payload as BroadcastPayload
      switch (msg.type) {
        case 'viewer_hello': {
          if (!msg.viewerId) return
          viewers.add(msg.viewerId)
          callbacks.onMessage({
            type: 'viewer_joined',
            viewerId: msg.viewerId,
            viewerCount: viewers.size,
          })
          break
        }
        case 'viewer_bye': {
          if (viewers.delete(msg.viewerId)) {
            callbacks.onMessage({
              type: 'viewer_left',
              viewerId: msg.viewerId,
              viewerCount: viewers.size,
            })
          }
          break
        }
        case 'rtc_answer': {
          if (msg.targetId === hostId) {
            callbacks.onMessage({
              type: 'rtc_answer',
              fromId: msg.fromId,
              sdp: msg.sdp,
            })
          }
          break
        }
        case 'rtc_ice': {
          if (msg.targetId === hostId) {
            callbacks.onMessage({
              type: 'rtc_ice',
              fromId: msg.fromId,
              candidate: msg.candidate,
            })
          }
          break
        }
      }
    })
    .on('presence', { event: 'leave' }, ({ key }) => {
      if (closed || !key) return
      // Only treat the viewer as gone if no active presence entry remains for that key.
      const remaining = channel.presenceState()[key]
      if (Array.isArray(remaining) && remaining.length > 0) return
      if (viewers.delete(key)) {
        callbacks.onMessage({
          type: 'viewer_left',
          viewerId: key,
          viewerCount: viewers.size,
        })
      }
    })
    .subscribe((status) => {
      if (closed) return
      if (status === 'SUBSCRIBED') {
        subscribed = true
        void channel
          .track({ role: 'host', hostId })
          .then(() => {
            if (!closed) {
              callbacks.onMessage({ type: 'room_created', roomId, hostId })
            }
          })
          .catch(() => {
            if (!closed) callbacks.onError('Không thể đăng ký phòng trên Supabase Realtime.')
          })
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        callbacks.onError('Không kết nối được Supabase Realtime.')
      } else if (status === 'CLOSED') {
        callbacks.onClose()
      }
    })

  return {
    mode: 'supabase',
    send(message) {
      if (closed) return
      switch (message.type) {
        case 'media_state': {
          // Do NOT call channel.track() on every media_state update: Supabase Presence
          // emits a 'leave' event when replacing tracked metadata, which would falsely
          // trigger 'host_left' on viewers. Late viewers receive media_state via broadcast
          // as soon as they send 'viewer_hello'.
          broadcast({ type: 'media_state', state: message.state })
          break
        }
        case 'rtc_offer': {
          broadcast({ type: 'rtc_offer', targetId: message.targetId, fromId: hostId, sdp: message.sdp })
          break
        }
        case 'rtc_ice': {
          broadcast({ type: 'rtc_ice', targetId: message.targetId, fromId: hostId, candidate: message.candidate })
          break
        }
      }
    },
    close() {
      if (closed) return
      if (subscribed) {
        void channel.send({
          type: 'broadcast',
          event: 'signal',
          payload: { type: 'host_left', hostId } satisfies BroadcastPayload,
        })
      }
      closed = true
      void supabase.removeChannel(channel)
    },
  }
}

function createSupabaseViewerTransport(
  roomId: string,
  callbacks: RoomTransportCallbacks,
): RoomTransport {
  const supabase = getSupabaseClient()
  if (!supabase) {
    window.setTimeout(() => callbacks.onError('Chưa cấu hình Supabase Realtime.'), 0)
    return { mode: 'supabase', send() {}, close() {} }
  }

  const viewerId = crypto.randomUUID()
  let hostId: string | null = null
  let joined = false
  let closed = false
  let lookupTimer: number | null = null

  const channel = supabase.channel(`motion-room:${roomId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: viewerId },
    },
  })

  const clearLookupTimer = () => {
    if (lookupTimer !== null) {
      window.clearTimeout(lookupTimer)
      lookupTimer = null
    }
  }

  const tryJoinHost = () => {
    if (closed || joined) return
    const host = getHostPresence(channel)
    if (!host) return
    joined = true
    hostId = host.hostId
    clearLookupTimer()
    callbacks.onMessage({
      type: 'room_joined',
      roomId,
      viewerId,
      hostId: host.hostId,
      hostConnected: true,
      mediaState: host.mediaState,
    })
    void channel.track({ role: 'viewer', viewerId })
    void channel.send({
      type: 'broadcast',
      event: 'signal',
      payload: { type: 'viewer_hello', viewerId } satisfies BroadcastPayload,
    })
  }

  channel
    .on('presence', { event: 'sync' }, () => {
      tryJoinHost()
    })
    .on('presence', { event: 'leave' }, ({ key }) => {
      if (closed || !joined) return
      if (hostId && key === hostId) {
        const remaining = channel.presenceState()[hostId]
        if (Array.isArray(remaining) && remaining.length > 0) return
        callbacks.onMessage({ type: 'host_left' })
      }
    })
    .on('broadcast', { event: 'signal' }, ({ payload }) => {
      if (closed || !payload || typeof payload !== 'object') return
      const msg = payload as BroadcastPayload
      switch (msg.type) {
        case 'media_state': {
          callbacks.onMessage({ type: 'media_state', state: msg.state })
          break
        }
        case 'host_left': {
          if (!hostId || msg.hostId === hostId) {
            callbacks.onMessage({ type: 'host_left' })
          }
          break
        }
        case 'rtc_offer': {
          if (msg.targetId === viewerId) {
            hostId = msg.fromId
            callbacks.onMessage({
              type: 'rtc_offer',
              fromId: msg.fromId,
              sdp: msg.sdp,
            })
          }
          break
        }
        case 'rtc_ice': {
          if (msg.targetId === viewerId) {
            callbacks.onMessage({
              type: 'rtc_ice',
              fromId: msg.fromId,
              candidate: msg.candidate,
            })
          }
          break
        }
      }
    })
    .subscribe((status) => {
      if (closed) return
      if (status === 'SUBSCRIBED') {
        tryJoinHost()
        if (!joined) {
          // Give Supabase presence a brief window to finish syncing before declaring room missing.
          lookupTimer = window.setTimeout(() => {
            if (!closed && !joined) {
              callbacks.onMessage({
                type: 'room_error',
                code: 'ROOM_NOT_FOUND',
                message: `Không tìm thấy phòng ${roomId}. Hãy kiểm tra lại mã phòng.`,
              })
            }
          }, 1800)
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearLookupTimer()
        callbacks.onError('Không kết nối được Supabase Realtime.')
      } else if (status === 'CLOSED') {
        clearLookupTimer()
        callbacks.onClose()
      }
    })

  return {
    mode: 'supabase',
    send(message) {
      if (closed) return
      switch (message.type) {
        case 'rtc_answer': {
          void channel.send({
            type: 'broadcast',
            event: 'signal',
            payload: {
              type: 'rtc_answer',
              targetId: message.targetId,
              fromId: viewerId,
              sdp: message.sdp,
            } satisfies BroadcastPayload,
          })
          break
        }
        case 'rtc_ice': {
          void channel.send({
            type: 'broadcast',
            event: 'signal',
            payload: {
              type: 'rtc_ice',
              targetId: message.targetId,
              fromId: viewerId,
              candidate: message.candidate,
            } satisfies BroadcastPayload,
          })
          break
        }
      }
    },
    close() {
      if (closed) return
      clearLookupTimer()
      if (joined) {
        void channel.send({
          type: 'broadcast',
          event: 'signal',
          payload: { type: 'viewer_bye', viewerId } satisfies BroadcastPayload,
        })
      }
      closed = true
      void supabase.removeChannel(channel)
    },
  }
}

export function createHostRoomTransport(callbacks: RoomTransportCallbacks): RoomTransport {
  if (resolveSignalingMode() === 'supabase') {
    return createSupabaseHostTransport(callbacks)
  }
  return createWsTransport({ type: 'create_room' }, callbacks)
}

export function createViewerRoomTransport(
  roomId: string,
  callbacks: RoomTransportCallbacks,
): RoomTransport {
  if (resolveSignalingMode() === 'supabase') {
    return createSupabaseViewerTransport(roomId, callbacks)
  }
  return createWsTransport({ type: 'join_room', roomId }, callbacks)
}
