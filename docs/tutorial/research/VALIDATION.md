# Bằng chứng kiểm tra và giới hạn

> Bằng chứng của giai đoạn nghiên cứu/prototype. Nghiệm thu tutorial đã tích hợp nằm ở [báo cáo triển khai](../IMPLEMENTATION-STATUS.md).


Ngày kiểm tra: **15/12/2026, Asia/Saigon**. Không dùng profile Chrome hoặc tài khoản thật; dữ liệu audit được seed trong browser context riêng. Các kiểm tra production dùng code hiện tại chỉ để tái hiện lỗi, không sửa source.

## Môi trường và cách chạy lại

- Vite preview: `http://127.0.0.1:4181`; mockup: `/docs/tutorial/mockups/index.html`.
- Chrome headless, channel `chrome`; phiên bản được ghi trong [BROWSER-EVIDENCE.json](BROWSER-EVIDENCE.json). Viewport mô phỏng bằng Playwright, **không phải thiết bị Android/iOS thật**.
- Script: [capture-evidence.mjs](capture-evidence.mjs), [check-text-scale.mjs](check-text-scale.mjs). Chạy từ repository root sau khi mở Vite ở port 4181; đặt `TUTORIAL_BROWSER=chrome` cho script capture. Các context tạm không thay save trong trình duyệt người dùng.
- Mockup dùng asset thật từ `public/`; không gọi game store, API tài khoản hay reward ledger.

## Kết quả bản mẫu ở cỡ chữ mặc định

Bốn cảnh: quà khởi đầu đã mở, spotlight ô đội hình, kết thúc lượt sau gán C01 cho CH, thưởng sau S01.

| Viewport | Số cảnh | Hình học / ảnh / guard |
|---|---:|---|
| 320×568 | 4 | PASS |
| 360×640 | 4 | PASS |
| 360×800 | 4 | PASS |
| 375×667 | 4 | PASS |
| 390×844 | 4 | PASS |
| 412×915 | 4 | PASS |
| 430×932 | 4 | PASS |
| 320×500 | 4 | PASS |
| 375×812 | 4 | PASS |
| 430×800 | 4 | PASS |

Điều kiện PASS: không tràn ngang ở document **và mọi phần tử có box hiển thị**; không có ảnh tải xong nhưng naturalWidth=0; bubble không giao target; không có pageerror; click dock ngoài allowlist không đổi subphase. Script cũng thao tác thật qua chọn slot0 → H02 → slot1 → H01 → Lưu, và C01 → CH → Kết thúc lượt.

Đây là kiểm tra **prototype**, không phải chứng nhận tất cả màn game production. Không suy ra semantic đúng từ việc chỉ đo hình học. Các pha picker được click qua nhưng bộ 40 ảnh mặc định không chụp riêng mọi pha picker.

## Cỡ chữ lớn

[TEXT-SCALE-EVIDENCE.json](TEXT-SCALE-EVIDENCE.json) ghi 8 ca: bốn cảnh tại 320×500 với cỡ chữ nhân 150% và 200%. CSS thử nghiệm áp dụng cả bubble được tạo lại; không chỉ tăng font ở phần nền.

Kết quả cuối: không tràn ngang, không bubble đè target hoặc ra ngoài viewport, không ảnh hỏng. Kiểm tra ban đầu phát hiện bubble đội hình đè target; bản mẫu đã sửa bằng giới hạn chiều cao theo khoảng trống, cho cuộn dọc nội dung thoại và giữ controls thoát. Ảnh cỡ chữ lớn nằm trong `../mockups/screenshots/text-*`.

Phương pháp nhân computed font bằng CSS **không tương đương** Chrome native page zoom, Android system font scaling, pinch zoom hoặc bàn phím ảo. Các ca đó vẫn PENDING. Nội dung dài, zoom và biến thể thẻ trong game thật cần kiểm theo checklist trước khi release engine.

## Lỗi production đã tái hiện

| Ca | Bằng chứng quan sát |
|---|---|
| Click ngoài guide | Ở F62.03 vẫn chuyển được sang màn Chỉ huy; overlay biến mất, step lưu không đổi |
| Save bỏ qua đội mẫu | Chỉ có CH vẫn lưu thành công và nhảy F62.06 ở cả 320×500 và 375×812 |
| Draft / reload | Đặt H02 chưa lưu: step còn F62.03; reload thì ô trở về trống |
| Dialogue 320×500 | Bubble bắt đầu y≈507,8 px, hoàn toàn dưới vùng nhìn 500 px |

Ảnh: [welcome 320](current-screens/welcome-320.png), [gift 320](current-screens/gift-320.png), [formation 320](current-screens/formation-320.png), [formation 375](current-screens/formation-375.png). Tọa độ và state được lưu trong JSON; kết luận source khác nằm ở [audit](../CURRENT-TUTORIAL-AUDIT.md).

## Tính toàn vẹn tài liệu và source

- [SOURCE-INVENTORY.json](SOURCE-INVENTORY.json): 74 file source/test và SHA256 của baseline đang audit. Đối chiếu cuối tác vụ: **không file nào đổi hash**. Các sửa production từ yêu cầu trước của cuộc trò chuyện đã tồn tại trong baseline này.
- [ASSET-INVENTORY.csv](ASSET-INVENTORY.csv): 2.830 file public; inventory là thống kê filesystem, không chứng nhận license hay decoded memory. [Contact sheet](asset-contact-sheet.jpg) là bằng chứng quan sát một số asset đại diện.
- Tám tài liệu yêu cầu, README, đề xuất AGENTS/skills, mockup và bằng chứng đều ở `docs/tutorial/`. Không sửa GDD, AGENTS.md hoặc SKILL.md.
- Link nội bộ được kiểm tra tồn tại; link source có suffix dòng. `git diff --check` không báo lỗi. [DOCUMENT-CHECKS.json](DOCUMENT-CHECKS.json) ghi drift và link chưa giải quyết.

## Chưa kiểm và không tuyên bố đã đạt

- Native Chrome Android với address bar hiện/ẩn, Back, fullscreen, gesture navigation; Safari iOS, notch, keyboard, screen reader.
- Tất cả scroll container production, thẻ chưa sở hữu, upgrade sheet, nhiều hiệu ứng, cỡ chữ lớn trên thiết bị thật.
- FPS, memory decoded, CPU, pin, network latency; mục tiêu texture 64 MiB chưa được đo.
- Playtest người mới: thời gian đòn đầu/core, lỗi thao tác, hiểu luật, retention. Mốc GDD là mục tiêu, chưa có số đo đạt.
- Engine/persistence/receipt backend, stale ACK, crash recovery, đồng bộ nhiều thiết bị: đây là thiết kế đề xuất, chưa triển khai.
- Full suite/build không chạy lại cho tác vụ chỉ tài liệu. Những lỗi unused variables và hai ca SSR immersive-controls được ghi nhận từ công việc trước vẫn là giới hạn riêng; không gộp chúng vào bằng chứng prototype.

Khoảng cách từ bản mẫu đến engine được chia phase và release gate ở [kế hoạch](../TUTORIAL-IMPLEMENTATION-PLAN.md), [QA](../TUTORIAL-QA-CHECKLIST.md).
