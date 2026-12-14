# 05 — Reward Reveal & Feature Unlock

Mục tiêu: cảm giác có hai người đồng hành và kỹ năng để lên đường, không phải vừa đọc xong một bảng cấu hình. Giữ đúng receipt và dữ liệu GDD; ảnh tham chiếu chỉ định hướng trình bày, không sao chép kim cương trong hình thành thưởng J hay gem.

## Năm chặng, một màn liên tục

| Chặng | Hình ảnh | CTA/nhịp | Điều kiện |
|---|---|---|---|
| Chào mừng | Võ đường, TBot thật, rương bronze ở trung tâm ánh vàng | “Mở quà” | PROFILE/POLICY ready, bootstrap receipt sẵn sàng |
| Mở rương | Rung nhẹ, halo mở, particle thưa, SFX chest | Chạm để xem nhanh; không chặn input lâu | Chỉ presentation, không grant |
| Gặp đồng đội | H02 lớn bên trái, H01 bên phải; tên và vai trò ngắn | Có thể tiếp tục ngay khi reveal complete/skip | Asset sẵn sàng hoặc fallback an toàn |
| Kỹ năng và tài nguyên | 3 art thẻ, sau đó coin/ST/shard nhỏ hơn | Một CTA “Lập đội” | Liệt kê chính xác receipt |
| Vào đội hình | TBot nói một câu và chuyển U14 | “Đưa đồng đội vào đội nào!” | GIFT_ACK + route ready; không thêm màn trung gian |

Bootstrap reveal tổng thời gian tối đa 1,2 s theo GDD; nhịp ứng viên: chest 0–200 ms, hero 200–500 ms, card 500–850 ms, resource 850–1100 ms, CTA luôn accessible. Người dùng chạm tăng tốc sẽ đưa presentation đến trạng thái cuối, không phát lại SFX nhiều lần. Reduced motion hiển thị kết quả ngay với fade nhẹ hoặc không animation.

## Asset map được kiểm kê

| Nội dung | Asset thực | Hiển thị |
|---|---|---|
| Võ đường | `/backgrounds/dojo/BG_MAIN_DOJO.png` | Background phủ toàn frame, scrim tăng tương phản |
| TBot | `/images/chibi/goat-chatbot.png` | Mascot đề xuất tái dùng; cần duyệt vai trò game |
| Rương | `/items/CHEST_BRONZE.png` | Scale/rung/halo; chưa có xác nhận sprite rương mở riêng |
| Thiết Sơn H02 | `/character/h02_thiet_son/character.png` | Hero lớn + tên + Hộ vệ |
| Minh Phong H01 | `/character/h01_minh_phong/character.png` | Hero lớn + tên + Tấn công |
| Đá trước C01 | `/cards/C01_da_truoc.png` | Tile kỹ năng nghệ thuật |
| Thủ thế C04 | `/cards/C04_thu_the.png` | Tile kỹ năng |
| Hồi sức C05 | `/cards/C05_hoi_suc.png` | Tile kỹ năng |
| 500 G | `/items/G_COIN.png` | Icon +500, không hiển thị như mua tiền thật |
| 100 ST | `/items/ST_STAMINA.png` | Icon +100, là năng lượng khởi đầu |
| 2 mảnh | `/items/CARD_FRAGMENT.png` | Icon ×2; không thay bằng diamond |
| S01 H03/C02 | `/character/h03_thanh_van/character.png`, `/cards/C02_da_vong_cau.png` | Dùng cho lễ thưởng S01, không lẫn vào starter |

Kho `character/.../actions/` và `public/game/assets/v1/atlases/` có animation player; dùng clip manifest đã map/QA thay vì lắp chuỗi frame từ đoán tên. Image path gốc có thể dùng cho prototype, production chọn texture/crop đã tối ưu. Không sửa asset nguồn trong `public/`.

SFX có thể tái dùng cue `CHEST_OPEN`, `REWARD`, `ACHIEVEMENT` của GameAudioDirector; tên cue phải đối chiếu manifest audio. Không auto unmute, không bypass browser gesture, không dùng Mixkit. Âm thanh lỗi không chặn nhận quà.

## Thứ bậc thị giác và responsive

Hero là điểm nhấn, chest là điểm bắt đầu, card là nội dung học, tài nguyên là lớp phụ. Đề xuất hai hero trên một hàng; 3 skill tiles dưới; resource 3 cột vừa width hoặc xuống dòng khi text lớn. Không chia 8 phần thưởng thành 8 ô giống nhau.

Ở 320×500/568: giảm chest và vùng trang trí trước, giữ tên/CTA≥44px; nội dung reward có thể cuộn dọc trong scene, CTA không nằm ngoài màn không thể tới. Không cắt asset/chuỗi tên có nghĩa; giảm crop vùng trống trong ảnh bằng bước chuẩn bị asset có nguồn gốc, không bóp méo nhân vật.

Nếu viewport thay đổi do thanh địa chỉ, dùng visual viewport/dvh, giữ scroll position hợp lý. Không tự yêu cầu fullscreen để chứa lễ thưởng. 200% text: tên xuống dòng, grid đổi layout, body cuộn dọc, không overlay CTA lên item.

## Cấp phát và ACK

Phân biệt ba thứ: `RewardReceipt` (domain đã cấp), `RevealState` (UI đang trình diễn), `PresentationAck` (đã xem/đã bỏ qua). Không dùng `onAnimationEnd` để cộng tiền. Bootstrap ban đầu trong source đã có tài sản trước khi mở quà; thiết kế mới trình diễn entitlement đó, không cấp thêm 500 G.

Với server: khóa idempotency theo entitlement/receipt, verify scope/version theo GDD. Với local prototype hiện tại: giữ migration và first-clear guards, không tuyên bố chống trùng đa tab hay server ledger đã hoàn thiện. Rapid tap chỉ chuyển reveal UI một lần; refresh đọc receipt và reveal ACK, hiển thị phần chưa xem hoặc nút Lập đội, không gọi grant lần nữa.

Replay: mọi thay đổi trong sandbox, không cộng phần thưởng tập vào bản lưu thật. Copy/nhãn nhỏ cho biết đang tập; rương và kỹ năng có thể hiện bằng fixture tương ứng. Khi exit phải khôi phục cả đội, deck, tài sản, tiến trình và cờ reward thật; storage failure không được làm mất bản gốc.

## Feature unlock và thưởng sau trận

S01: receipt thắng →160G/10XP +H03/C02 → reveal ≤2 s/skip → sheet quick setup. Thêm H03 vào slot3 là tùy chọn. C02 vào deck4 được hướng dẫn và save hợp lệ; chưa save thì không tuyên bố sẵn sàng vào S02. Không phát thưởng theo nút “Xem đội & thẻ”.

Unlock có thể batch thành một ceremony, nhưng chỉ spotlight một CTA ưu tiên, còn Để sau. Không cho shop/upgrade popup tranh với F62.12. Điều kiện feature gate là nguồn thật; không hứa feature sẽ mở vào một thời gian không có trong GDD.

## Fallback và trạng thái thất bại

- Ảnh lỗi: dùng portrait/icon tương ứng đã chuẩn bị, giữ tên/số lượng; không làm biến mất item. Nếu chỉ có neutral TBot thì dùng neutral, không fake expression.
- Animation lỗi: trạng thái cuối hiển thị ngay, CTA còn dùng được.
- Receipt chưa có: báo đang xác minh; retry/pause; không hiện “đã nhận” và không render số dư dự đoán như đã cấp.
- Nhận xong nhưng route fail: giữ receipt/ACK, cho mở lại đội hình; không grant lại.
- Duplicate result/network retry: render cùng receipt, SFX dedupe theo receipt ID.

## Art cần bổ sung, không giả định đã tồn tại

Rương open/closed đồng bộ, rewardburst nhẹ, hand pointer phong cách game, TBot mood sheet và crop mobile nhất quán là backlog art. Prototype dùng rương có sẵn + CSS light/reveal; đó là mô phỏng trình diễn, không tuyên bố có bộ sprite mở rương đã hoàn thiện. `docs/game/LICENSE_REVIEW.md` xác nhận các nhóm asset nội bộ, nhưng nhóm mascot chat cần được ghi rõ vào license/brand review trước release game.
