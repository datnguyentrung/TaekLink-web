import { describe, expect, it } from 'vitest'
import { createMotionRoomManager, normalizeRoomId, type MotionRoomServerMessage } from '../../../../server/motion-room-ws.ts'
import type { WebSocket } from 'ws'

function createFakeSocket() {
  const sent: MotionRoomServerMessage[] = []
  const socket = {
    readyState: 1,
    send(data: string) {
      sent.push(JSON.parse(data) as MotionRoomServerMessage)
    },
  } as unknown as WebSocket
  return { socket, sent }
}

describe('motion-room-ws manager', () => {
  it('normalizes room IDs to 4 digits only', () => {
    expect(normalizeRoomId('  48-29a  ')).toBe('4829')
    expect(normalizeRoomId('123456')).toBe('1234')
    expect(normalizeRoomId('12a')).toBe('12')
  })

  it('creates a 4-digit numeric room ID and rejects invalid/missing rooms', () => {
    const manager = createMotionRoomManager()
    const host = createFakeSocket()
    const viewer = createFakeSocket()
    manager.register(host.socket)
    manager.register(viewer.socket)

    manager.handleRawMessage(host.socket, JSON.stringify({ type: 'create_room' }))
    const created = host.sent.at(-1)
    expect(created?.type).toBe('room_created')
    if (created?.type !== 'room_created') throw new Error('expected room_created')
    expect(created.roomId).toMatch(/^\d{4}$/)

    manager.handleRawMessage(viewer.socket, JSON.stringify({ type: 'join_room', roomId: '123' }))
    expect(viewer.sent.at(-1)).toMatchObject({ type: 'room_error', code: 'INVALID_ROOM_ID' })

    const missingId = created.roomId === '9999' ? '0000' : '9999'
    manager.handleRawMessage(viewer.socket, JSON.stringify({ type: 'join_room', roomId: missingId }))
    expect(viewer.sent.at(-1)).toMatchObject({ type: 'room_error', code: 'ROOM_NOT_FOUND' })
  })

  it('allows joining when camera is off and relays media_state and WebRTC signaling', () => {
    const manager = createMotionRoomManager()
    const host = createFakeSocket()
    const viewer = createFakeSocket()
    const lateViewer = createFakeSocket()
    manager.register(host.socket)
    manager.register(viewer.socket)
    manager.register(lateViewer.socket)

    manager.handleRawMessage(host.socket, JSON.stringify({ type: 'create_room' }))
    const created = host.sent.at(-1)
    if (created?.type !== 'room_created') throw new Error('expected room_created')

    // Viewer joins before host turns on camera
    manager.handleRawMessage(
      viewer.socket,
      JSON.stringify({ type: 'join_room', roomId: created.roomId.toLowerCase() }),
    )
    const joined = viewer.sent.at(-1)
    expect(joined?.type).toBe('room_joined')
    if (joined?.type !== 'room_joined') throw new Error('expected room_joined')
    expect(joined.mediaState.active).toBe(false)
    expect(joined.hostConnected).toBe(true)

    expect(host.sent.at(-1)).toMatchObject({
      type: 'viewer_joined',
      viewerId: joined.viewerId,
      viewerCount: 1,
    })

    // Host updates media_state to active
    const activeState = {
      active: true,
      source: 'camera' as const,
      aspect: 9 / 16,
      displayRatio: 9 / 16,
      exercise: 'raise',
      hud: {
        visible: true,
        count: 3,
        goalReps: 10,
        goalSeconds: 30,
        remainingMs: 22000,
        met: false,
        expired: false,
        preparing: false,
        feedback: 'Nâng cao hơn',
        lost: false,
      },
    }
    manager.handleRawMessage(host.socket, JSON.stringify({ type: 'media_state', state: activeState }))
    expect(viewer.sent.at(-1)).toEqual({ type: 'media_state', state: activeState })

    // Late viewer receives cached active state immediately
    manager.handleRawMessage(lateViewer.socket, JSON.stringify({ type: 'join_room', roomId: created.roomId }))
    const lateJoined = lateViewer.sent.at(-1)
    expect(lateJoined?.type).toBe('room_joined')
    if (lateJoined?.type !== 'room_joined') throw new Error('expected room_joined')
    expect(lateJoined.mediaState).toEqual(activeState)

    // Relay offer, answer, and ICE between host and first viewer
    manager.handleRawMessage(
      host.socket,
      JSON.stringify({ type: 'rtc_offer', targetId: joined.viewerId, sdp: { type: 'offer', sdp: 'v=0' } }),
    )
    expect(viewer.sent.at(-1)).toEqual({
      type: 'rtc_offer',
      fromId: created.hostId,
      sdp: { type: 'offer', sdp: 'v=0' },
    })

    manager.handleRawMessage(
      viewer.socket,
      JSON.stringify({ type: 'rtc_answer', targetId: created.hostId, sdp: { type: 'answer', sdp: 'v=0' } }),
    )
    expect(host.sent.at(-1)).toEqual({
      type: 'rtc_answer',
      fromId: joined.viewerId,
      sdp: { type: 'answer', sdp: 'v=0' },
    })

    manager.handleRawMessage(
      viewer.socket,
      JSON.stringify({ type: 'rtc_ice', targetId: created.hostId, candidate: { candidate: 'abc' } }),
    )
    expect(host.sent.at(-1)).toEqual({
      type: 'rtc_ice',
      fromId: joined.viewerId,
      candidate: { candidate: 'abc' },
    })

    // First viewer leaves -> host notified
    manager.unregister(viewer.socket)
    expect(host.sent.at(-1)).toEqual({
      type: 'viewer_left',
      viewerId: joined.viewerId,
      viewerCount: 1,
    })

    // Host leaves -> remaining viewers notified and room deleted
    manager.unregister(host.socket)
    expect(lateViewer.sent.at(-1)).toEqual({ type: 'host_left' })
    expect(manager.getRoomCount()).toBe(0)
  })
})
