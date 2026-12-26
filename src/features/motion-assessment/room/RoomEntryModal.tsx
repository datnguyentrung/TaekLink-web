import { useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, Video } from 'lucide-react'
import clsx from 'clsx'
import controls from '../../support/workbench/styles/controls.module.scss'
import { normalizeRoomId } from './roomTypes'
import styles from './room.module.scss'

interface Props {
  onCreateRoom: () => void
  onJoinRoom: (roomId: string) => void
}

export function RoomEntryModal({ onCreateRoom, onJoinRoom }: Props) {
  const [joining, setJoining] = useState(false)
  const [roomId, setRoomId] = useState('')
  const [error, setError] = useState('')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const normalized = normalizeRoomId(roomId)
    if (normalized.length !== 4) {
      setError('Vui lòng nhập đủ 4 chữ số của mã phòng.')
      return
    }
    setError('')
    onJoinRoom(normalized)
  }

  return (
    <div className={styles.gatePage}>
      <section className={styles.gateCard} aria-labelledby="motion-room-title">
        <header className={styles.gateHeader}>
          <h1 id="motion-room-title">Motion Lab</h1>
          <p>
            {joining
              ? 'Nhập mã phòng từ chủ phòng để xem video trực tiếp. Nếu chủ phòng chưa bật camera, bạn vẫn vào phòng được.'
              : 'Chọn tạo phòng mới để phân tích chuyển động, hoặc vào phòng bằng mã để xem trực tiếp từ chủ phòng.'}
          </p>
        </header>

        {!joining ? (
          <div className={styles.choiceGrid}>
            <button type="button" className={clsx(styles.choiceCard, styles.choicePrimary)} onClick={onCreateRoom}>
              <span className={styles.choiceIcon} aria-hidden="true">
                <Video size={20} />
              </span>
              <strong>Tạo phòng</strong>
              <span>Mở phòng phân tích mới và nhận mã phòng để chia sẻ cho người xem.</span>
            </button>

            <button
              type="button"
              className={styles.choiceCard}
              onClick={() => {
                setError('')
                setJoining(true)
              }}
            >
              <span className={styles.choiceIcon} aria-hidden="true">
                <Eye size={20} />
              </span>
              <strong>Vào phòng</strong>
              <span>Nhập mã phòng để theo dõi video trực tiếp ở chế độ chỉ xem.</span>
            </button>
          </div>
        ) : (
          <form className={styles.joinForm} onSubmit={handleSubmit} noValidate>
            <label className={styles.fieldLabel} htmlFor="motion-room-id-input">
              Mã phòng
              <input
                id="motion-room-id-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className={styles.roomInput}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                maxLength={4}
                placeholder="Nhập mã 4 số (VD: 4829)"
                value={roomId}
                onChange={(event) => {
                  setRoomId(normalizeRoomId(event.target.value))
                  if (error) setError('')
                }}
              />
            </label>

            {error && (
              <p className={styles.formError} role="alert">
                {error}
              </p>
            )}

            <div className={styles.formActions}>
              <button type="submit" className={controls.primary}>
                Vào xem
              </button>
              <button
                type="button"
                className={controls.secondary}
                onClick={() => {
                  setJoining(false)
                  setError('')
                }}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Quay lại</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
