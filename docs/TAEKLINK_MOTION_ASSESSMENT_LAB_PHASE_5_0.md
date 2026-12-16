# TaekLink · Motion Assessment Lab 5.0

Phòng thử nghiệm độc lập tại `/support/motion-lab`. CodeGraph và bảng publicRoutes cho thấy `/support` đã dành cho Support Hub, có Sprite Sheet Studio. Giữ nguyên cả hai. Lab không đọc game store, không gọi backend chấm điểm, không thay đổi tài khoản, ví hoặc phần thưởng.

## Chạy cục bộ

Từ thư mục TaekLink-web, dùng Node 24, npm, Chrome và ffprobe trong PATH. Máy hiện tại có sẵn mô hình. Trên máy mới, đặt các MP4 được phép sử dụng vào `public/video_test_task`, cài dependency bằng `npm ci` rồi chạy PowerShell sau.

```powershell
New-Item -ItemType Directory -Force .motion-local
curl.exe -fL https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task -o .motion-local/pose.task
Get-FileHash .motion-local/pose.task
npm run dev -- --host 127.0.0.1
```

SHA-256 của mô hình đã đo là `59929E1D1EE95287735DDD833B19CF4AC46D29BC7AFDDBBF6753C459690D574A`. Mở đường dẫn trên cổng Vite in ra, thường là [Motion Lab](http://127.0.0.1:5173/support/motion-lab). Khởi động lại dev server khi đổi dataset. Khi thiếu ffprobe, UI dùng 30 fps danh nghĩa. Không dùng chế độ dự phòng để công bố benchmark.

1. Chọn video, kiểm tra bài và góc mà tên tệp gợi ý. Bấm **Phân tích video**, đợi quét xong rồi phát. Quét đủ hình chậm hơn thời lượng video. Chọn đỉnh trên đồ thị hoặc mở một lần để tua tới đầu, đỉnh và cuối. Bộ đếm theo vị trí phát, danh sách là kết quả toàn clip. Khung đang dừng là ảnh đối chiếu, không ghi ảnh ra đĩa.
2. **Thông số** chạy lại thuật toán trên landmark giữ trong RAM. Lưu theo bài, góc và phiên bản trên máy hoặc nhập/xuất JSON. Kết quả Benchmark giữ cấu hình lúc chạy. Chạy lại để đo với thông số mới. Chạy tất cả dùng bài và góc của từng clip, áp dụng hồ sơ đã lưu và ưu tiên cấu hình hiện tại nếu trùng clip, bài và góc.
3. **Gán nhãn** cho phép thêm tại khung hiện tại hoặc nhập gợi ý AI. Đặt ba mốc tăng dần, chân theo giải phẫu, kết quả, lý do, ghi chú. Rà cả khoảng AI không đánh dấu. Sửa nhãn sẽ xóa xác nhận tương ứng. Chỉ xác nhận toàn video khi đã soát cả lần dư và thiếu. Dữ liệu lưu theo tên video trong localStorage của trình duyệt và cổng hiện tại. Nếu thay nội dung cùng tên phải rà lại nhãn cũ. Nên có hai người đánh dấu độc lập trước khi tham khảo AI.
4. **Benchmark** chạy một hoặc tất cả, xem theo góc và xuất JSON. Chỉ so với dữ liệu người duyệt đã xác nhận đầy đủ. Chế độ **Học viên** dùng cùng tín hiệu, ẩn số đo, mục tiêu minh họa 10 lần. Âm thanh mặc định tắt. Chỉ cộng khi hạ chân xong. Dùng chế độ giảm chuyển động của hệ điều hành nếu cần.
5. **Camera** cần quyền video, localhost hoặc HTTPS và máy chủ cục bộ. Chọn camera trước/sau, góc và bài. Để lộ cả hai cổ chân, giữ tư thế chuẩn bị liên tục 3 giây. Gương chỉ đổi hình xem. Dừng để xem tổng kết. Không có nhận dạng danh tính, lưu video hay tải khung hình ra ngoài.

## Kiến trúc và quyết định

```mermaid
flowchart LR
  V[MP4 và PTS] --> P[MediaPipe VIDEO]
  C[Camera và mediaTime] --> P
  P --> F[Frame]
  F --> E[createEngine]
  E --> S[Sample và Rep]
  S --> U[Overlay và phản hồi]
  S --> R[Đối chiếu từng chân]
  H[Nhãn đã duyệt] --> R
```

- Module `pose.ts` cô lập graph, scheduler giải mã và tài nguyên WASM. Interface `Frame` là seam giữa adapter MediaPipe và dữ liệu ghi lại hoặc fixture tổng hợp. Pose trong hệ tọa độ ảnh là đầu vào chính. Dữ liệu world được trả về để nghiên cứu, không dùng làm chuẩn 3D.
- Module `engine.ts` sở hữu kiểm tra chất lượng, chuẩn hóa, EMA theo thời gian, phân pha và đánh giá. Interface `push(frame)` trả trạng thái và sự kiện mới. `finish()` chốt lần dang dở. Không phụ thuộc React. Xem [đặc tả và thông số](TAEKLINK_MOTION_ALGORITHM_SPECIFICATIONS.md).
- `session.ts` dùng chung engine, phân biệt camera trực tiếp và video có thể tua. Video quét một lần rồi tra theo PTS, tua lùi không nối vào trạng thái cũ. Camera từ chối timestamp trùng, có đếm khung bỏ qua theo trình duyệt. `Visual.tsx` đặt SVG và video trong cùng hộp đúng tỷ lệ nguồn, lật tọa độ x ở lớp hiển thị. `Review.tsx` và `metrics.ts` tách chỉnh nhãn khỏi tính điểm.
- Đã có dependency Tasks Vision 1.4.0 nhưng không tìm thấy module PoseLandmarker để tái sử dụng trong src. [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web) cung cấp 33 điểm, gồm cả gót và mũi bàn chân, tọa độ ảnh và world. Chọn bản Lite để thử CPU/WASM trước, hai pose để phát hiện thêm người. [MoveNet](https://www.tensorflow.org/hub/tutorials/movenet) có 17 điểm, Lightning thiên về độ trễ và Thunder thiên về độ chính xác. Nếu thử, cần ánh xạ khớp và hiệu chỉnh confidence riêng. Chưa cài hoặc đo MoveNet, chưa có căn cứ xếp hạng model.
- [Yêu cầu MediaPipe Web](https://developers.google.com/edge/mediapipe/solutions/setup_web) có liệt kê Safari hỗ trợ WebAssembly. Chưa xác minh iOS Safari, quyền camera phần cứng, nhiệt độ khi chạy lâu, GPU hay chi phí chuyển khung vào worker. CPU hiện chưa theo kịp 30 fps. Nên ưu tiên đo worker với hàng đợi chỉ giữ khung mới nhất, GPU và thử model khác trên cùng tập kiểm định, báo riêng độ trễ từ hình đến phản hồi.

## Cách ly và quyền riêng tư

Route lazy chỉ đăng ký trong DEV. Middleware Vite giới hạn video và endpoint mô hình ở loopback, chặn truy cập trực tiếp thư mục làm việc. Git bỏ qua video gốc và `.motion-local`. Build Vite tắt sao chép public mặc định và chỉ sao chép các mục khác. Đã kiểm tra dist không có video_test_task, chuỗi route hay endpoint của lab. Không triển khai bằng cách sao chép trực tiếp thư mục public, không mở tunnel tới dev server. Không đưa video, landmark thô hoặc ảnh chụp có người vào Git. Báo cáo JSON chỉ lưu thông số, thời gian và kết quả chuyển động.

## Kiểm thử và tái lập

```powershell
npm run test:unit -- --maxWorkers=3 --testTimeout=30000
npm run build
node scripts/motion-offline.mjs
node scripts/motion-realtime.mjs
node scripts/motion-report.mjs
node scripts/motion-ui.mjs
```

Chạy từ gốc repo. Hai script inference dùng Chrome headless và Vite loopback. Landmark kiểm thử chỉ ghi cục bộ trong thư mục đã bỏ qua. Script báo cáo đọc lại hai lượt cùng dataset, tạo [kết quả](motion-pilot.json) và [nhãn nháp](motion-annotations.json). Script UI chạy bằng Playwright của dự án với camera giả, ảnh riêng tư trong `.motion-local/developer.png`, `benchmark.png`, `student320.png`, `student375.png`, `student430.png`. Không sử dụng camera thật trong kiểm thử tự động.

Xem [kiểm kê, kết quả và các đoạn cần rà](TAEKLINK_MOTION_BENCHMARK_REPORT.md). Build hoàn tất với cảnh báo kích thước chunk và thời gian sao chép tài nguyên. Lần chạy đồng thời đầu tiên có một timeout 5 s ở mô phỏng V6.2. Bài này đạt khi chạy riêng, toàn bộ 224 kiểm thử đạt với 3 worker và giới hạn 30 s.

## Điều kiện chuyển sang Phase 5

- HLV duyệt cách tính từng chân, mốc gối/hông, cổ chân hay mũi chân, ngưỡng duỗi, độ nghiêng, điểm kết thúc, trường hợp giữ hoặc thiếu khung. Quy định trước khi nào được từ chối chấm và cách học viên thử lại. Không suy luận về sức khỏe từ hình ảnh.
- Bổ sung người tập có vóc dáng, trang phục và độ tuổi khác nhau theo quy trình đồng ý phù hợp. Quay cùng động tác từ chính diện, ngang hai phía và 45°, ánh sáng yếu và ngược sáng. Thêm cảnh đi bộ, chỉ nhấc gót, giữ lâu, dừng nửa chừng, đổi hướng, bị che và người thứ hai. Quay cả thiết bị yếu và 60 fps để đối chiếu đỉnh nhanh.
- Tách người và buổi tập giữa hiệu chỉnh và kiểm định. Chốt phiên bản model, cấu hình, dung sai và tiêu chí chấp nhận trước khi đo. Báo theo từng bài, góc, thiết bị và tỷ lệ từ chối chấm. Không dùng lại bảy clip này làm kiểm định độc lập.
- Khi được duyệt, tích hợp qua interface Frame → Sample/Rep, tách chính sách nhiệm vụ khỏi thuật toán và đặt sau cờ tính năng có thể tắt. Chỉ chuyển kết quả tổng hợp được phép lưu sau khi có chính sách dữ liệu, kiểm tra phiên và cơ chế chống cộng trùng. Chưa kết nối Daily Mission, Java, DB hay phần thưởng.
