import { useState } from 'react'
import { defaults, ranges } from './engine'
import type { Config } from './types'
import { valid, key, keys, labels, descriptions } from './profile'
export function Profiles({ config: c, set }: { config: Config; set: (c: Config) => void }) {
  const [message, note] = useState('')
  const d = defaults(c.exercise, c.view)
  const change = (v: Config) => {
    if (!valid(v, d)) return note('Kiểm tra giới hạn, trở về < bắt đầu < mục tiêu và thời gian tối đa.')
    set(v)
    note('')
  }
  return (
    <div className="ml-profile">
      <h3>Thông số thử nghiệm · v{c.version}</h3>
      <p>
        1 thân = khoảng vai đến hông. Mốc 0 tại {c.exercise === 'flick' ? 'gối chân trụ' : 'hông'}. Số
        dương hướng lên.
      </p>
      {c.exercise === 'swing' && (
        <div className="ml-row">
          {['Hông', 'Ngực', 'Vai', 'Đầu'].map((s, i) => (
            <button key={s} onClick={() => change({ ...c, target: [0, 0.65, 1, 1.35][i] })}>
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="ml-fields">
        {keys
          .filter((k) => k !== 'smoothing')
          .map((k) => (
          <label key={k} title={descriptions[k]} className="ml-field">
            <span className="ml-field-head">
              <span>
                {labels[k]}{' '}
                <span className="ml-info" tabIndex={0} aria-label={descriptions[k]}>
                  ?
                  <span className="ml-tooltip" role="tooltip">
                    {descriptions[k]}
                  </span>
                </span>
              </span>
              <b>{c[k]}</b>
            </span>
            <input
              type="range"
              min={ranges[k][0]}
              max={ranges[k][1]}
              step={ranges[k][2]}
              value={c[k]}
              onChange={(e) => change({ ...c, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <div className="ml-row">
        <button
          onClick={() => {
            localStorage.setItem(key(c), JSON.stringify(c))
            note('Đã lưu trên máy')
          }}
        >
          Lưu hồ sơ
        </button>
        <button
          onClick={() => {
            localStorage.removeItem(key(c))
            change(d)
          }}
        >
          Mặc định
        </button>
        <a
          download={key(c) + '.json'}
          href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(c, null, 2))}
        >
          Xuất JSON
        </a>
        <label>
          Nhập JSON cùng bài và góc
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file)
                try {
                  change(JSON.parse(await file.text()))
                } catch {
                  note('Tệp không hợp lệ')
                }
            }}
          />
        </label>
      </div>
      <p role="status">{message}</p>
    </div>
  )
}
