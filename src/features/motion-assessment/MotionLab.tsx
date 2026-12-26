import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import * as Dialog from '@radix-ui/react-dialog'
import { GraduationCap, SlidersHorizontal, X } from 'lucide-react'
import { GpuSwitch } from '../support/workbench/GpuSwitch'
import { Workspace } from '../support/workbench/Workspace'
import controls from '../support/workbench/styles/controls.module.scss'
import bench from '../support/workbench/styles/workbench.module.scss'
import { Profiles } from './Profiles'
import { Annotations, Benchmark } from './Review'
import { HostRoomPill } from './room/HostRoomPill'
import { MotionRoomViewer } from './room/MotionRoomViewer'
import { RoomEntryModal } from './room/RoomEntryModal'
import { normalizeRoomId } from './room/roomTypes'
import { useMotionRoomHost } from './room/useMotionRoomHost'
import { localClips, useMotionLab } from './useMotionLab'
import { Results } from './ui/Results'
import { Settings } from './ui/Settings'
import { Stage } from './ui/Stage'
import styles from './ui/lab.module.scss'

/** Tab numbers are what useMotionLab knows: 0 results, 3 benchmark. */
const tabs = [
  { id: 0, name: 'Kết quả' },
  { id: 4, name: 'Cài đặt', wide: true },
  { id: 1, name: 'Thông số' },
  { id: 2, name: 'Gán nhãn', video: true },
  { id: 3, name: 'Benchmark', video: true },
]

const showResults = () => document.getElementById('lab-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

type RoomMode = 'lobby' | 'host' | 'viewer'

function MotionLabHost() {
  const lab = useMotionLab()
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const room = useMotionRoomHost(lab, overlayCanvasRef, true)
  const { cam, student, tab, show, locked } = lab
  const [sheet, setSheet] = useState(false)

  const panel = (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Bảng phân tích" id="lab-panel">
        {tabs
          .filter((t) => !(cam && t.video))
          .map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-wide={t.wide || undefined} onClick={() => show(t.id)}>
              {t.name}
            </button>
          ))}
      </div>
      <div className={styles.body} role="tabpanel">
        {tab === 0 && <Results lab={lab} />}
        {tab === 4 && <Settings lab={lab} />}
        {tab === 1 && (
          <fieldset className={styles.form} disabled={lab.busy}>
            {lab.active && <p className={styles.note}>Thông số mới áp dụng từ lần mở camera sau.</p>}
            <Profiles
              config={lab.config}
              set={(c) => {
                lab.set(c)
                if (!lab.active) lab.stream(undefined)
              }}
            />
          </fieldset>
        )}
        {(tab === 2 || tab === 3) && (
          <div className={styles.form}>
            {tab === 2 && lab.clip.name && <Annotations clip={lab.clip} time={lab.time} reps={lab.all} seek={lab.seek} />}
            {tab === 3 && <Benchmark clips={lab.clips} results={lab.results} run={lab.run} busy={lab.busy} select={lab.select} />}
          </div>
        )}
      </div>
    </>
  )

  return (
    <div className={clsx(bench.page, styles.lab)}>
      <div className={bench.bar}>
        <h1>Motion Lab</h1>
        {localClips && !student && (
          <div className={controls.segmented} role="group" aria-label="Nguồn hình">
            {['Video', 'Camera'].map((name, i) => (
              <button key={name} type="button" disabled={locked} aria-pressed={cam === !!i} onClick={() => lab.changeSource(!!i)}>
                {name}
              </button>
            ))}
          </div>
        )}
        <div className={bench.barActions}>
          <HostRoomPill room={room} />
          <button
            type="button"
            className={controls.barButton}
            aria-label={student ? 'Về phòng lab' : 'Học viên'}
            onClick={() => {
              lab.preview(!student)
              show(0)
            }}
          >
            <GraduationCap size={16} aria-hidden="true" />
            <span>{student ? 'Về phòng lab' : 'Học viên'}</span>
          </button>
          <button type="button" className={clsx(controls.barButton, !student && styles.narrowOnly)} aria-label="Cài đặt" onClick={() => setSheet(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Cài đặt</span>
          </button>
          {!student && (
            <GpuSwitch
              checked={lab.delegate === 'GPU'}
              missing={lab.delegate === 'GPU' && lab.actualDelegate?.fallback ? 'Máy này không dùng được GPU.' : null}
              disabled={locked}
              onChange={(next) => {
                lab.setDelegate(next ? 'GPU' : 'CPU')
                lab.setActualDelegate(null)
              }}
            />
          )}
        </div>
      </div>
      <Workspace solo={student} arena={<Stage lab={lab} settingsOpen={sheet} onSettings={() => setSheet(true)} onResults={showResults} overlayCanvasRef={overlayCanvasRef} />} panel={student ? null : panel} />
      <Dialog.Root open={sheet} onOpenChange={setSheet}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.backdrop} />
          <Dialog.Content className={styles.sheet} aria-describedby={undefined}>
            <header>
              <Dialog.Title>Cài đặt</Dialog.Title>
              <Dialog.Close className={controls.barButton} aria-label="Đóng">
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
            </header>
            <Settings lab={lab} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}

export default function MotionLab() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialRoomParam = normalizeRoomId(searchParams.get('room') ?? '')
  const [mode, setMode] = useState<RoomMode>(() => (initialRoomParam.length === 4 ? 'viewer' : 'lobby'))
  const [joinedRoomId, setJoinedRoomId] = useState(initialRoomParam)

  if (mode === 'lobby') {
    return (
      <RoomEntryModal
        onCreateRoom={() => setMode('host')}
        onJoinRoom={(id) => {
          setJoinedRoomId(id)
          setSearchParams({ room: id }, { replace: true })
          setMode('viewer')
        }}
      />
    )
  }

  if (mode === 'viewer') {
    return (
      <MotionRoomViewer
        roomId={joinedRoomId}
        onLeave={() => {
          const next = new URLSearchParams(searchParams)
          next.delete('room')
          setSearchParams(next, { replace: true })
          setJoinedRoomId('')
          setMode('lobby')
        }}
      />
    )
  }

  return <MotionLabHost />
}
