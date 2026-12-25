import clsx from 'clsx'
import { RotateCw } from 'lucide-react'
import controls from '../../support/workbench/styles/controls.module.scss'
import type { Options } from '../Visual'
import { formats, initial, localClips, startModeLabels, type Format, type MotionLabState, type StartMode } from '../useMotionLab'
import { Goals } from './Fields'
import styles from './lab.module.scss'

const optionsText = { skeleton: 'Khung xương', target: 'Mốc', labels: 'Tên khớp', angle: 'Góc gối', raw: 'Điểm thô' }

function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className={styles.check}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  )
}

/** Picture and processing settings: the desktop tab and the phone sheet. */
export function Settings({ lab }: { lab: MotionLabState }) {
  const { cam, student, locked, front, face, simVideo, setSimVideo, flip, stream } = lab
  const source = simVideo ? 'video' : front ? 'front' : 'rear'
  const sources = [
    ['front', 'Trước'],
    ['rear', 'Sau'],
    ...(localClips ? [['video', 'Video giả lập']] : []),
  ]
  return (
    <div className={styles.settings}>
      {cam && (
        <>
          <Goals lab={lab} />
          <label className={styles.row}>
            <span>Chế độ bắt đầu</span>
            <select disabled={locked} value={lab.startMode} onChange={(e) => lab.changeStartMode(e.target.value as StartMode)}>
              {(Object.keys(startModeLabels) as StartMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {startModeLabels[mode]}
                </option>
              ))}
            </select>
          </label>
          {!student && (
            <div className={styles.row}>
              <span id="lab-source">Camera</span>
              <div className={controls.segmented} role="group" aria-labelledby="lab-source">
                {sources.map(([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={locked}
                    aria-pressed={source === value}
                    onClick={() => {
                      setSimVideo(value === 'video')
                      if (value !== 'video') face(value === 'front')
                      flip(value === 'front')
                      stream(undefined)
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className={styles.row}>
            <span>Khung hình</span>
            <select value={lab.format} onChange={(e) => lab.changeFormat(e.target.value as Format)}>
              {Object.keys(formats).map((f) => (
                <option key={f} value={f}>
                  {f === 'Gốc' ? 'Gốc · tự động' : f}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.row}>
            <span>Xoay hình</span>
            <button type="button" aria-label="Xoay camera" className={clsx(controls.secondary, styles.small)} onClick={lab.rotate}>
              <RotateCw size={16} aria-hidden="true" /> {lab.angle}°
            </button>
          </div>
          {lab.active && lab.size.width > 0 && (
            <p className={styles.note}>
              Camera {lab.size.width} × {lab.size.height}
              {Math.abs(lab.display - lab.aspect) > 0.001 ? (lab.display < lab.aspect ? ' · Cắt hai bên' : ' · Cắt trên dưới') : ''}
            </p>
          )}
        </>
      )}
      {!student && (
        <>
          <Check label="Gương" checked={lab.mirror} onChange={() => flip(!lab.mirror)} />
          {(Object.keys(initial) as (keyof Options)[]).map((k) => (
            <Check key={k} label={optionsText[k]} checked={lab.options[k]} onChange={() => lab.toggle({ ...lab.options, [k]: !lab.options[k] })} />
          ))}
          <details className={styles.fold}>
            <summary>Nâng cao</summary>
            {cam ? (
              <>
                <Check label="Chỉ 1 người (nhanh hơn)" disabled={locked} checked={lab.singlePerson} onChange={() => lab.setSinglePerson(!lab.singlePerson)} />
                <Check label="Ưu tiên 60fps / màn trập nhanh" disabled={locked} checked={lab.fastShutter} onChange={() => lab.setFastShutter(!lab.fastShutter)} />
              </>
            ) : (
              <>
                <label className={styles.row}>
                  <span>Chế độ quét</span>
                  <select disabled={locked} value={lab.scanMode} onChange={(e) => lab.setScanMode(e.target.value as 'sequential' | 'seek')}>
                    <option value="sequential">Tuần tự (không seek)</option>
                    <option value="seek">Seek từng PTS</option>
                  </select>
                </label>
                <label className={styles.row}>
                  <span>Độ phân giải AI</span>
                  <select disabled={locked} value={lab.scanMaxEdge} onChange={(e) => lab.setScanMaxEdge(Number(e.target.value))}>
                    <option value={640}>640px (nhanh)</option>
                    <option value={480}>480px (rất nhanh)</option>
                    <option value={0}>Gốc</option>
                  </select>
                </label>
                <label className={styles.row}>
                  <span>Số người</span>
                  <select disabled={locked} value={lab.scanNumPoses} onChange={(e) => lab.setScanNumPoses(Number(e.target.value) as 1 | 2)}>
                    <option value={1}>1 người (nhanh)</option>
                    <option value={2}>2 người (kiểm tra trùng)</option>
                  </select>
                </label>
              </>
            )}
          </details>
        </>
      )}
    </div>
  )
}
