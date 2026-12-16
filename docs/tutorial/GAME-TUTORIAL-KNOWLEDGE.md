# 01 — Kiến thức Game Tutorial & FTUE

Trạng thái: chuẩn đề xuất cho TaekLink, 15/12/2026. Luật và số liệu TaekLink lấy từ GDD V6.2, không lấy từ game tham khảo. Đọc cùng [flow](FTUE-REDESIGN-FLOW.md) và [nguồn nghiên cứu](research/REFERENCES.md).

## FTUE là hành trình, tutorial là một công cụ

FTUE gồm lần đầu vào game, chọn hình đại diện, quyền chơi, cảm giác có đồng đội, hành động đầu tiên, chiến thắng, nhận thưởng và hiểu bước tiếp theo. Tutorial chỉ là phần hỗ trợ học trong hành trình đó. Không lấy số tooltip đã đóng làm thước đo người chơi hiểu game.

Với TaekLink, người chơi cần tự làm được vòng lặp: **lập đội → chọn bộ bài nhỏ → chọn thẻ và võ sĩ → kết thúc lượt → đọc kết quả → quyết định trận tiếp**. Camera, quiz, mua và nâng cấp không được trở thành điều kiện bắt buộc để kết thúc core.

## Thuật ngữ và khi nào dùng

| Kỹ thuật | Mục đích và cách dùng ở TaekLink | Ưu điểm | Giới hạn/anti-pattern |
|---|---|---|---|
| Forced Tutorial | Giới hạn hành động trong F62.03–10 khi người chơi chủ động học | Không lạc đường, học thao tác cốt lõi | Khóa lâu hoặc không có lối thoát gây bế tắc |
| Guided Interaction | Hành động thật, state thật, phản hồi ngay | Chuyển kiến thức thành thao tác | Không hoàn thành chỉ theo click |
| Interactive Walkthrough | Chuỗi bước dựa trên trạng thái | Có thể resume, đo từng chặng | Không biến thành slideshow “Tiếp tục” |
| Spotlight Overlay | Làm tối vùng không liên quan, mở vùng target | Xác định rõ nơi được thao tác | Vẽ khung trên vùng trống phá niềm tin |
| Coach Mark | Dấu/nhãn ngắn cạnh chức năng | Nhẹ, dùng sau core | Không thay guard cho bước bắt buộc |
| Contextual Tooltip | Giải thích khi cần, ví dụ intent mới | Ít gián đoạn | Không bật lại mỗi vòng |
| Anchored Dialogue | Lời TBot ở gần đối tượng | Liên hệ lời nói với hành động | Không cố định mọi câu ở đáy |
| Hand Pointer | Minh họa tap/hold/drag có chủ đích | Giảm nhu cầu đọc | Không che chữ, không nhận pointer events |
| Progressive Disclosure | Mở kiến thức theo nhu cầu | Giảm tải trí nhớ | Không đồng nghĩa giấu hết thông tin hữu ích |
| Learning by Doing | Dùng C01 thật, nhìn HP giảm thật | Học có phản hồi | Không dùng animation giả làm bằng chứng thành công |
| Scripted Combat | Điều phối tình huống học có mục tiêu | Cho phép dạy mechanic cụ thể | Không kéo dài S01 để ép khiên/hồi máu |
| Reward Reveal | Trình diễn vật phẩm đã nhận | Tạo cảm xúc và ý nghĩa | Không dùng hiệu ứng để lén cấp thêm tài nguyên |
| Feature Unlock | Đúng lúc feature mở, nêu lợi ích ngắn | Nối tiến trình với lựa chọn mới | Không xếp chồng 5 modal tự mở |
| State Machine | Mỗi bước có trạng thái/transition rõ | Tránh race, hỗ trợ recovery | Không để UI component tự quyết nhiều bước |
| Tutorial Recovery | Khôi phục từ receipt + state | Không kẹt vì reload/lỗi target | Không auto-grant hoặc giả WIN để “chữa” |
| Tutorial Replay | Học lại trên sandbox/bản lưu tách biệt | Không mất tài sản thật | Không ghi đè đội/deck thật |
| Cognitive Load | Mỗi câu một mục tiêu, hình ảnh ưu tiên | Phù hợp người chơi nhỏ tuổi | Không dạy toàn bộ stat và kinh tế lúc đầu |
| Player Agency | Chọn thứ tự hợp lệ, skip/defer, tự chơi sau core | Người chơi giữ quyền quyết định | Không tự mua, nâng, start, end-turn |

## Bằng chứng tham khảo và phần áp dụng

### Clash Royale — luyện tập tách khỏi tài nguyên

Supercell mô tả Training Camp/Practice với bot và không tăng/giảm tài nguyên. TaekLink có thể học cách tách luyện tập khỏi progression thật; đây không phải mô hình thay cho S01 thật của TaekLink. [Nguồn chính thức](https://support.clashroyale.com/hc/en-us/articles/49484905512219-Training-Camp-Practice-Mode).

### Pokémon TCG Pocket — cảm xúc sưu tập và vòng chơi ngắn

Apple mô tả bản Pocket có luật giản lược và trận ngắn; biên tập Google Play có trao đổi với producer về trải nghiệm sưu tập số. Định hướng áp dụng: nhân vật/thẻ xuất hiện trước, số tài nguyên là lớp phụ; việc chọn → gán → thấy tác dụng phải dễ hiểu. Không sao chép luật Pocket hoặc giả định chính xác FTUE hiện tại từ mô tả cửa hàng. [Apple](https://apps.apple.com/al/ipad/story/id1782914684), [Google Play](https://play.google.com/store/apps/editorial?hl=en-US&id=mc_games_editorialmd_pokemon_trading_card_game_pocket_launch_fcp).

### AFK Journey — vị trí đồng đội có ý nghĩa

Trang chính thức trên Google Play nêu việc phối hợp lớp nhân vật và vị trí chiến thuật. Áp dụng cho TaekLink: cho thấy Thiết Sơn xuất hiện ở hàng trước và đường địch hướng về hàng trước, thay vì chỉ giải thích vai trò bằng đoạn chữ. Nguồn không đủ để khẳng định một tutorial cụ thể đang dùng chính xác spotlight nào. [AFK Journey](https://play.google.com/store/apps/details?gl=GB&id=com.farlightgames.igame.gp).

### Phương pháp nghiên cứu đối thủ

GameRefinery có kho FTUE video chia chương để so sánh onboarding. Đây là nguồn hướng dẫn phương pháp; chưa có quyền truy cập kho đó trong tác vụ này. Không ghi nhận đã xem đầy đủ FTUE của AFK Arena, Honkai: Star Rail, Genshin, Cookie Run, Epic Seven, Summoners War hoặc RAID. Các game này là danh sách tham chiếu tiếp theo, không phải bằng chứng nghiệm thu. [GameRefinery](https://docs.gamerefinery.com/en/articles/6632053-how-is-the-ftue-of-our-competitors).

### Cân bằng forced guidance với trợ giúp đúng lúc

NN/G cảnh báo onboarding dài dễ bị bỏ qua và quên; progressive disclosure trì hoãn phần nâng cao. Đây là bằng chứng UX ứng dụng nói chung, không phải số liệu retention của game. TaekLink chỉ khóa thao tác ở core ngắn, sau đó dùng J03–06 tự chọn và gợi ý intent phù hợp. [Onboarding](https://www.nngroup.com/articles/onboarding-tutorials/), [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/).

## Chọn mode bằng câu hỏi thiết kế

```mermaid
flowchart TD
 A[Người chơi cần gì ngay lúc này?] --> B{Cần tự thực hiện thao tác cốt lõi?}
 B -->|Có, một thao tác| C[Forced Action]
 B -->|Có, nhiều lựa chọn hợp lệ| D[Guided Choice]
 B -->|Không| E{Có nhận thưởng hoặc mở khóa?}
 E -->|Thưởng| F[Reward Ceremony]
 E -->|Mở khóa| G[Feature Unlock]
 E -->|Không| H[Contextual Hint hoặc Dialogue]
 C --> I[Kiểm state/receipt trước khi chuyển]
 D --> I
```

Demonstration chỉ minh họa; không đánh dấu PRACTICED. Scripted Combat là kịch bản gameplay/encounter, không phải một kiểu tooltip. S01 được thắng ngay vòng 1; dạy khiên/hồi ở S02/S03 hoặc LAB khi người chơi chọn.

## Nhịp học và cảm xúc

Thiết kế mỗi chặng theo vòng **gợi mục tiêu → cho làm → xác nhận bằng kết quả → trả quyền điều khiển**. Một câu nói tối đa khoảng 18–25 từ là mục tiêu biên tập, không phải luật engine. Nên sửa câu trước khi thu nhỏ font. Cho chạm để hiện hết typewriter, giảm chuyển động không giảm thông tin. Không âm thanh bắt buộc.

Người chơi được biết việc vừa làm có tác dụng gì: võ sĩ vào ô, đủ 3 thẻ, NL giảm sau assignment accepted, HP giảm sau resolve, receipt thưởng đã có. Thông báo không được nói “đã nhận” trước khi domain xác nhận.

## Đo hiệu quả thay vì đo số tooltip

- GDD I02/I03 đặt mục tiêu đòn đầu ≤90 giây; core 90–150 giây ở 375×812. Đây là mục tiêu chưa đo trong audit này.
- Đo median/P90 time-to-first-action, first valid formation/deck, first accepted assignment, first resolved hit và core completion.
- Track tỉ lệ sai thao tác, target-wait/recovery, skip, defer, replay exit, abandon; phân tách first-time và replay.
- Chuẩn bị playtest 12–20 người mới theo kế hoạch GDD, có đồng ý phù hợp; đo hiểu vai trò/đọc intent bằng hành động và hỏi ngắn sau chơi.
- Không đặt countdown ép học. Không diễn giải tutorial-completed thành hiểu tất cả mechanic. Không công bố tăng retention khi chưa có nghiên cứu người chơi.
