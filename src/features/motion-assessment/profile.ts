export { key, keys, profile, valid } from '../motion-core/profile'

export const names = {
  raise: 'Rút gối từng chân',
  run: 'Chạy rút gối',
  flick: 'Đá vẩy chân qua gối',
  swing: 'Hất chân cao',
}
export const views = { front: 'Chính diện', side: 'Ngang', mixed: 'Đổi góc' }
export const labels = {
  confidence: 'Độ rõ nét khớp tối thiểu',
  smoothing: 'Độ mượt chuyển động',
  start: 'Mức bắt đầu nâng chân',
  reset: 'Mức hạ chân về vị trí nghỉ',
  target: 'Độ cao mục tiêu để đạt',
  amplitude: 'Quãng nâng tối thiểu',
  minMs: 'Thời gian nhanh nhất một lượt (ms)',
  maxMs: 'Thời gian chậm nhất một lượt (ms)',
}
export const descriptions: Record<keyof typeof labels, string> = {
  confidence:
    'Mức nhìn rõ các khớp chính (vai, hông, gối, cổ chân) để bắt đầu chấm. Khung hình bị mờ hoặc che khuất dưới mức này sẽ bị bỏ qua.',
  smoothing:
    'Tùy chọn cũ, không còn ảnh hưởng tới cách chấm hiện tại.',
  start:
    'Độ cao để hệ thống bắt đầu tính một lượt nâng chân (tính theo tỉ lệ thân người; số âm là thấp hơn hông hoặc gối chân trụ).',
  reset:
    'Độ cao để xác nhận chân đã hạ về vị trí nghỉ, sẵn sàng đếm lượt tiếp theo. Luôn nhỏ hơn mức bắt đầu.',
  target:
    'Độ cao cần đạt ở đỉnh động tác để được tính là "Đạt" (ví dụ 0 = ngang hông; riêng bài đá vẩy là ngang gối chân trụ).',
  amplitude:
    'Quãng nâng tối thiểu từ vị trí thấp nhất đến đỉnh, giúp bỏ qua các cử động rung nhẹ hoặc nhấc chân quá thấp.',
  minMs:
    'Thời gian nhanh nhất của một lượt nâng–hạ hợp lệ. Lượt ngắn hơn mức này sẽ bị bỏ qua vì dễ do nhiễu.',
  maxMs:
    'Thời gian chậm nhất của một lượt nâng–hạ hợp lệ. Lượt kéo dài quá mức này sẽ không được tính là đạt.',
}
