import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_MEDIA_STATE,
  normalizeRoomId,
  resolveMotionWsUrl,
  RTC_ICE_SERVERS,
  type MotionRoomClientMessage,
  type MotionRoomMediaState,
  type MotionRoomServerMessage,
  type RoomConnectionStatus,
} from './roomTypes'

export type MotionRoomViewerState = {
  status: RoomConnectionStatus
  roomId: string
  mediaState: MotionRoomMediaState
  remoteStream: MediaStream | null
  hostLeft: boolean
  error: string
  reconnect: () => void
}

export function useMotionRoomViewer(rawRoomId: string): MotionRoomViewerState {
  const roomId = normalizeRoomId(rawRoomId)
  const [status, setStatus] = useState<RoomConnectionStatus>('connecting')
  const [mediaState, setMediaState] = useState<MotionRoomMediaState>(DEFAULT_MEDIA_STATE)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [hostLeft, setHostLeft] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])

  const closePeer = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null
      pcRef.current.ontrack = null
      pcRef.current.close()
      pcRef.current = null
    }
    pendingIceRef.current = []
    setRemoteStream(null)
  }, [])

  useEffect(() => {
    if (!roomId) return

    let cancelled = false
    pendingIceRef.current = []

    const ws = new WebSocket(resolveMotionWsUrl())
    wsRef.current = ws

    const send = (msg: MotionRoomClientMessage) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg))
      }
    }

    ws.onopen = () => {
      if (cancelled) return
      send({ type: 'join_room', roomId })
    }

    ws.onmessage = async (event) => {
      if (cancelled) return
      let msg: MotionRoomServerMessage
      try {
        msg = JSON.parse(String(event.data)) as MotionRoomServerMessage
      } catch {
        return
      }

      switch (msg.type) {
        case 'room_joined': {
          setStatus('connected')
          setError('')
          setHostLeft(!msg.hostConnected)
          setMediaState(msg.mediaState)
          if (!msg.mediaState.active) {
            closePeer()
          }
          break
        }
        case 'room_error': {
          setStatus('error')
          setError(msg.message)
          break
        }
        case 'media_state': {
          setMediaState(msg.state)
          if (!msg.state.active) {
            closePeer()
          }
          break
        }
        case 'host_left': {
          setHostLeft(true)
          setMediaState((prev) => ({ ...prev, active: false }))
          closePeer()
          break
        }
        case 'rtc_offer': {
          closePeer()
          const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS })
          pcRef.current = pc

          pc.ontrack = (trackEvent) => {
            if (cancelled) return
            const stream = trackEvent.streams[0] ?? new MediaStream([trackEvent.track])
            setRemoteStream(stream)
          }

          pc.onicecandidate = (iceEvent) => {
            if (iceEvent.candidate) {
              send({
                type: 'rtc_ice',
                targetId: msg.fromId,
                candidate: iceEvent.candidate.toJSON(),
              })
            }
          }

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp))
            const queued = pendingIceRef.current.splice(0)
            for (const candidate of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {
                /* Ignore invalid early candidate */
              })
            }
            const answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)
            if (pc.localDescription && !cancelled) {
              send({
                type: 'rtc_answer',
                targetId: msg.fromId,
                sdp: pc.localDescription.toJSON(),
              })
            }
          } catch {
            if (!cancelled) closePeer()
          }
          break
        }
        case 'rtc_ice': {
          const pc = pcRef.current
          if (!pc || !pc.remoteDescription) {
            pendingIceRef.current.push(msg.candidate)
            return
          }
          void pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {
            /* Ignore stale ICE candidate */
          })
          break
        }
      }
    }

    ws.onerror = () => {
      if (cancelled) return
      setStatus('error')
      setError('Không kết nối được máy chủ phòng trực tuyến.')
    }

    ws.onclose = () => {
      if (cancelled) return
      setStatus((prev) => (prev === 'error' ? 'error' : 'closed'))
      closePeer()
    }

    const heartbeat = window.setInterval(() => {
      send({ type: 'ping' })
    }, 25000)

    return () => {
      cancelled = true
      window.clearInterval(heartbeat)
      closePeer()
      ws.close()
      wsRef.current = null
    }
  }, [attempt, closePeer, roomId])

  const reconnect = useCallback(() => {
    setStatus('connecting')
    setError('')
    setHostLeft(false)
    setRemoteStream(null)
    setAttempt((n) => n + 1)
  }, [])

  if (!roomId) {
    return {
      status: 'error',
      roomId,
      mediaState,
      remoteStream: null,
      hostLeft: false,
      error: 'Mã phòng không hợp lệ.',
      reconnect,
    }
  }

  return { status, roomId, mediaState, remoteStream, hostLeft, error, reconnect }
}
