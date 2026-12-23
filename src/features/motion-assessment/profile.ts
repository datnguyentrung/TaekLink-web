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
export const descriptions: Record<keyof typeof labels, string> = {
  confidence:
    'Ngưỡng độ tin cậy tối thiểu của các khớp chính (vai, hông, gối, cổ chân). Khung có độ tin cậy thấp hơn sẽ bị coi là thiếu dữ liệu (unscorable).',
  smoothing:
    'Tỉ lệ pha trộn giá trị khung cũ khi làm mượt độ cao/góc (EMA). Số càng cao càng mượt nhưng phản ứng càng chậm (trễ hơn) với động tác nhanh.',
  start:
    'Ngưỡng độ cao để bắt đầu tính một lượt nâng chân (đơn vị: thân người; số âm là thấp hơn mốc 0 tại hông hoặc gối chân trụ).',
  reset:
    'Ngưỡng độ cao để xác nhận chân đã hạ về tư thế nghỉ, sẵn sàng cho lượt tiếp theo. Luôn phải nhỏ hơn ngưỡng "Bắt đầu".',
  target:
    'Ngưỡng độ cao mục tiêu phải đạt ở đỉnh động tác để được tính là "Đạt" (valid). Ví dụ 0 = ngang hông (hoặc ngang gối với bài đá vẩy).',
  amplitude:
    'Quãng đường nâng tối thiểu từ vị trí thấp nhất đến đỉnh (đơn vị: thân người). Giúp lọc bỏ các cử động rung nhẹ hoặc nhấc chân quá thấp.',
  minMs:
    'Thời lượng tối thiểu (mili-giây) của một lượt nâng–hạ hợp lệ. Lượt ngắn hơn mức này sẽ bị loại vì quá nhanh (dễ là nhiễu).',
  maxMs:
    'Thời lượng tối đa (mili-giây) của một lượt nâng–hạ hợp lệ. Lượt kéo dài quá mức này sẽ bị hủy hoặc tính chưa đạt.',
}
