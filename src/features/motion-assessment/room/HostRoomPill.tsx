import { useState } from 'react'
import { Check, Copy, Link2, RefreshCw, Users } from 'lucide-react'
import { toast } from 'sonner'
import type { MotionRoomHostState } from './useMotionRoomHost'
import styles from './room.module.scss'

interface Props {
  room: MotionRoomHostState
}

export function HostRoomPill({ room }: Props) {
  const [copiedId, setCopiedId] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  async function copyRoomId() {
    if (!room.roomId) return
    try {
      await navigator.clipboard.writeText(room.roomId)
      setCopiedId(true)
      toast.success(`Đã sao chép mã phòng ${room.roomId}`)
      window.setTimeout(() => setCopiedId(false), 1600)
    } catch {
      toast.error('Không sao chép được mã phòng.')
    }
  }

  async function copyInviteLink() {
    if (!room.roomId) return
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room.roomId)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedLink(true)
      toast.success('Đã sao chép liên kết phòng')
      window.setTimeout(() => setCopiedLink(false), 1600)
    } catch {
      toast.error('Không sao chép được liên kết phòng.')
    }
  }

  const label =
    room.status === 'connected' && room.roomId
      ? room.roomId
      : room.status === 'error'
        ? 'Lỗi kết nối'
        : 'Đang tạo…'

  return (
    <div className={styles.hostPill} aria-label="Thông tin phòng trực tiếp">
      <span
        className={styles.statusDot}
        data-state={room.status}
        title={room.error || (room.status === 'connected' ? 'Phòng đang mở' : 'Đang kết nối máy chủ phòng')}
        aria-hidden="true"
      />
      <span className={styles.roomCodeLabel} data-testid="motion-room-id">
        {label}
      </span>

      {room.status === 'error' ? (
        <button
          type="button"
          className={styles.pillButton}
          aria-label="Kết nối lại phòng"
          title="Kết nối lại phòng"
          onClick={room.retry}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      ) : (
        <>
          <button
            type="button"
            className={styles.pillButton}
            disabled={!room.roomId}
            aria-label="Sao chép mã phòng"
            title="Sao chép mã phòng"
            onClick={() => void copyRoomId()}
          >
            {copiedId ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={styles.pillButton}
            disabled={!room.roomId}
            aria-label="Sao chép liên kết phòng"
            title="Sao chép liên kết phòng"
            onClick={() => void copyInviteLink()}
          >
            {copiedLink ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
          </button>
          <span className={styles.viewerCount} title="Số người đang xem" aria-label={`${room.viewerCount} người xem`}>
            <Users size={14} aria-hidden="true" />
            <span>{room.viewerCount}</span>
          </span>
        </>
      )}
    </div>
  )
}
