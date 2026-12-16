# TaekLink Tutorial & FTUE — chuẩn thiết kế và kế hoạch triển khai

Ngày nghiên cứu: **15/12/2026, Asia/Saigon**. Trạng thái: **core FTUE đã được triển khai vào `/game` trên domain local hiện tại**. Xem [báo cáo triển khai và nghiệm thu](IMPLEMENTATION-STATUS.md). Các contract server trong tài liệu kiến trúc vẫn là đề xuất.

Bộ tài liệu này đáp ứng brief “MASTER TUTORIAL & FTUE DESIGN STANDARD”. Ảnh tham chiếu do người dùng cung cấp là định hướng Spotlight/Reward Reveal, không phải asset để cắt đưa vào game. Nguồn luật: [GDD V6.2](../TaekLink_Game_GDD_v6.2_Production.docx), đặc biệt I01–I05, I15–I17; H giữ kinh tế/cấp phát không xung đột. Chỉ những kiểm tra ghi trong [bằng chứng](research/VALIDATION.md) mới được xem là đã thực hiện.

Tám tài liệu bên dưới là chuẩn thiết kế. Audit và bằng chứng nghiên cứu giữ snapshot trước triển khai; không dùng chúng thay cho báo cáo nghiệm thu code mới.

## Đọc theo mục tiêu

| Thứ tự | Tài liệu | Người dùng chính |
|---|---|---|
| 01 | [GAME-TUTORIAL-KNOWLEDGE.md](GAME-TUTORIAL-KNOWLEDGE.md) | Game designer, UX, mọi agent |
| 02 | [TUTORIAL-UX-DESIGN-STANDARD.md](TUTORIAL-UX-DESIGN-STANDARD.md) | UI, art, animation, accessibility |
| 03 | [TUTORIAL-ENGINE-ARCHITECTURE.md](TUTORIAL-ENGINE-ARCHITECTURE.md) | React/TS, gameplay, backend parity |
| 04 | [FTUE-REDESIGN-FLOW.md](FTUE-REDESIGN-FLOW.md) | Thiết kế từng bước, copy, predicates |
| 05 | [REWARD-REVEAL-DESIGN.md](REWARD-REVEAL-DESIGN.md) | Art, rewards, progression |
| 06 | [CURRENT-TUTORIAL-AUDIT.md](CURRENT-TUTORIAL-AUDIT.md) | Kết luận source và ưu tiên sửa |
| 07 | [TUTORIAL-IMPLEMENTATION-PLAN.md](TUTORIAL-IMPLEMENTATION-PLAN.md) | Kế hoạch theo phụ thuộc, migration |
| 08 | [TUTORIAL-QA-CHECKLIST.md](TUTORIAL-QA-CHECKLIST.md) | QA và release gates |

## Xem thiết kế

- [Mockup tương tác](mockups/index.html): nhận quà → lập đội; spotlight theo target thật trong bản mẫu; chọn đồng hành; gán thẻ; mở khóa sau S01.
- [Ảnh đại diện](mockups/OVERVIEW.png) và ảnh theo viewport trong `mockups/screenshots/`.
- [Contact sheet asset thực tế](research/asset-contact-sheet.jpg).
- [Đề xuất tích hợp hướng dẫn cho agent](AGENT-INTEGRATION-PROPOSAL.md).

Mockup là **prototype độc lập**, dùng fixture để minh họa. Không kết nối tài khoản, không ghi localStorage game, không phát thưởng và không thay thế code `/game`. Mở bằng Vite ở `/docs/tutorial/mockups/index.html`; các asset được tham chiếu từ `public/` qua URL gốc.

## Những quyết định nền tảng

1. Một mục tiêu, một hành động chính, hoàn thành theo state/receipt đã xác minh.
2. Forced Action và Guided Choice dùng spotlight + guard; Contextual Hint không khóa trận thật sau core.
3. F62.03/04 có pha chọn ô/chọn nhân vật bên trong, không đánh số lại core 13 bước.
4. F62.02 là trình diễn bootstrap đã có; không cấp thưởng theo animation/click.
5. Replay giữ sandbox/bản lưu gốc; phần thưởng tập không đi vào save thật.
6. Tutorial không chiếm chiều cao layout. Badge replay và lối thoát ở lớp overlay nhỏ gọn.
7. Không yêu cầu fullscreen, không thêm lại thông báo toàn màn hình hoặc gợi ý vuốt thanh địa chỉ đã bỏ theo yêu cầu trước.
8. GDD và agent rules cấm cuộn ngang; viewport yêu cầu mới cộng các kích thước 320×500, 375×812, 430×800 của repository.

## Bằng chứng và giới hạn

Audit tách **SOURCE** (đọc code), **BROWSER** (tái hiện ở trình duyệt desktop/mô phỏng mobile) và **PENDING** (thiết bị thật, playtest, API/backend). Không suy ra retention, FPS, latency hay chất lượng học từ việc build thành công. [Source inventory](research/SOURCE-INVENTORY.json) và [asset inventory](research/ASSET-INVENTORY.csv) ghi snapshot để đối chiếu khi code thay đổi. Các thay đổi production từ các yêu cầu trước trong chat là baseline đang audit, không phải phần triển khai mới của bộ tài liệu này.
