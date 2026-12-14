# 07 — Kế hoạch tái triển khai Tutorial

> Snapshot trước triển khai. Kết quả hiện thực và các giới hạn còn lại được cập nhật trong [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md).


Đây là kế hoạch production sau giai đoạn nghiên cứu. Trạng thái thực tế của tác vụ này là tài liệu, audit và prototype; không phải engine đã được triển khai. Không đổi kinh tế hoặc luật chiến đấu để đơn giản hóa hướng dẫn.

## Thứ tự phụ thuộc

```mermaid
flowchart TD
 A[P0: Chốt contract và mockup] --> B[P1: Engine và domain adapter]
 B --> C[P2: Target, guard, positioning]
 C --> D[P3: Formation vertical slice]
 D --> E[P4: Reward và core FTUE]
 E --> F[P5: Recovery, replay, migration]
 F --> G[P6: Journey và contextual lessons]
 G --> H[P7: Device QA và playtest]
```

## P0 — Chốt chuẩn và bằng chứng

Đọc GDD V6.2 I01–I05, I15–I17 và H cho kinh tế. Review bộ tám tài liệu, audit, asset map và mockup. Chốt tên, vai trò H02/H01, bộ ba starter và quyền bỏ qua. Art review xác nhận mascot chat có thể dùng làm TBot game; neutral fallback phải tồn tại trước bộ mood đầy đủ.

**Đầu ra:** bảng step/target/action/predicate có người chịu trách nhiệm, danh sách asset thiếu và baseline UX. **Gate:** không có quyết định UI nào đòi sửa reward, quota hoặc combat. Mục tiêu thời lượng và hiệu năng được ghi là mục tiêu, không thành kết quả đã đạt.

## P1 — Engine thuần và domain adapter

Giữ GuideDirector làm lối vào/facade; thêm reducer, definition validator và predicate registry trong `guide/`. Screen phát sự kiện UI/draft, domain trả kết quả accepted/rejected và state revision. Engine không tự cộng tài nguyên. Local adapter dùng store đang có; server adapter chỉ triển khai khi contract receipt và endpoint được xác minh.

Guard ở action adapter phải ngăn hành động ngoài bước đang học, kể cả khi một đường UI khác gọi cùng store action. Đây không thay thế authorization của server.

**Gate:** kiểm thử engine không cần DOM; wrong card/actor, stale revision, duplicate event, rejected save không advance. Accepted action chỉ advance nếu predicate đúng. Golden combat fixtures và các số kinh tế không thay đổi.

## P2 — Target registry, overlay và interaction guard

Đăng ký semantic target theo mount/unmount, visibility và active modal layer. Một scheduler gom ResizeObserver, ancestor scroll, viewport và layout changes. Mask, dialogue, arrow, hand dùng cùng hệ tọa độ. Focus/inert/scroll lease phải phối hợp với modal manager.

Dùng một màn harness cho target di chuyển, nằm trong scroller, bị che, mất mount, text dài và viewport đổi. Đánh giá Floating UI hoặc solver nội bộ theo khả năng đáp ứng và bundle đo được; không lắp thêm nhiều walkthrough library có state độc lập.

**Gate:** không vẽ rect cũ hoặc vùng trống; không click-through ngoài allowlist; target thật nhận event; không cuộn ngang ở container chức năng; listeners/RAF được dispose kể cả StrictMode.

## P3 — Formation là lát cắt bắt buộc

Làm F62.03/04/05 trước: chọn slot0, chờ picker, chọn H02, verify draft; tiếp H01 ở slot1 rồi save. Bridge draft/picker state ra engine. Target trong bottom sheet phải được đo ở đúng layer, không tiếp tục trỏ ô phía dưới modal.

**Gate:** happy path, sai hero, sai ô, save sớm, click dock, Back/Escape, reload picker và missing target đều có kết quả rõ. Người chơi đã có đội hợp lệ không bị bắt tháo ra. Chỉ mở rộng engine sau khi lát cắt này đạt; đổi CSS box cũ không được coi là hoàn thành phase.

## P4 — Welcome, Reward và core FTUE

- F62.01/02: bootstrap receipt đã có; asset thật; reveal tối đa 1,2 giây hoặc skip; không cấp thêm quà theo click.
- F62.06/07: chọn ba starter theo thứ tự bất kỳ, persist draft, save đúng quota rồi chuyển màn sau accepted result.
- F62.08/09/10: S01 thật, 10 ST; C01 gán CH; gỡ forced PLAN sau lượt đầu. Không sửa hand hoặc giữ địch sống để đủ bài học.
- F62.11/12: thưởng S01 đúng receipt; reveal tối đa 2 giây; H03 tùy chọn; deck4 save hợp lệ. Không để unlock popup tranh CTA.
- F62.13: trả quyền điều khiển, không tự gọi quiz/shop/upgrade. ID kỹ thuật chỉ có ở debug.

**Gate:** đủ 13 bước và nhánh skip/loss/refund đúng GDD; so sánh ảnh từng target transition và event trace. Không fake battle, WIN, ACK hay reward để làm luồng chạy đẹp.

## P5 — Recovery, replay và migration

Backup phải được ghi thành công trước khi chuyển sang sandbox. Không để storage quota error bị bỏ qua rồi ghi đè real save. Replay có namespace riêng; hoàn tất, skip, defer hoặc thoát đều khôi phục tiến trình thật. Badge/exit nằm trong overlay, không giảm chiều cao scene.

Checkpoint gồm version, step/subphase, draft refs, battle ref và receipt refs; không persist DOM rect. Restore terminal result thay vì tạo trận mới. Giữ save V6.0/V6.1/V6.2, không bắt người chơi reset nick để cập nhật tutorial.

Key game hiện dùng chung trên origin. Account-scoped persistence và migration sang server là hạng mục riêng, cần quy tắc mapping rõ; không tự gán save guest vào tài khoản khác.

**Gate:** refresh ở mọi phase, network loss sau command, duplicate ACK, storage failure, back/forward, update version và các thao tác replay/reset/logout đều không làm mất tài sản. Có snapshot trước/sau để so sánh.

## P6 — Journey, mở khóa và contextual lessons

J03–06 chỉ mở khi người chơi chọn. Kết thúc một module không tự nối sang giao dịch tiếp. Quotes/caps lấy từ domain; không bắt tiêu G/mảnh để xong core. Demo và PRACTICED là hai trạng thái khác nhau. Contextual lesson bám intent/predicate và không khóa trận thật sau core.

**Gate:** thêm một tutorial shop hoặc upgrade bằng definition, target và predicate có ý nghĩa; không thêm if theo screen ID vào overlay. Unlock được batch có thứ tự, có Để sau và gate thật.

## P7 — Nghiệm thu và rollout

1. Unit domain/engine, integration UI và E2E theo [QA matrix](TUTORIAL-QA-CHECKLIST.md).
2. Chrome Android và Safari iOS trên thiết bị thật: toolbar hiện/ẩn, fullscreen chủ động, notch, keyboard, text 200%, reduced motion.
3. Playtest 12–20 người mới; đo median/P90 thời gian tới đòn đầu và hoàn tất core, không ép bằng countdown.
4. Đo CPU/frame, long tasks và decoded texture trên các quality tier; budget texture mục tiêu theo skill là 64 MiB, không suy từ kích thước file.
5. Rollout bằng content-version/feature flag, giữ một nguồn receipt/ledger. Rollback về Help/guide mềm an toàn, không xóa tiến trình.

**Gate:** không còn P0/P1 trong phạm vi rollout; QA/game designer/gameplay/UX review bằng chứng. Mọi mục chưa chạy ghi PENDING, không đánh Passed nhờ build xanh.

## Trách nhiệm và rủi ro

| Vai trò | Nội dung review |
|---|---|
| Game designer | Flow, skip, first-clear, lesson timing và quyền tự do theo GDD |
| UX/art | Target priority, copy, TBot mood, hand, reward composition |
| Frontend | Registry, guard, geometry, focus, lifecycle |
| Gameplay/backend | Predicates, receipts, idempotency, save migration |
| QA | Adversarial paths, responsive, real devices, playtest evidence |

Không chốt số ngày chắc chắn trước khi formation slice được kiểm chứng. Rủi ro chính là draft/event bridge, modal/focus layer và durability của replay. Giảm phạm vi phase đầu về tap và rounded rectangle là hợp lệ; bỏ guard hoặc predicate để nhanh hơn thì không.
