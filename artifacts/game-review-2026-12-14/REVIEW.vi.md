# Trải nghiệm TaekLink Game: đầu game đến ải 15

Ngày kiểm thử: 14/12/2026. Web đang chạy tại localhost:5173; đăng nhập thật bằng tài khoản người dùng cung cấp. Viewport chính **393×783**, mobile/touch emulation bằng Chromium/Playwright. Đây là đánh giá trên trình duyệt máy tính giả lập mobile, chưa phải đo trên điện thoại thật.

**Nhận xét chính:** vòng lặp nhận thẻ → xếp đội → đánh ải → nhận thưởng đã chơi được và có mục tiêu tiến triển. Phần thưởng sau boss khá hấp dẫn. Điểm yếu lớn nhất là dữ liệu game vẫn chạy local, và các bước chuẩn bị đội/bài đang ngắt trải nghiệm quá nhiều. Cần sửa tính đúng đắn của lưu tiến độ, vật phẩm và thời lượng trước khi dùng bản này để kết luận về cân bằng kinh tế.

## Đã thực sự chơi những gì

| Luồng | Kết quả |
|---|---|
| Đăng nhập, chọn Chỉ huy, nhận quà, xếp đội, chọn 3 thẻ | Hoàn thành bằng UI |
| Chiến dịch chuẩn ải 1–15 | Thắng toàn bộ; ải 1–14 đạt 3 sao, ải 15 đạt 2 sao |
| Boss chương 1 Phong Long | Thắng vòng 7; nhận 800 G, 4 mảnh và Liên hoàn cước |
| Boss tháng 12 Thiên Phượng, Dễ | Thắng vòng 10; nhận 300 G và 5 mảnh |
| Nâng Đá trước | Lv.1→2: 180 G +2 mảnh; Lv.2→3: 360 G +4 mảnh; chi tiết cuối hiển thị 134,4% ATK |
| Chiêu mộ Lam Vũ | Sau ải 6 có 1.530 G; mua giá 1.500 G, còn 30 G; tự đưa vào đội |
| Nâng Lam Vũ | Lv.1→2 giá 140 G; xem bảng chỉ số trước/sau |
| Quiz kiến thức phổ thông | Đúng 3/3, nhận tiến độ nhiệm vụ |
| Cửa hàng và bình thể lực | Mua bình vừa 300 G; dùng +30 ST; phát hiện dùng +50 ST khi chưa có bình lớn |
| Tạm dừng, xác nhận rời trận | Hoạt động qua UI; trận kiểm tra bổ sung đã rời an toàn |
| Offline, reload, phiên trình duyệt sạch | Có kết quả và giới hạn mô tả bên dưới |

Từ chương 2, đã dùng nút +50 ST để xác nhận lỗi tồn kho rồi tiếp tục khảo sát. Vì thế **ải 11–15 chỉ dùng để nhận xét combat/UI, không chứng minh tiến độ kinh tế tự nhiên**. Không sửa tài nguyên bằng store/API nội bộ để vượt ải. Có dùng Skip animation trong phần chơi ẩn để đi qua nhiều lượt; đây không phải phép đo thời gian chơi của người mới.

Theo yêu cầu xem trực tiếp, sau điểm dừng an toàn đã mở **phiên Chromium hiển thị riêng**, xác nhận `innerWidth=393`, `innerHeight=783`, nạp checkpoint game của phiên kiểm thử trước vào local storage của phiên mới. Đây là chuyển checkpoint phục vụ quan sát, **không phải bằng chứng đồng bộ backend**. Web/backend đang chạy được giữ nguyên.

## Các vấn đề cần ưu tiên

| Mức | Quan sát và ảnh hưởng | Đề xuất cụ thể |
|---|---|---|
| P0 | **Tiến độ chưa theo tài khoản.** Cùng tài khoản, phiên sạch lại hiện Chào mừng sau khi phiên trước đã qua ải 15. Game dùng `local-profile-1`, `student-1` và khóa local storage chung. | Nạp/lưu profile từ backend theo tenant/học viên. Đưa thưởng, tiền, nâng cấp và giao dịch vào ledger phía server; kiểm thử cùng tài khoản trên hai trình duyệt. |
| P0 | **Bình thể lực không cần tồn kho.** Chưa nhận bình lớn nhưng bấm +50 ST vẫn tăng 20→70. Mua bình vừa trừ 300 G nhưng không có tồn kho được ghi nhận trong action local. | Mua phải ghi vật phẩm; dùng phải kiểm và trừ đúng một bình trong cùng giao dịch với cộng ST. Giữ nguyên giá, lượng ST và giới hạn GDD. Kiểm cả double tap, retry và vượt cap. |
| P0 | **Thời lượng hiển thị không phản ánh phiên chơi.** Hub vẫn ghi “Còn 20 phút chơi” sau nhiều trận. Store khởi tạo hai bộ đếm bằng 0; phiên quan sát không gọi heartbeat lease. | Nối lease/heartbeat và thời lượng server theo GDD; reload không reset hạn mức; hết hạn xử lý sau lượt resolve theo luật. Không coi dòng hiện tại là thời gian còn lại đã được thực thi. |
| P1 | **Ngắt mạch liên tục để thêm thẻ.** Ải 3 yêu cầu ≥5, ải 4 ≥6, ải 6 ≥8, boss 10 ≥10. Lưu bài xong thường phải tự quay lại. Đổi đội hình còn làm mất đường quay về chuẩn bị trận do đi vào tab cấp cao. | Giữ nguyên quy tắc deck, nhưng báo mốc tiếp theo ngay khi nhận thưởng; mở chỉnh sửa với ngữ cảnh trận; nút “Lưu & trở lại Ải X”. |
| P1 | **Trước boss đầu tiên có hai chốt cùng lúc:** bổ sung deck và thiếu ST. Quà 100 ST, qua 9 ải còn 10, boss cần 20. Chỉ hiện lỗi “Cần 20 ST”. | Hiển thị ST đang có/cần và nguồn bổ sung hợp lệ ngay trong chuẩn bị trận, kèm nút đi đến nguồn rồi quay về đúng boss. Thông báo thời gian hồi theo GDD khi tính năng đã nối thật. Không tự đổi mức ST hoặc giá để giải quyết UX. |
| P1 | **Nâng tướng thiếu độ tin cậy.** Lam Vũ Lv.2 vẫn hiện HP560/DEF35/SPD72 ở đầu sheet, trong khi phần nâng kế tiếp dùng 596/37/74. Không hiện ATK. | Dùng cùng một nguồn tính chỉ số hiện tại/preview/combat. Hiện ATK và so sánh tướng đang ở ô đội hình. Sau mua thêm CTA “Đưa vào đội” để chọn ô thay thế. |
| P1 | **Hint chưa theo tình huống.** Ải 2 nhắc dùng Thủ thế khi tay bài mở đầu không có; Phong Long có lúc nói đang tích lực trong khi ý định hiện tại là đánh thường. | Hint dựa trên intent thật, tay bài, NL, cooldown và võ sĩ hợp lệ. Nếu thiếu thẻ, giải thích lựa chọn khả dụng thay vì yêu cầu thao tác không làm được. |
| P1 | **Thời điểm phá nhịp chưa rõ.** UI hiện ngưỡng HP cả ở vòng tích lực, nhưng engine chỉ kiểm ngắt bằng sát thương ở vòng tung đòn (`isPendingRelease`). Dồn sát thương sớm dễ bị người chơi tưởng là lỗi khi boss vẫn tung chiêu vòng sau. | Ghi rõ “Gây đủ X sát thương HP trong lượt tung chiêu để ngắt”; phân biệt lượt chuẩn bị và lượt có thể ngắt. Hiện kết quả “Đã ngắt” hoặc lượng còn thiếu sau lượt, giữ nguyên luật combat. |
| P1 | **Gán thẻ có lỗi quá chung:** “Không thể gán thẻ cho võ sĩ này.” Các nút vẫn ghi “Chạm gán”. | Chỉ highlight người dùng/mục tiêu hợp lệ; giải thích cụ thể sai vai trò, sai hàng, đã hành động hay cần chọn mục tiêu. |
| P1 | **Nhãn chức năng trong combat bị cắt.** Ở 393px tên Thanh Vân có scrollWidth49/clientWidth44; ở 320px nhiều tên/trạng thái chỉ còn 26px. Không có thanh cuộn ngang nhưng nội dung bị ellipsis. | Grid responsive hoặc tên xuống dòng; trạng thái dùng dòng riêng. Không chỉ dùng overflow hidden để che. Kiểm tên kỹ năng dài và nhãn hủy gán. |
| P1 | **Nút nhỏ trên mobile.** Nút Đóng hint đo khoảng 25,7×17,5px; nút hướng dẫn trong source có min-height32. | Vùng chạm tối thiểu 44×44; icon có thể nhỏ nhưng vùng nhận chạm phải đủ và không chồng nút kế bên. |
| P2 | **Hướng dẫn và thông báo chồng sự chú ý.** Nhắc ẩn thanh địa chỉ che lựa chọn lúc đầu; spotlight có ảnh nằm ở vùng trống; về hub gặp nhiều thông báo unlock kế tiếp nhau. | Nhắc thanh trình duyệt gọn, có thể bỏ; đo target sau layout ổn định; gộp tối đa một thông báo unlock mỗi lần về hub, các mục còn lại dùng badge. |
| P2 | **Lộ mã nội bộ và nhãn khó hiểu.** F62.xx, C13, J03/J04; Kho thẻ luôn ghi “Bộ bài (12)” dù đang dùng 4/5/6 thẻ. | Giữ mã cho debug; người chơi thấy tên kỹ năng, “Bộ bài · 4 thẻ” và khoảng min–max hiện tại. |
| P2 | **Bộ gợi ý chưa giúp thử quà mới.** Sau khi nhận Liên hoàn cước, bấm bộ gợi ý ở chương 2 vẫn để thẻ này chưa chọn. | Cho preview thay đổi và lý do gợi ý; thêm lựa chọn “Thử kỹ năng mới”, vẫn đảm bảo NL/quota/deck hợp lệ. Không tự thay bộ đã lưu mà thiếu xác nhận. |

## Nhịp đầu game và giữa game

Điểm nên giữ: nhân vật và đấu trường dễ nhận diện; NL và chi phí thẻ nhìn khá rõ ở 393×783; thao tác chọn thẻ rồi chọn võ sĩ học được trong trận đầu; intent tích lực/sơ hở là nền tảng tốt; kết quả thắng và phần thưởng boss có giá trị rõ. Sheet thẻ có mô tả hiệu ứng, hồi chiêu, preview nâng cấp và cách kiếm mảnh; các bộ lọc xuống dòng thay vì vuốt ngang.

**Cảm giác mạnh lên chưa đủ gắn với quyết định của người chơi.** Trong lượt thử này, đội chủ yếu Lv.1, Lam Vũ Lv.2, một thẻ Lv.3 vẫn thắng đến ải 14 với 3 sao, dù nhiều lượt dùng chưa hết NL hoặc chưa khai thác đúng cơ chế. Đây là một lượt chơi có RNG, không phải nghiên cứu cân bằng. Ưu tiên làm rõ “vì sao thắng”: sau lượt cho thấy khiên chặn bao nhiêu, hồi được bao nhiêu, có ngắt tích lực không; sau trận tóm tắt đóng góp của tướng/thẻ mới. Chỉ xem xét thay số liệu sau nhiều seed/policy và phê duyệt GDD.

Ở ải 15 mất 11 vòng và còn 2 sao, game bắt đầu tạo lý do cải thiện đội. Nên dùng kết quả này để dẫn đến một hành động cụ thể: xem nâng kỹ năng đang dùng, thay tướng phù hợp hoặc xem lại intent. Tránh đưa người chơi về hub với quá nhiều tính năng ngang hàng.

Luồng mong muốn, giữ nguyên công thức và giá: nhận thưởng → thấy công dụng thẻ/tướng mới → một thao tác cập nhật đội/bài → trở lại đúng ải → thấy tác dụng trong trận → nhận gợi ý theo kết quả thật.

## Responsive và kết nối

Đã lưu **93 lần chụp/đo DOM**, gồm **28 trường hợp responsive**. Đã kiểm 393×783, 320×500, 375×812, 430×800 cho Kho thẻ, sheet nhiều đòn, thẻ chưa sở hữu, màn nâng thành công, battle và pause. Có kiểm CSS zoom125% ở 393px và mô phỏng tăng toàn bộ font lên150% cho battle; chưa thay thế kiểm pinch zoom/font scaling trên điện thoại thật.

Các nhóm Kho thẻ/sheet/pause không phát hiện phần tử block có `scrollWidth > clientWidth +1` trong các lần đo responsive đã lưu. Battle có các nhãn chức năng bị cắt ở 393/375/320px, nặng hơn khi tăng chữ/zoom; vì thế **chưa đạt yêu cầu không che mất nội dung chức năng**, dù không thấy vùng buộc vuốt ngang. Ảnh 320×500 còn cho thấy đấu trường bị thu vùng nhìn theo chiều dọc và nút khóa lượt nằm dưới màn đầu tiên; cần kiểm/thiết kế lại phần phân bổ chiều cao.

Không có JavaScript pageerror trong phiên chính. Hai lỗi tài nguyên offline phát sinh khi chủ động cắt mạng, không phải lỗi mạng tự nhiên. WebGL/GPU warnings trên headless không đủ để kết luận hiệu năng điện thoại. Chưa đo FPS/p95 trên thiết bị thật, audio, camera và toàn bộ nội dung cuối game.

Đăng nhập và GET account trả200 từ backend. Không thấy request game API hay socket battle; socket quan sát được là HMR của Vite. Cắt mạng rồi khóa một lượt vẫn resolve; reload khôi phục đúng vòng2/HP1767 trong cùng local storage. Kết quả này xác nhận khả năng lưu cục bộ, **không chứng minh reconnect/replay/lease từ server hoạt động**. Chưa thể nghiệm thu dedupe seq, gap recovery, hai tab tranh quyền ghi hay giao dịch server idempotent cho đường chơi hiện tại.

Trong phiên hiển thị, đánh lại Thiên Phượng mức Dễ thắng vòng8. Ví vẫn giữ2.470 G/7 mảnh, màn kết quả không cấp lại thưởng đầu kỳ. Kiểm tra phát lại này không phát hiện nhân đôi thưởng. [Ảnh kết quả trực tiếp](visible-boss-result.png), [trace](visible-boss-result.json).

## Thứ tự làm tiếp

1. Sửa lưu tiến độ theo tài khoản, tồn kho bình, giao dịch và thời lượng; nối đường chơi thật với API/WS.
2. Giữ ngữ cảnh trận khi sửa đội/bài; hiển thị chỉ số hiện tại đúng; thêm “Đưa vào đội” sau mua và đường bổ sung ST quay về boss.
3. Sửa hint theo trạng thái thật, vùng chạm và nhãn combat xuống dòng; gộp unlock, bỏ mã kỹ thuật khỏi copy.
4. Kiểm thử lại bằng tài khoản mới trên mobile thật; đo luồng đến boss đầu, số lần rời chuẩn bị trận, thao tác lỗi, tỷ lệ bỏ ở chốt deck/ST và mức hiểu intent. Sau đó mới cân nhắc cân bằng số liệu.

## Bằng chứng

- [Boss chương 1 ở 393×783](48-boss-round1.png)
- [Thắng Phong Long](49-chapter-boss-result.png)
- [Thắng boss tháng](52-monthly-boss-result.png)
- [Mua Lam Vũ](34-hero-buy-ready.png), [sau mua](35-hero-recruited.png), [sau nâng](53-hero-upgrade.png)
- [Nâng thẻ đã hoàn tất animation](54-card-upgrade-settled.png)
- [Chốt thể lực trước boss](44-stamina-gate.png), [dùng bình lớn chưa có](55-unowned-potion-used.png)
- [Cùng tài khoản trong phiên sạch](60-same-account-fresh-context.png)
- [Kết quả ải15](midgame-stage15.png)
- [Battle320×500](viewport-battle-320.png), [sheet nhiều đòn393×783](viewport-multihit-393.png)
- [Log mạng/console/overflow](telemetry.json), [checkpoint game không chứa thông tin đăng nhập](game-checkpoint.json)
- [Video phiên kiểm thử chính](video/page@4bc0e9d3f59fffed97470984bf264974.webm)

Các thay đổi của lượt đánh giá chỉ nằm trong thư mục artifacts này. Không sửa source gameplay, công thức, giá hoặc các thay đổi đang có sẵn của người dùng. Skill websocket-engineer không có trong các thư mục skill đã tìm; đánh giá kết nối dựa trên quan sát mạng và đối chiếu source. Dùng Playwright Node có sẵn vì Python Playwright không được cài.
