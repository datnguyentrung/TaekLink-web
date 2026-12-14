# 02 — Quy chuẩn UX và hình ảnh Tutorial

Áp dụng GDD V6.2 và giới hạn portrait mobile. Đây là chuẩn thiết kế mới; các kích thước là token đề xuất cần kiểm tra bằng mockup và playtest, không thay chỉ số gameplay.

## Thứ bậc thông tin

Mắt người chơi phải gặp **target sáng → bàn tay → câu TBot → lối thoát nhỏ**. Thông tin kỹ thuật, step ID, version và eventRef chỉ ở debug. Các step trong JSON là dữ liệu tác giả; nội dung hiển thị cho trẻ phải nói bằng tên võ sĩ/thẻ và hành động.

Palette kế thừa võ đường fantasy đang có: nền đen xanh, panel xanh mực, viền vàng, emerald cho kết quả đúng. Không mang giao diện form/dashboard vào màn quà. Tái dùng Inter/system đang có trước khi bổ sung font mới.

| Tầng token | Đề xuất | Công dụng |
|---|---|---|
| Primitive | ink `#07151d`, panel `#102631`, gold `#f4d178`, cream `#fff2cc`, success `#6de3b4` | Màu nền tảng |
| Semantic | `--guide-scrim`, `--guide-focus`, `--guide-dialogue-bg`, `--guide-text` | Ý nghĩa tutorial |
| Component | `--spotlight-pad:6px`, `--dialogue-gap:12px`, `--hand-size:40px`, `--guide-safe-gap:12px` | Điều chỉnh riêng |

Body mobile 14–16 CSS px, tiêu đề hội thoại 14–16, reward heading 24–30 khi còn chỗ. Touch target ít nhất 44×44, CTA nhận quà/lưu đội 48 trở lên. Nội dung dài xuống dòng; cột dùng `minmax(0,1fr)` và `min-width:0`; không thu nhỏ cả game để vừa màn hình.

## Tám mode và quyền tương tác

| Mode | Overlay và tương tác | Kết thúc |
|---|---|---|
| A Forced Action | Scrim, target riêng, hand; chỉ target + pause/skip/exit được phép | Predicate nghiệp vụ đúng |
| B Guided Choice | Nhiều target hợp lệ; không ép thứ tự không cần thiết | Tập lựa chọn hợp lệ đạt điều kiện |
| C Contextual Hint | Bubble nhỏ, không khóa, dismissible | Seen/dismiss; không suy thành mastery |
| D Dialogue & Story | TBot + câu ngắn; chạm hiện hết chữ rồi tiếp nếu cần | Story ACK, không giao dịch tự động |
| E Demonstration | Ghost action/arrow/preview, tách khỏi state thật | DEMO_DONE, không PRACTICED |
| F Reward Ceremony | Full scene hoặc modal; asset thật, không ledger UI | Receipt đã có + presentation ACK |
| G Feature Unlock | Một lợi ích, một CTA và Để sau | Unlock seen/ACK; chưa mở thì không dẫn vào |
| H Scripted Combat | Kịch bản tình huống + A/B khi cần | Battle event/predicate; không auto WIN |

Forced guidance chỉ dùng khi người chơi chọn học. Pause/skip/back có đường thoát theo GDD; khi LOSS S01 hoặc parent policy chặn, mở lối thoát, không phủ lớp khóa vô thời hạn.

## Spotlight không chỉ là khung viền

Scrim phủ game và dock; chỉ target thực được nhìn xuyên. Ưu tiên SVG mask cho đa vùng, rounded rect/circle/path theo định nghĩa. Không đổi opacity cả ancestor chứa target rồi cố “làm sáng lại” child. Không nhân bản target thành một nút giả trên overlay.

Điều kiện hiển thị: target đang connected, có diện tích, style visible, giao với vùng nhìn được, không bị lớp khác che, route/predicate đúng. Khi thiếu target, không render khung mặc định, không dùng tọa độ lần trước. Hand và mask đều `pointer-events:none`; guard xử lý sự kiện ở lớp điều phối, không dựa vào mask để khóa click.

Vị trí hand ưu tiên góc dưới ngoài target; ripple bám điểm tap thật. Padding là phần sáng trang trí, **không tự mở rộng vùng được phép click** sang nút hàng xóm. Với nhiều target, từng target đều có semantics; không lấy bounding rectangle chung bao hết vùng không hợp lệ ở giữa.

## Dialogue bám target

Placement order khai báo theo step: dưới → trên → trái → phải, nhưng solver phải chọn dựa không gian thực. Ràng buộc: không che target, không ra khỏi visual viewport/safe area, không chồng dock, không che CTA/hand và không tạo cuộn ngang.

Thuật toán: đo target + dialogue → tạo candidates → loại giao target/vùng cấm → chọn candidate gần nhất → flip/shift → giảm chiều rộng nhưng giữ font → nếu vẫn không vừa, đưa target vào vùng nhìn được và đo lại. Trên màn thấp/200% text có thể dùng dialogue body cuộn dọc và controls cố định, không cắt nút thoát.

Mũi nhọn hướng vào cạnh target thật. Sau scroll/resize/modal animation/layout change, mask, arrow, hand và dialogue dùng cùng measurement frame. Không đợi interval 300 ms để sửa vị trí lệch. Chuỗi font và asset loading cũng là layout changes.

## Bàn tay và chuyển động

| Gesture | Minh họa | Cách xác nhận |
|---|---|---|
| Tap | Nhấn/nhả + ripple nhẹ | Accepted domain action |
| Double tap | Hai nhịp, chỉ khi tính năng thật cần | Event double action, không suy từ animation |
| Hold | Vòng tiến độ trong lúc giữ | Hold event đúng ngưỡng của chức năng |
| Drag | Highlight nguồn + đích, đường đi mờ | Drop accepted vào đúng target |
| Swipe | Mũi tên đường đi trong vùng được cuộn | State/index hợp lệ |
| Point/pulse | Một dấu nhấn nhẹ | Thường chỉ contextual seen |

Core hiện tại dùng tap là chính; drag/hold/swipe là năng lực thiết kế cho các tutorial sau, không buộc triển khai tất cả trong phase đầu. Chu kỳ hand mục tiêu 1,0–1,4 giây, không flash nhanh; reduced motion dùng hand tĩnh và viền rõ. Không làm sáng toàn màn nhiều lần. Success pulse 180–300 ms; độ dài cần validate trên máy thấp.

## TBot dùng asset thật

Asset có thể dùng ngay cho bản mẫu: `public/images/chibi/goat-chatbot.png`, `goat-3.png`, `chibi-2.png`, `avatar-chatbot.png`. Đã xem contact sheet; đây là mascot từ khu vực chat của dự án, **đề xuất tái sử dụng làm TBot game, cần art/brand xác nhận**, không tự tuyên bố đủ bộ expression hoặc license riêng cho game.

| Ý nghĩa | Tạm dùng | Cần bổ sung/duyệt |
|---|---|---|
| Chào mừng, giải thích | goat-chatbot, neutral dialogue crop | Crop/viền game |
| Vui vẻ, cổ vũ, chúc mừng | chibi-2 (pose vui), chuyển động nhẹ | Pose victory/cheer chính thức |
| Suy nghĩ, chỉ dẫn | goat-3 hoặc pose neutral | Thinking/pointing chính thức |
| Cảnh báo, bất ngờ | Neutral + icon/copy rõ | Warning/surprised expression riêng |

Không gán nhãn pose giả thành art đã có. Mọi mood có fallback neutral; không quay lại vòng tròn chữ “TBot”. Avatar nhỏ 48–64px phù hợp bubble; full mascot chỉ trong welcome/reward. Lời nói một ý, không lồng công thức, không viết tắt nội bộ.

## Khóa tương tác và accessibility

Guard phải chặn pointer/click/key/focus và action không hợp lệ, đồng thời cho phép target thật và controls thoát. Không đặt toàn bộ game `inert` rồi hy vọng target con vẫn tương tác: tính inert đi theo ancestor. Chỉ inert các nhánh không chứa target được phép, hoặc áp guard/focus policy phù hợp.

Modal cần nền không tương tác và quản lý focus. Đây là yêu cầu của mẫu modal WAI-ARIA, không phải chỉ thêm `aria-modal=true`. Hướng dẫn spotlight có target nằm ngoài bubble cần mô hình focus scope bao target + controls, không giả làm dialog chỉ chứa lời thoại. [W3C APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

Focus target bằng bàn phím, Enter/Space làm đúng action; Tab không đi vào dock bị khóa. Announce lời mới một lần; không đọc lại mỗi lần ResizeObserver cập nhật. Back/Escape đi theo pause/skip hợp lệ; không chặn browser controls hoặc native fullscreen exit. Screen reader phải nhận được tên, tác dụng và trạng thái target mà không cần thấy hand.

## Replay và lớp overlay

Badge “Đang tập lại” + nút thoát ở góc, nằm ngoài flow. Không thêm banner cao làm thay đổi sân/đội hình. Badge không che anchor và phải được đưa vào obstacle list của solver. Trong mode forced, lối thoát vẫn có thể chạm bằng target 44px; không dùng nút bé chỉ vì gọi nó là badge.

Layer policy đề xuất: scene < HUD/dock < active sheet < guide dim/spotlight < guide dialogue/controls. Nếu dùng native top-layer dialog, guide host phải nằm trong cùng top layer phù hợp; z-index lớn ở body không thể vượt mọi native dialog. Toast bình thường không được che guide CTA. Không khôi phục gợi ý vuốt thanh địa chỉ/thông báo fullscreen đã được người dùng yêu cầu xóa.
