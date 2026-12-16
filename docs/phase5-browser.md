# Phase 5 · Independent browser verification

## Camera production build

**PASS** cho kiểm thử suy luận MediaPipe bằng luồng video tổng hợp. **PARTIAL** cho nghiệm thu vận động. Chạy Vite production tại localhost, Chrome headless trên Windows, Playwright 1 worker, mock HTTP V7 và camera đầu vào. Bài này không chứng minh tích hợp máy chủ hay độ chính xác động tác.

- Chạy `npx vite build --outDir test-results/i6-dist`, sau đó `npx playwright test -c tests/e2e/i6mobile.config.ts`. Xóa biến GAME_TEST_URL khỏi phiên shell để Playwright tự mở preview trên 127.0.0.1 cổng 4191.
- Build thử GameApp 873,73 kB, gzip 231,70 kB. Loader JavaScript, WebAssembly MIME application/wasm và pose.task tải từ /game/v7/motion/v1/ với no-cache. Preview không trả Content-Type cho pose.task. MediaPipe đọc được model. Không kiểm chứng CDN hoặc BASE_URL khác thư mục gốc.
- `test-results/cam7.log` ghi 7/7 PASS ở 320×500, 360×640, 375×812, 390×844, 430×800, 430×932, 1280×900. Dùng canvas.captureStream(8) kích thước 320×240, không có người. Kiểm tra bốn timestamp khác nhau với thời gian suy luận dương trên mỗi phiên. 28 mẫu dao động 14,4–185,8 ms, trung bình 31,15 ms. Từ click đến video phát mất 937–2231 ms, gồm cả thời gian polling. Không suy ra FPS điện thoại. Camera giả tích hợp của Chrome từng ngắt kết nối nên đã chuyển sang luồng canvas kiểm soát được.
- Không phát hiện scroll ngang trong danh sách, chi tiết nhiệm vụ, giới thiệu và chuẩn bị. Đã tăng cỡ chữ gốc từ 16 lên 20 px ở giới thiệu và giữ 20 px ở chuẩn bị. Lưu ảnh trong `test-results/i6-test` và `test-results/i6`. Ở 320×500, cuộn dọc để tới Quiz. Không phát hiện cơ thể nên màn hình vẫn yêu cầu căn chỉnh.
- **NOT TESTED** cho chuyển động người thật, overlay lệch trên thiết bị, âm thanh thực, trình duyệt có tai thỏ, FPS bền vững, tăng trưởng bộ nhớ WASM dài hạn và track sau hoàn thành một bài đủ rep. Chưa có bằng chứng đầy đủ cho HUD và kết quả ở mọi viewport.

## Gameplay

Trace cũ tại `test-results/game-v7-i6` ghi lỗi kết nối và URL lặp /api/v1 khi chạy không có máy chủ. Test seed cũ dùng khóa tiến trình v1 trong khi mã đang đọc cache v2. Cập nhật fixture theo danh tính đăng nhập, điều hướng Quiz và response tutorial hiện tại. Bài regression có mô phỏng HTTP. Không dùng bài này làm bằng chứng cấp thưởng thực tế.

Đã sửa đòn vùng làm HP về 0 nhưng không gửi kết quả thua cho đấu trường. Đã thêm test sự kiện thất bại chỉ phát một lần. `test-results/unitboss.log` ghi 13/13 PASS. Bài di chuyển dùng thời gian mô phỏng thay cho thời gian máy chủ để tránh phụ thuộc tốc độ render.

## Checklist điện thoại cho Product Owner

1. Dùng tài khoản test do quản trị cấp riêng và môi trường HTTPS thử nghiệm có chứng chỉ tin cậy. Chưa mở dịch vụ ra mạng. Android có thể dùng Chrome DevTools thiết bị USB và Port forwarding từ localhost điện thoại đến máy thử. Trỏ frontend và backend đến đúng môi trường thử, tuyệt đối không dùng dữ liệu thật.
2. Trên Safari iPhone và Chrome Android, ghi phiên bản trình duyệt, kích thước màn hình, ngày giờ. Mở /game, chọn nhiệm vụ, từ chối quyền camera rồi thử lại và cấp quyền. Kiểm tra nút Hủy và Quiz ở cả cỡ chữ lớn.
3. Thử lần lượt chạy rút gối, rút gối cao, hất chân cao, đá vẩy chân qua gối ở nơi đủ sáng và đủ khoảng trống. Kiểm tra căn chỉnh toàn thân chính diện, đếm ngược, đúng bên trái/phải, giữ đỉnh chỉ tính một lần, khuất người không tính nhầm, âm thanh và hiệu ứng +1, Combo, Miss.
4. Hủy, quay lại, chuyển tab, thử lại và hoàn thành. Kiểm tra đèn camera tắt khi thoát. Kiểm tra không tràn ngang ở HUD, kết quả, Quiz, quota và hồ sơ. Thử ngắt mạng khi gửi kết quả, khôi phục rồi xác minh máy chủ chỉ ghi một lần.
5. Lưu ảnh màn hình kết quả, quota trước/sau và lỗi nếu có. Che định danh và hình người, không gửi video camera cá nhân khi chưa được đồng ý. Ghi rõ bài, thiết bị và bước tái hiện.
