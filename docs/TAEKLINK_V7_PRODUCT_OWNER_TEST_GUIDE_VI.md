# Hướng Dẫn Kiểm Thử Chấp Nhận Dành Cho Product Owner (TaekLink V7 — Phase 5)

**Ngày cập nhật:** 2026-12-16  
**Phạm vi:** Kiểm thử nghiệm thu thủ công trên thiết bị thật (**iPhone Safari** & **Android Chrome**) cho `/game` (TaekLink V7 + Motion Camera + Võ Đạo Tháp) kết nối với Backend Spring Boot + PostgreSQL local.

> [!IMPORTANT]
> **Bảo mật thông tin đăng nhập:** Tài liệu này **không** lưu mật khẩu hay JWT. Toàn bộ tài khoản test (học viên, huấn luyện viên) và token cục bộ được sinh tự động khi khởi động môi trường và lưu tại file JSON cục bộ của Backend:
> `..\ai-receptionist-web-be-java\target\phase5-local.json`

---

## 1. Khởi động & Dừng môi trường kiểm thử PO

Chạy các lệnh PowerShell tại thư mục gốc Frontend (`d:\TKD_Van_Quan\TaekLink-web`).

### 1.1. Khởi động môi trường (kèm HTTPS LAN cho camera điện thoại)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-po-test-env.ps1 -Https
```

Tùy chọn bổ sung:
- `-Rebuild`: ép build lại `dist/` (với `VITE_JAVA_API_URL=/api/v1`).
- `-CheckOnly -Https`: kiểm tra điều kiện tiên quyết, cổng và trạng thái dịch vụ mà không khởi động mới.

Lệnh này sẽ tự động:
1. Kiểm tra / khởi động PostgreSQL 17.12 (`127.0.0.1:55436`, DB `taeklink_v7_test_phase5`).
2. Kiểm tra / khởi động Backend Spring Boot chuẩn (`phase5-local.ps1 -Standard`, `127.0.0.1:18085`, sinh `PHASE5_JWT` 64-byte base64 tạm thời trong bộ nhớ nếu chưa đặt, ghi log tại `test-results/po-env/backend.log`).
3. Build bản production Frontend (`dist/` với `VITE_JAVA_API_URL=/api/v1`) nếu chưa có hoặc khi truyền `-Rebuild`.
4. Mở Frontend Preview (`http://0.0.0.0:4180`) và tạo chứng chỉ tự ký cục bộ (`test-results/po-env/cert/po-lan.pfx` với passphrase tạm thời trong bộ nhớ) + Node HTTPS Proxy (`https://<LAN-IP>:4443/game` → `http://127.0.0.1:4180`) để iPhone Safari / Android Chrome có thể cấp quyền camera qua mạng LAN.
5. Chạy kiểm tra sức khỏe tự động: PostgreSQL (`pg_isready`), Backend (`/api/v1/auth/login` + `/api/v1/game/v7/catalog`), asset MediaPipe (`/game/v7/motion/v1/pose.task`), proxy `/api` và trang `/game`.

### 1.2. Xem tài khoản test (Học viên & Huấn luyện viên)

Mở file `..\ai-receptionist-web-be-java\target\phase5-local.json` để lấy:
- **Tài khoản Học viên (`student`):** email/username và mật khẩu test.
- **Tài khoản Huấn luyện viên (`coach`):** email/username và mật khẩu test.

### 1.3. Mở trên điện thoại (iPhone Safari & Android Chrome)

1. Kết nối điện thoại vào **cùng mạng Wi-Fi / LAN** với máy tính chạy server.
2. Mở trình duyệt trên điện thoại theo URL HTTPS được in ra ở cuối lệnh khởi động, dạng:
   `https://<LAN-IP>:4443/game`
3. **Chấp nhận chứng chỉ tự ký (Self-Signed Certificate) lần đầu:**
   - **iPhone Safari:** Khi thấy cảnh báo *"Kết nối này không riêng tư"* → bấm **Hiển thị chi tiết (Show Details)** → **Truy cập trang web này (visit this website)** → xác nhận.
   - **Android Chrome:** Khi thấy cảnh báo *"Kết nối của bạn không phải là kết nối riêng tư"* → bấm **Nâng cao (Advanced)** → **Tiếp tục truy cập `<LAN-IP>` (không an toàn)**.

### 1.4. Dừng môi trường sau khi kiểm thử xong

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\stop-po-test-env.ps1
```

*(Thêm `-IncludePostgres` nếu muốn dừng luôn PostgreSQL local `127.0.0.1:55436`; script sẽ dọn sạch các tiến trình theo PID trong `test-results/po-env/`: `https-proxy.pid`, `frontend.pid`, `backend.pid`.)*

### 1.5. Thu thập log khi có lỗi

Nếu gặp lỗi trong quá trình kiểm thử, hãy gửi kèm:
- **Log Backend & Proxy/Frontend:** nằm trong thư mục `test-results/po-env/` (đặc biệt là `test-results/po-env/backend.log` và các file log của preview/HTTPS proxy).
- **Ảnh chụp màn hình / quay màn hình** trên điện thoại và ghi chú thiết bị (ví dụ: *iPhone 14 — iOS 17 Safari* hoặc *Samsung S23 — Android 14 Chrome*).

---

## 2. Checklist Nghiệm Thu Dành Cho Product Owner (iPhone Safari & Android Chrome)

Thực hiện lần lượt trên **cả iPhone Safari và Android Chrome**. Đánh dấu `[x]` nếu đạt, ghi chú lỗi nếu không đạt.

### A. Giao diện & Quyền Camera
- [ ] **Không cuộn ngang (`/game`):** Kiểm tra toàn bộ các màn hình (`Sảnh / Lobby`, `Nhiệm vụ`, `Quiz`, `Hồ sơ`, `Đấu trường Võ Đạo Tháp`, `Popup nâng cấp / chi tiết thẻ`). Không có thanh cuộn ngang, không bị tràn chữ hay mất nút ở cạnh phải.
- [ ] **Cấp quyền Camera:** Khi bắt đầu một nhiệm vụ vận động, trình duyệt hỏi quyền camera đúng cách; sau khi cho phép, hình ảnh camera hiển thị mượt, không bị lật ngược gây khó nhìn hoặc đứng hình.

### B. 4 Động Tác Vận Động & Phản Hồi Trong Trận
Kiểm tra lần lượt 4 động tác đã phát hành:
1. [ ] **`HIGH_KNEE_RUN` (Chạy rút gối):** Nhận diện đúng chuyển động chạy nâng gối luân phiên, đếm nhịp ổn định.
2. [ ] **`HIGH_KNEE_RAISE` (Rút gối cao từng chân):** Nhận diện đúng nâng gối cao từng bên theo ngưỡng cơ thể.
3. [ ] **`HIGH_LEG_SWING` (Hất chân cao):** Nhận diện đúng quỹ đạo hất chân cao.
4. [ ] **`LEG_FLICK` (Đá vẩy qua gối):** Nhận diện đúng động tác đá vẩy chân qua gối.

Trong quá trình tập, kiểm tra các phản hồi sau:
- [ ] **Phản hồi `+1` / `Combo` / `Miss`:** Khi thực hiện đúng, bộ đếm tăng `+1` và cộng dồn `Combo`; khi sai nhịp/hụt hoặc hết cửa sổ thời gian, hiển thị `Miss` rõ ràng.
- [ ] **Vùng mục tiêu (Target Zone):** Khung hướng dẫn / vùng mục tiêu hiển thị rõ, dễ căn chỉnh tư thế trước camera.
- [ ] **Thử lại (Retry) & Mất tracking:** Khi che camera hoặc bước ra khỏi khung hình, game tạm dừng/báo mất tracking an toàn; khi bấm **Thử lại (Retry)**, phiên tập khởi động lại sạch sẽ.
- [ ] **Dọn dẹp Camera (Camera Cleanup):** Khi bấm **Thoát/Hủy** giữa chừng hoặc khi **Hoàn thành** bài tập, luồng camera dừng hẳn (**đèn báo camera trên iPhone/Android tắt ngay**, không chạy ngầm).

### C. Phần Thưởng, Quy Tắc 3+2 Quiz & Nhiệm Vụ Nâng Cao (`ADV_1` / `ADV_2`)
- [ ] **Phần thưởng sau bài tập:** Hoàn thành nhiệm vụ nhận đúng **Xu (Coins)**, **EXP**, cập nhật **6 chỉ số nhân vật** và **1 thanh Phong độ (Form)**; tải lại trang vẫn giữ nguyên dữ liệu từ server.
- [ ] **Quy tắc 3+2 mở khóa qua Quiz:**
  - Hoàn thành **3 lượt miễn phí (FREE)** trong ngày.
  - Lượt thứ 4 bị khóa bởi Quiz → trả lời đúng **3/3 câu hỏi Quiz** → mở khóa thành công lượt 4.
  - Hoàn thành lượt 4 → trả lời đúng **3/3 câu hỏi Quiz** → mở khóa thành công lượt 5.
- [ ] **2 Nhiệm vụ nâng cao (`ADV_1` / `ADV_2`) & Xác nhận HLV:**
  - Đăng nhập tài khoản **Huấn luyện viên (`coach`)** → xác nhận chuyên cần buổi tập cho học viên.
  - Quay lại tài khoản **Học viên (`student`)** → kiểm tra `ADV_1` / `ADV_2` mở khóa/hoàn thành hợp lệ (và tài khoản học viên không thể tự gọi xác nhận chuyên cần).

### D. Chiến Đấu Võ Đạo Tháp
- [ ] **Vào tháp & Chiến đấu:** Bắt đầu một lượt leo **Võ Đạo Tháp**, chơi mượt trên màn hình dọc điện thoại, không cuộn ngang, hiệu ứng đánh/kỹ năng/thắng/thua hoạt động bình thường.
- [ ] **Snapshot chỉ số:** Chỉ số trong lượt đang chạy giữ nguyên bất biến; sau khi kết thúc lượt và nhận thêm chỉ số từ nhiệm vụ mới, bắt đầu **lượt tháp mới** thấy cập nhật snapshot chỉ số mới.

---

## 3. Ghi Nhận Kết Quả Ký Duyệt Của Product Owner

| Hạng mục | Thiết bị kiểm thử | Kết quả (Đạt / Không đạt) | Ghi chú |
|---|---|---|---|
| Giao diện `/game` & không cuộn ngang | iPhone Safari / Android Chrome | | |
| 4 động tác & phản hồi `+1`/`Combo`/`Miss`/Target Zone | iPhone Safari / Android Chrome | | |
| Dọn dẹp camera (tắt đèn sau thoát/xong) | iPhone Safari / Android Chrome | | |
| Phần thưởng, 3+2 Quiz (`3/3`), `ADV_1`/`ADV_2` | iPhone Safari / Android Chrome | | |
| Võ Đạo Tháp & snapshot lượt mới | iPhone Safari / Android Chrome | | |
| **Phê duyệt nội dung trước Pilot** (6 câu mẫu, 312 câu V6, ngưỡng N/T/W/Z) | — | | |
