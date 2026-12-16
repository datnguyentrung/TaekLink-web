# 04 — Luồng FTUE thiết kế lại theo GDD V6.2

Nguồn: GDD I02, I03-A/B/C, I04, I05 và I16. Các target ID dưới đây là **đề xuất semantic registry**; đối chiếu anchor hiện có trong audit. Không đổi 13 core ID. Các pha nội bộ phục vụ hướng dẫn chọn target chính xác, không biến thành thêm màn bắt người chơi nhấn Tiếp tục.

## Invariant không thay đổi

- Người mới: CH ở slot2; H02 Thiết Sơn và H01 Minh Phong Lv1 owned; C01/C04/C05 Lv1; 500 G, 0 J, 100 ST, 2 mảnh, XP0. LOGIN ledger riêng.
- Đội mẫu H02 slot0, H01 slot1, CH slot2, slot3 trống; gợi ý trước khi người chơi có tự do chỉnh sau core.
- Deck S01 đúng 3 thẻ C01/C04/C05; sau S01 cần 4 thẻ hợp lệ để vào S02. Không bắt 12 thẻ.
- S01 là CAMPAIGN thật, 10 ST. First WIN nhận 160 G, 10 XP, H03 Thanh Vân và C02 Đá vòng cầu theo receipt; không phát lại bằng animation.
- C01/C04/C05 có chi phí 1/1/2 NL. Hồi sức hồi cho người dùng theo luật, không viết copy sai thành tự do chữa bất kỳ ai.
- Không bắt S01 sống đủ ba vòng, không auto START/END_TURN/WIN; có thể thắng vòng 1.

## Flow tổng quát

```mermaid
flowchart LR
 W[Chào mừng] --> G[Quà khởi đầu]
 G --> F[Xếp H02 và H01]
 F --> D[Chọn 3 thẻ]
 D --> P[S01 prep]
 P --> B[C01 → CH → Kết thúc lượt]
 B -->|WIN| R[Thưởng S01]
 B -->|LOSS| L[PAUSED và tự chọn retry/Trợ giúp]
 R --> Q[Thêm C02 thành deck4; H03 tùy chọn]
 Q --> H[Tự chơi / Journey tùy chọn]
 W -->|Skip có xác nhận| H
```

## Định nghĩa từng bước

| GDD step / screen | Mode và pha | Target được phép | Lời TBot đề xuất | Hoàn thành dựa trên |
|---|---|---|---|---|
| F62.01 / U01 | D/B: chào, chọn P01/P02, tiếp tục | `welcome.avatar.P01/P02`, `welcome.start`, policy, skip | “Cùng TBot lập đội và thử một trận nhé!” | PROFILE_READY + POLICY_ACK; policy cho chơi, camera không tự bật |
| F62.02 / U01 | F: chest → reveal → lập đội | `starter.chest`, `starter.fastForward`, `starter.continue`, skip | “Đồng đội đã sẵn sàng. Mở quà nào!” | BOOTSTRAP_RECEIPT đã có + GIFT_ACK + formation route ready |
| F62.03 / U14 | A: chọn slot0 → chờ picker → chọn H02 → verify draft | `formation.slot.0`, rồi `formation.pick.H02`; exit luôn có | “Hàng trước bảo vệ đồng đội. Chạm ô đang sáng nhé!” / “Chọn Thiết Sơn, Hộ vệ của đội!” | Draft slot0=H02, row FRONT; không chỉ picker click |
| F62.04 / U14 | A/B: chọn slot1 → chọn H01 | `formation.slot.1`, rồi `formation.pick.H01` | “Minh Phong tấn công giỏi. Đặt cạnh Thiết Sơn nhé!” | Draft slot1=H01, CH vẫn slot2; không duplicate |
| F62.05 / U14 | A: save | `formation.save` | “Đội đã sẵn sàng. Lưu và chọn kỹ năng nào!” | FORMATION_SAVED đúng draft/revision + deck route ready |
| F62.06 / U20 | B: chọn ba tile theo thứ tự tùy ý | `deck.card.C01`, `.C04`, `.C05`; unselect được phép | “Chọn 3 kỹ năng: tấn công, tạo khiên và hồi sức.” | Draft chứa đúng tập C01/C04/C05; counter 3/3, quota hợp lệ |
| F62.07 / U20 | A: lưu deck | `deck.save` | “Thẻ không mất khi dùng. Lưu để tới trận đầu nhé!” | DECK_SAVED đúng 3 thẻ + prep S01 ready |
| F62.08 / U27 | B/A: chọn Chuẩn/Trợ giúp → start | `prep.difficulty.standard/friendly`, `prep.start` | “Ải đầu cần 10 thể lực. Bắt đầu khi bạn sẵn sàng!” | BATTLE_CREATED + duy nhất một debit 10 ST; budget/parent hợp lệ |
| F62.09 / U28 | B/A: chọn C01 → chọn CH; unselect nếu cần | `battle.hand.C01`, rồi `battle.actor.CH`; target địch chỉ khi picker thật cần | “Chọn Đá trước, rồi chọn Chỉ huy ra đòn!” | SELECT accepted với card C01, actor CH, plan đúng, NL còn 2 |
| F62.10 / U28 | A rồi C: kết thúc lượt, xem kết quả | `battle.endTurn`, animation skip/pause/exit hợp lệ | “Võ sĩ chưa dùng thẻ vẫn đánh thường. Cho cả đội hành động nào!” | LOCK accepted + TURN_STARTED/TERMINAL; gỡ khóa PLAN sau lượt đầu |
| F62.11 / U33 | F: reveal thưởng S01 | `result.reveal`, `result.fastForward`, `result.quickSetup.open` | “Chiến thắng đầu tiên! Thanh Vân và Đá vòng cầu đã gia nhập!” | WIN receipt đã settle + RESULT_ACK; không grant theo click |
| F62.12 / U33 sheet | B/A: tùy chọn H03, bắt buộc deck4 cho S02 | `quickSetup.H03`, `quickSetup.deferHero`, `quickSetup.C02`, `quickSetup.saveDeck` | “Thêm Đá vòng cầu để bộ bài đủ 4 thẻ nhé!” | DECK_SAVED với 4/4 thẻ; nếu chọn H03 thì formation save riêng; không auto thêm hero |
| F62.13 / U04 hoặc nextprep | C: mời tự chơi | Mọi navigation hợp lệ | “Bạn đã sẵn sàng! Vượt ải tiếp hay khám phá khi muốn nhé.” | CORE_DONE + route tự do; không auto quiz/shop/upgrade |

Những câu rút gọn là copy đề xuất, giữ ý nghĩa GDD. Copy phụ về AOE/tập kích chỉ hiện đúng lúc, không nhồi vào câu đặt H01. Không cho đoạn “H01 ở trước” biến thành kết luận H01 là tank.

## Pha đội hình bắt buộc đạt trước

**Enter:** không có trận đang resolve; đúng U14; đọc draft. Nếu H02 đã ở slot0 thì chuyển pha kế theo predicate, không yêu cầu tháo ra.

1. Làm tối toàn game/dock; hole đúng button slot0, hand ở cạnh, bubble dưới hoặc trên tùy viewport.
2. Chạm slot0 được chấp nhận → đợi picker ready, chưa completed F62.03.
3. Khi target H02 trong picker visible, hole/hand/bubble chuyển cùng frame sang card H02. H01 và đóng picker ngoài policy không được chạm; pause/skip có controls riêng.
4. Chọn H02 → adapter cập nhật draft; verified slot0=H02 mới chuyển F62.04. Sprite xuất hiện, pulse thành công ngắn.
5. Làm tương tự H01 slot1, giảm copy nhưng không bỏ kiểm chứng. F62.05 chỉ sáng nút Lưu, gỡ guide khi save accepted và chuyển màn.

Nếu hỗ trợ đường tap hero trước theo GDD, render rail hero có semantic targets và cho cả slot/hero hợp lệ; không ép phải kéo. Trong code hiện tại picker mở từ slot nên ưu tiên đường đó trước; rail là phương án triển khai sau, không giả rằng đã có.

## Nhịp dạy chiến đấu

Ở S01 chỉ bắt buộc một assignment đúng và một END_TURN thật. Không show tutorial riêng về hết cả 36 thẻ. Sau resolve đầu, cho người chơi tự chọn; một soft bubble/vòng tối đa và không che CTA. S02 dạy khiên khi intent/predicate phù hợp; S03 dạy hồi/buff. Nếu hand/snapshot hiện tại không có C01 hoặc assignment không còn hợp lệ, reconcile snapshot, không sửa hand để khớp kịch bản.

Thấy highlight không có nghĩa action thành công. Chọn card chỉ đưa vào `selectedHandSlotId`; assignment cần accepted result. Kết thúc lượt chỉ completed sau domain resolve bắt đầu. VFX/hit spark phản ánh event thật, skip animation không skip domain.

## Sau core: Journey và bài học theo encounter

| Module | Trigger và quyền chọn | Kết quả hợp lệ |
|---|---|---|
| J01 Thành lập đội | Receipt đội đã lưu | DONE từ receipt, không làm lại |
| J02 Chiến thắng đầu | S01 first-clear | DONE từ WIN, không làm lại |
| J03 Quiz | Người chơi chủ động vào nhiệm vụ còn quyền | PASS thật hoặc DEMO_DONE được gắn nhãn riêng |
| J04 Cửa hàng | Sau mở khóa S01, xem quote C03 120 G | PURCHASE_ACK hoặc demo, không auto mua |
| J05 Nâng kỹ năng | Chủ động preview C01 Lv1→2 theo quote180 G + 2 mảnh | UPGRADE_ACK hoặc demo, có Để sau |
| J06 Nâng đồng hành | Chủ động preview H02 Lv1→2 theo quote140 G | HERO_UPGRADE_ACK hoặc demo |

Đây là các số quote ví dụ GDD hiện tại; UI triển khai đọc quote/runtime caps, không hardcode để ép giao dịch. Không bắt làm ba giao dịch để unlock core. LAB miễn phí 0 ST/no rewards; PRACTICED cần battle event thực, không lấy WIN hay mở tooltip làm bằng chứng.

## Nhánh lỗi, skip và thời lượng

- Skip trước save: hiện xác nhận dùng đội/deck gợi ý miễn phí, validate preset, CORE_SKIPPED; không giả WIN. Skip sau S01 giữ deck cũ, đến START S02 mới buộc deck hợp lệ.
- LOSS S01: PAUSED, có sửa đội/deck, retry/Trợ giúp; refund theo luật sẵn có. Không ép retry ngay.
- Defer: lưu checkpoint/draft, về nguồn an toàn. Replay defer khôi phục save thật theo policy hiện tại, không để sandbox thành nick thật.
- Reload giữa picker: đóng picker transitory, restore draft và subphase cần thiết, chờ target mới. Reload sau WIN: restore result receipt/reveal ACK, không battle mới.
- Core timing mục tiêu GDD 90–150s, đòn đầu ≤90s ở 375×812. Không cộng thêm tutorial battle 3 vòng để đạt demo hình ảnh. Reveal bootstrap ≤1,2s, S01 ≤2s, có chạm tăng tốc. Chưa có playtest đo các mốc này trong giai đoạn nghiên cứu.
