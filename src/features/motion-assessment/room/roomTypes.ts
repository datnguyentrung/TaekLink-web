import { envConfig } from '@/config/env.config'

export const MOTION_ROOM_WS_PATH = '/__motion/ws'

export const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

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
  | { type: 'rtc_offer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_answer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_ice'; targetId: string; candidate: RTCIceCandidateInit }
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
  | { type: 'rtc_offer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_answer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc_ice'; fromId: string; candidate: RTCIceCandidateInit }
  | { type: 'host_left' }
  | { type: 'pong' }

export type RoomConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'error'

export function resolveMotionWsUrl(): string {
  if (envConfig.motionWsUrl) return envConfig.motionWsUrl
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}${MOTION_ROOM_WS_PATH}`
}

export function normalizeRoomId(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4)
}
