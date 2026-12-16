# 08 — Checklist nghiệm thu Tutorial

`[ ]` là chưa nghiệm thu production. [VALIDATION](research/VALIDATION.md) ghi riêng những gì đã chạy trong tác vụ nghiên cứu. Prototype không thay thế game thật. Mỗi case ghi build/content version, device/browser, viewport CSS, mode, ảnh/video/event trace và state trước/sau.

## Matrix tối thiểu

| Nhóm | Phạm vi |
|---|---|
| Viewport của brief | 320×568, 360×640, 360×800, 375×667, 390×844, 412×915, 430×932 |
| Viewport của repository | 320×500, 375×812, 430×800 |
| Accessibility | Text 150%/200%, zoom, keyboard, reduced motion, âm thanh muted |
| Chrome Android thật | Thanh địa chỉ hiện/thu gọn, back, orientation, fullscreen bật/tắt chủ động |
| Safari iOS thật | Dynamic toolbar, VisualViewport, notch, keyboard, scroll bounce |
| WebView được hỗ trợ | Không phụ thuộc fullscreen, safe viewport dùng được |
| Desktop | Tab/ShiftTab, Enter/Space, Escape, browser zoom, resize |

Kiểm cả nội dung dài, tên dài, thẻ chưa sở hữu, nhiều hiệu ứng, bảng nâng cấp, modal và bottom sheet. Landscape phải dùng được mà không ép xoay. Headless/emulation không xác nhận native browser chrome hoặc touch latency của thiết bị thật.

## Focused Interaction và geometry

- [ ] Ngoài target và controls được phép đều tối, không nhận pointer/click/key/focus.
- [ ] Padding sáng không mở rộng quyền click sang nút bên cạnh.
- [ ] Dock, hotkey, long press và đường gọi app action khác không bypass allowlist.
- [ ] Target thật nhận event; không có nút clone nhận hộ.
- [ ] Target chưa mount, bị che, hidden hoặc unmounted không tạo hole/viền/hand ở tọa độ cũ.
- [ ] Sai số rect đề xuất ≤2 CSS px khi đứng yên; khi animation không vẽ vị trí invalid.
- [ ] Nhiều target có các hole riêng; vùng trống giữa chúng vẫn khóa.
- [ ] Dialogue không giao target, hand, dock hoặc badge; arrow hướng đúng cạnh.
- [ ] Scroll, font load, modal transition và VisualViewport change cập nhật cùng measurement frame.
- [ ] Tutorial không đổi kích thước/vị trí scene; so sánh rect và layout-shift entries trước/sau.
- [ ] Target ngoài viewport được scroll vào đúng container rồi đo, không jump vô hạn.
- [ ] Mọi container chức năng có `scrollWidth <= clientWidth + 1`; không bỏ qua overflow hidden/clip để che mất nút.
- [ ] Browser controls và native fullscreen exit không bị guard chặn.

## Formation — lát cắt bắt buộc

- [ ] Tap slot0 chỉ mở picker, chưa complete F62.03.
- [ ] Picker ready mới highlight H02; chọn H01 trong pha H02 không thành công.
- [ ] H02 được đặt đúng slot0 và xuất hiện trong draft mới chuyển F62.04.
- [ ] H01 ở slot1, CH ở slot2; sai ô, duplicate hoặc unowned bị từ chối với câu ngắn.
- [ ] Save sớm không nhảy F62.06; accepted save chuyển đúng một lần.
- [ ] Resume đã có đội hợp lệ không bắt tháo để làm lại.
- [ ] Picker đóng ngoài dự kiến, card mất mount hoặc list scroll không tạo spotlight trống.
- [ ] Sau core người chơi tự chỉnh theo validator gameplay, không bị ép đội mẫu.

## Deck, battle và reward

- [ ] Chọn C01/C04/C05 theo thứ tự bất kỳ; unselect được; counter/quota đúng; đủ tập mới sang save phase.
- [ ] Save rejected/stale không advance; reload giữa chọn thẻ giữ draft.
- [ ] START S01 chỉ debit 10 ST một lần; mở guide không tự start hoặc chi tài nguyên.
- [ ] F62.09 chỉ complete với C01→CH accepted, plan đúng và NL=2.
- [ ] Wrong card/actor, rejected assignment không advance.
- [ ] Thiếu C01 trong snapshot không được sửa hand client cho vừa kịch bản; recovery an toàn.
- [ ] END_TURN double click không gửi hai lệnh; event thật làm HP giảm.
- [ ] Sau lượt đầu gỡ forced PLAN; chấp nhận WIN vòng1; không ép dùng khiên/hồi khi địch sắp chết.
- [ ] LOSS chuyển PAUSED với sửa đội/deck, retry/Trợ giúp và refund đúng luật; không auto WIN.
- [ ] Bootstrap chỉ cấp một lần; reveal ≤1,2 giây hoặc skip; S01 reveal ≤2 giây hoặc skip.
- [ ] S01 đúng 160 G/10 XP/H03/C02 theo receipt; click/retry/refresh không cộng lại.
- [ ] Quick setup H03 tùy chọn; deck4 save hợp lệ trước S02; nhận quà không tự đặt H03.
- [ ] Step ID và mã kỹ thuật chỉ xuất hiện ở Debug Mode.

## Recovery, replay và migration

| Case | Kết quả cần đạt |
|---|---|
| Refresh ở mọi phase | Reconcile draft/receipt đúng, không phục hồi rect DOM cũ |
| Refresh giữa END_TURN | Query snapshot/receipt, không auto LOCK lại bằng actionId mới |
| Refresh sau WIN trước reveal ACK | Mở result cũ, không grant thêm |
| Missing target vượt ngân sách chờ | Retry/pause/skip dùng được, không khóa vĩnh viễn |
| API rejected hoặc mất mạng | Giữ draft, thông báo thật, retry đúng id |
| Back hoặc route thay đổi | Pause/restore đúng, không history loop |
| Save version lạ | Giữ tài sản, fallback Help; không reset nick |
| Bắt đầu replay | Backup durable trước sandbox; quota error chặn an toàn |
| Replay complete/skip/defer/exit | So sánh tài sản, đội, deck và claims trước/sau; không hưởng thưởng tập |
| Reload trong replay | Backup và sandbox đúng namespace, không biến thành save thật |
| Full reset / logout | Reset có xác nhận riêng; logout không xóa game save; không lẫn với replay |
| Nhiều tab/tài khoản | Chính sách conflict được định nghĩa; không ghi đè save của player/tenant khác |

## Accessibility, art, audio và performance

- [ ] Screen reader đọc đúng tên, role, state; Tab chỉ đi target/controls hợp lệ.
- [ ] Focus chuyển/khôi phục hợp lý; target không nằm dưới ancestor inert.
- [ ] Câu mới announce một lần; resize không lặp lời thoại mỗi frame.
- [ ] CTA/exit ít nhất 44px; text200% không mất chức năng.
- [ ] Hand không nhận event; reduced motion dùng hand tĩnh và không strobe.
- [ ] Mascot, hero, card và item dùng đúng asset; ảnh lỗi không làm mất tên/số lượng thưởng.
- [ ] SFX tôn trọng gesture/mute và dedupe; không tự unmute hoặc dùng Mixkit.
- [ ] Chỉ observer active; dispose mọi listener/RAF; StrictMode không rò.
- [ ] Đo CPU/frame, decoded texture peak và long tasks trên thiết bị thấp. Budget texture mục tiêu ≤64 MiB theo skill, không lấy bytes file thay phép đo decoded.
- [ ] LOW/STATIC giữ đủ thông tin, target và CTA.

## Coverage và chống false positive

Unit kiểm FSM, migration, predicates, stale/duplicate event, definition không hợp lệ, reveal dedupe và replay restore. Integration kiểm target lifecycle, active modal layer, capture guard/focus scope, observers cleanup và storage failure. E2E kiểm happy path, skip/loss, reload, missing target và mất mạng giữa command trên matrix viewport.

Trước click ngoài target, ghi revision/screen/draft; sau click xác minh không đổi. Chỉ thấy overlay là chưa đủ. Sau click đúng target, step chỉ completed khi result accepted và predicate đúng. Khi target thiếu, assert không có rect và vẫn có lối thoát. Reward phải so sánh ledger/save, không chỉ text “đã nhận”. Ảnh first/last frame không chứng minh animation hoặc FPS đạt.

## Traceability 20 nguyên tắc của brief

| Nhóm | Rule | Bằng chứng |
|---|---|---|
| Hình ảnh và copy | 1,2,8,9,10,11,12 | Review ảnh production: không dashboard, bottom-fixed mặc định, technical ID hoặc placeholder |
| Focus và target | 3,4,5,6,7 | DOM geometry, blocked actions, rect của dock/scene |
| Flow và domain | 13,14,16,18,19 | Event trace, predicates, receipts và đối chiếu GDD |
| Recovery và tải nhận thức | 15,17 | Missing target, reload, skip/defer; mỗi câu một mục tiêu |
| Nghiệm thu | 20 | Browser/device evidence và playtest, không chỉ build |

Release chỉ khi các P0/P1 trong phạm vi phase đã đóng và game designer, UX, gameplay, QA review bằng chứng. Chưa chạy thiết bị thật hoặc playtest thì giữ PENDING.
