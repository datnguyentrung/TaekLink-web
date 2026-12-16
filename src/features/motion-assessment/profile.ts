export { key, keys, profile, valid } from '../motion-core/profile'

export const names = {
  raise: 'Rút gối từng chân',
  run: 'Chạy rút gối',
  flick: 'Đá vẩy chân qua gối',
  swing: 'Hất chân cao',
}
export const views = { front: 'Chính diện', side: 'Ngang', mixed: 'Đổi góc' }
export const labels = {
  confidence: 'Tin cậy tối thiểu (0–1)',
  smoothing: 'Trọng số khung cũ (EMA)',
  start: 'Bắt đầu (thân)',
  reset: 'Trở về (thân)',
  target: 'Mục tiêu (thân)',
  amplitude: 'Biên độ tối thiểu (thân)',
  minMs: 'Thời gian tối thiểu (ms)',
  maxMs: 'Thời gian tối đa (ms)',
}
