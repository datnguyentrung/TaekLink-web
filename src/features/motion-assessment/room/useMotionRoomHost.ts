import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { MotionLabState } from '../useMotionLab'
import { createCompositeBroadcaster } from './compositeStream'
import {
  resolveMotionWsUrl,
  RTC_ICE_SERVERS,
  type MotionRoomClientMessage,
  type MotionRoomMediaState,
  type MotionRoomServerMessage,
  type RoomConnectionStatus,
} from './roomTypes'

export type MotionRoomHostState = {
  roomId: string | null
  status: RoomConnectionStatus
  viewerCount: number
  error: string
  retry: () => void
}

function computeRemainingMs(lab: MotionLabState): number {
  const { state, goalSeconds } = lab.round
  const goalMs = goalSeconds * 1000
  if (state.expired) return 0
  if (state.startedAt === null) return goalMs
  return Math.max(0, goalMs - (performance.now() - state.startedAt))
}

export function useMotionRoomHost(
  lab: MotionLabState,
  overlayCanvasRef: RefObject<HTMLCanvasElement | null>,
  enabled = true,
): MotionRoomHostState {
  const [roomId, setRoomId] = useState<string | null>(null)
  const [status, setStatus] = useState<RoomConnectionStatus>('idle')
  const [viewerCount, setViewerCount] = useState(0)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const wsRef = useRef<WebSocket | null>(null)
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const viewerIdsRef = useRef<Set<string>>(new Set())
  const labRef = useRef(lab)
  const lastStateJsonRef = useRef('')
  const lastHudSentAtRef = useRef(0)

  useEffect(() => {
    labRef.current = lab
  })

  const mediaActive = lab.cam ? lab.active : Boolean(lab.clip.url && lab.duration > 0)
  const mediaActiveRef = useRef(mediaActive)
  useEffect(() => {
    mediaActiveRef.current = mediaActive
  }, [mediaActive])

  const broadcasterRef = useRef<ReturnType<typeof createCompositeBroadcaster> | null>(null)
  const ensureBroadcaster = useCallback(() => {
    if (!broadcasterRef.current) {
      broadcasterRef.current = createCompositeBroadcaster(() => {
        const current = labRef.current
        return {
          video: current.video.current,
          overlayCanvas: overlayCanvasRef.current,
          mirror: current.mirror,
          angle: current.angle,
          aspect: current.aspect,
          displayRatio: current.display,
        }
      })
    }
    return broadcasterRef.current
  }, [overlayCanvasRef])

  const send = useCallback((message: MotionRoomClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
    }
  }, [])

  const closePeer = useCallback((viewerId: string) => {
    const pc = peersRef.current.get(viewerId)
    if (pc) {
      pc.onicecandidate = null
      pc.onconnectionstatechange = null
      pc.close()
      peersRef.current.delete(viewerId)
    }
  }, [])

  const closeAllPeers = useCallback(() => {
    for (const id of Array.from(peersRef.current.keys())) {
      closePeer(id)
    }
  }, [closePeer])

  const buildMediaState = useCallback((): MotionRoomMediaState => {
    const current = labRef.current
    const active = current.cam ? current.active : Boolean(current.clip.url && current.duration > 0)
    const hudVisible =
      current.cam && (current.active || current.round.count > 0 || current.round.state.expired)
    return {
      active,
      source: current.cam ? 'camera' : 'video',
      aspect: current.aspect,
      displayRatio: current.display,
      exercise: current.config.exercise,
      hud: {
        visible: hudVisible,
        count: current.round.count,
        goalReps: current.round.goalReps,
        goalSeconds: current.round.goalSeconds,
        remainingMs: computeRemainingMs(current),
        met: current.round.met,
        expired: current.round.state.expired,
        preparing: Boolean(current.preparing),
        feedback: current.feedback,
        lost: Boolean(current.sample?.issue),
      },
    }
  }, [])

  const createOfferForViewer = useCallback(
    async (viewerId: string) => {
      if (!mediaActiveRef.current) return
      closePeer(viewerId)
      const stream = ensureBroadcaster().start()
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS })
      peersRef.current.set(viewerId, pc)

      for (const track of stream.getVideoTracks()) {
        pc.addTrack(track, stream)
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          send({
            type: 'rtc_ice',
            targetId: viewerId,
            candidate: event.candidate.toJSON(),
          })
        }
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(viewerId)
        }
      }

      try {
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        if (pc.localDescription && peersRef.current.get(viewerId) === pc) {
          send({
            type: 'rtc_offer',
            targetId: viewerId,
            sdp: pc.localDescription.toJSON(),
          })
        }
      } catch {
        closePeer(viewerId)
      }
    },
    [closePeer, ensureBroadcaster, send],
  )

  // Connect WebSocket signaling channel when host mode mounts
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    viewerIdsRef.current.clear()
    lastStateJsonRef.current = ''

    const ws = new WebSocket(resolveMotionWsUrl())
    wsRef.current = ws

    ws.onopen = () => {
      if (cancelled) return
      ws.send(JSON.stringify({ type: 'create_room' } satisfies MotionRoomClientMessage))
    }

    ws.onmessage = (event) => {
      if (cancelled) return
      let msg: MotionRoomServerMessage
      try {
        msg = JSON.parse(String(event.data)) as MotionRoomServerMessage
      } catch {
        return
      }

      switch (msg.type) {
        case 'room_created': {
          setRoomId(msg.roomId)
          setStatus('connected')
          setError('')
          const initial = buildMediaState()
          lastStateJsonRef.current = JSON.stringify(initial)
          ws.send(JSON.stringify({ type: 'media_state', state: initial } satisfies MotionRoomClientMessage))
          break
        }
        case 'viewer_joined': {
          viewerIdsRef.current.add(msg.viewerId)
          setViewerCount(msg.viewerCount)
          const current = buildMediaState()
          lastStateJsonRef.current = JSON.stringify(current)
          ws.send(JSON.stringify({ type: 'media_state', state: current } satisfies MotionRoomClientMessage))
          if (mediaActiveRef.current) {
            void createOfferForViewer(msg.viewerId)
          }
          break
        }
        case 'viewer_left': {
          viewerIdsRef.current.delete(msg.viewerId)
          setViewerCount(msg.viewerCount)
          closePeer(msg.viewerId)
          if (viewerIdsRef.current.size === 0) {
            broadcasterRef.current?.stop()
          }
          break
        }
        case 'rtc_answer': {
          const pc = peersRef.current.get(msg.fromId)
          if (pc && pc.signalingState !== 'closed') {
            void pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {
              /* Ignore stale answer */
            })
          }
          break
        }
        case 'rtc_ice': {
          const pc = peersRef.current.get(msg.fromId)
          if (pc && pc.signalingState !== 'closed') {
            void pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {
              /* Ignore stale ICE candidate */
            })
          }
          break
        }
        case 'room_error': {
          setError(msg.message)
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
      closeAllPeers()
      broadcasterRef.current?.stop()
    }

    const heartbeat = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' } satisfies MotionRoomClientMessage))
      }
    }, 25000)

    return () => {
      cancelled = true
      window.clearInterval(heartbeat)
      closeAllPeers()
      broadcasterRef.current?.stop()
      ws.close()
      wsRef.current = null
    }
  }, [attempt, buildMediaState, closeAllPeers, closePeer, createOfferForViewer, enabled])

  // Broadcast active/source/layout state immediately when changed & manage WebRTC offers
  useEffect(() => {
    if (!enabled || status !== 'connected' || !roomId) return
    const next = buildMediaState()
    const json = JSON.stringify(next)
    const now = performance.now()
    const coreChanged =
      !lastStateJsonRef.current ||
      (() => {
        try {
          const prev = JSON.parse(lastStateJsonRef.current) as MotionRoomMediaState
          return (
            prev.active !== next.active ||
            prev.source !== next.source ||
            prev.displayRatio !== next.displayRatio ||
            prev.exercise !== next.exercise ||
            prev.hud?.count !== next.hud?.count ||
            prev.hud?.expired !== next.hud?.expired ||
            prev.hud?.preparing !== next.hud?.preparing ||
            prev.hud?.visible !== next.hud?.visible ||
            prev.hud?.met !== next.hud?.met
          )
        } catch {
          return true
        }
      })()

    if (json !== lastStateJsonRef.current && (coreChanged || now - lastHudSentAtRef.current >= 250)) {
      lastStateJsonRef.current = json
      lastHudSentAtRef.current = now
      send({ type: 'media_state', state: next })
    }

    if (!mediaActive) {
      closeAllPeers()
      broadcasterRef.current?.stop()
      return
    }

    // Start offering to any connected viewer without an active peer connection.
    for (const id of viewerIdsRef.current) {
      const existing = peersRef.current.get(id)
      if (!existing || existing.connectionState === 'closed' || existing.connectionState === 'failed') {
        void createOfferForViewer(id)
      }
    }
  }, [
    buildMediaState,
    closeAllPeers,
    createOfferForViewer,
    enabled,
    lab.aspect,
    lab.cam,
    lab.config.exercise,
    lab.display,
    lab.feedback,
    lab.preparing,
    lab.round.count,
    lab.round.goalReps,
    lab.round.goalSeconds,
    lab.round.met,
    lab.round.state.expired,
    lab.round.state.startedAt,
    lab.sample?.issue,
    mediaActive,
    roomId,
    send,
    status,
    viewerCount,
  ])

  const retry = useCallback(() => {
    setStatus('connecting')
    setError('')
    setRoomId(null)
    setViewerCount(0)
    setAttempt((n) => n + 1)
  }, [])

  return { roomId, status, viewerCount, error, retry }
}
