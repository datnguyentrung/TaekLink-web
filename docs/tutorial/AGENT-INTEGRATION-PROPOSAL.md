# Đề xuất tích hợp chuẩn Tutorial vào hướng dẫn agent

Đây là đề xuất để áp dụng về sau, **chưa chỉnh AGENTS.md hay các SKILL.md được bảo vệ**. Giữ nguyên quyền ưu tiên của yêu cầu người dùng và GDD đang áp dụng.

## Đoạn đề xuất cho AGENTS.md

```md
## Tutorial & FTUE
- Trước khi thay đổi tutorial/guide/reward/replay, đọc docs/tutorial/README.md,
  TUTORIAL-UX-DESIGN-STANDARD.md, TUTORIAL-ENGINE-ARCHITECTURE.md và phần QA liên quan.
- Dùng GDD V6.2 I01–I17 cho FTUE/encounter; H giữ cấp phát/kinh tế không xung đột.
- Không thay chỉ số, giá, entitlement hoặc progression để vừa UI.
- Forced step phải có interaction/action guard, target thật, anchored dialogue,
  lối thoát và predicate nghiệp vụ. Không triển khai một box CSS thay engine.
- Step IDs chỉ debug; không emoji/thẻ chữ thay asset có sẵn.
- Không cấp thưởng từ click/animation; replay không ghi vào real save/ledger.
- Không đổi layout scene vì guide; không cuộn ngang ở bất kỳ container chức năng nào.
- Không tự bật fullscreen; không thêm lại fullscreen toast/swipe hint của game.
- Bằng chứng phải phân biệt prototype, emulation, thiết bị thật và playtest.
```

## Tích hợp skills

| Skill đã đọc | Cách dùng trong đợt triển khai | Điểm cần cập nhật có chủ đích |
|---|---|---|
| game-ui-ux-designer | Portrait, target ≥44 px, GDD, no horizontal scroll | Tham chiếu bộ chuẩn tutorial; câu GDD V6.0 phải xử lý ưu tiên V6.2 theo yêu cầu hiện tại |
| game-combat-presentation | Tutorial bám accepted battle events, cue/dedupe/reduced motion | Không cho VFX tự complete step |
| game-mobile-performance-audit | Đo CPU/texture trên thiết bị, LOW/STATIC | Thêm observer/RAF/portal/focus-leak cases |
| game-release-asset-audit | License/manifest/các bước kiểm duyệt asset | Thêm mascot chat → TBot game và mood/hand/chest assets |
| codebase-design | Deep module, interface/seam, adapter local/server | Engine đủ sâu, không tách 15 pass-through modules |
| design-system | Primitive → semantic → component tokens | Guide tokens riêng dựa game palette, không fork design system |
| frontend-design | Critique game feel, typography, bố cục có chủ đích | Không dùng hero/dashboard SaaS cho màn quà |
| webapp-testing | Render thật, screenshot, interaction test | Ma trận viewport và giới hạn mô phỏng phải được ghi rõ |

Các skill sinh sprite/audio/atlas chỉ dùng khi backlog art được giao, không tự generate/ghi đè asset nguồn trong giai đoạn audit. Không tạo agent mới chỉ vì tài liệu liệt kê nhiều vai trò.

## Quy trình mỗi PR về tutorial

1. Chỉ rõ GDD/step/mode bị tác động, giữ nguyên rule kinh tế.
2. Mở CodeGraph trước khi tìm/đọc code; đối chiếu current source, không dùng báo cáo cũ làm sự thật.
3. Cập nhật definition/target/predicate qua interface, không if-else lan rộng theo screen.
4. Bổ sung kiểm thử đúng rủi ro: click-through, stale ACK, replay rewards, missing target, viewport.
5. Đính kèm ảnh/video và kết quả đo; ghi PENDING cho thứ chưa chạy.
6. Cập nhật finding trong audit/traceability; không claim toàn hệ thống đạt nếu chỉ một slice được làm.
