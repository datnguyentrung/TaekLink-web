# Đánh giá trải nghiệm mobile /game

Ngày kiểm tra: 13/12/2026. Đã đăng nhập bằng tài khoản được người dùng chỉ định, qua luồng đăng nhập giao diện; không lưu mật khẩu/token vào báo cáo.

Đã chụp **63 ảnh trong phiên tiếp tục** ở 375×812, đối chiếu 320×500 và 430×800; thêm 1 ảnh lỗi đăng nhập từ lần trước. Ảnh là viewport thực, không sửa giao diện để chụp và không ép state ẩn. Gallery: [index.html](index.html). Danh mục: [capture-manifest.json](capture-manifest.json).

## Kết luận

Hình ảnh Võ đường, bản đồ ải và đối thủ đã có bản sắc, dễ nhận biết hơn giao diện danh sách thuần. Luồng quiz, chọn thẻ, gán chỉ huy, khóa lượt, skip, 2×, pause/resume, thắng và thua đều đã thao tác trực tiếp. Tuy vậy chưa đạt mobile UX gate: dock đè sheet; compact battle cắt mất đội; thông điệp thưởng/kết quả mâu thuẫn; nút điều hướng có vòng lặp; dữ liệu local reset khi reload.

P1 trong báo cáo là mức ưu tiên sửa của audit UX, không phải giai đoạn P1 nội dung trong GDD. Không có điểm nghiệm thu chính thức, không tuyên bố đạt G5/G-ART trên thiết bị thật.

## Các vấn đề cần sửa trước

| Ưu tiên | Phát hiện trực tiếp | Bằng chứng | Hướng sửa |
|---|---|---|---|
| P1 | Dock nằm trên nội dung bottom sheet đội hình | 12, 13, 58 | Portal sheet trên dock, body scroll, safe area, focus management |
| P1 | Arena compact 320×500 không thấy đủ đội và địch | 54 | Tính scale/position toàn đội từ chiều cao thực; không chỉ cắt viewport canvas |
| P1 | Kết quả thắng +16 G nhưng ví 500→676 G | 51, 52 | Receipt theo battleId; chống cấp terminal nhiều lần; tách first clear/replay |
| P1 | Thua Boss 0 ST vẫn hiện hoàn 50% ST và +16 G cũ | 55 | Refund/reward dựa vào kết quả trận hiện tại; xóa reward banner cũ |
| P1 | Friendly vẫn hiển thị ba sao vàng | 59, 60 | Render theo difficulty; không dùng sao chuẩn cho Friendly |
| P1 | Xem giới hạn thời gian không mở nội dung mới; Back có thể kẹt | 35, 38 | Tách U44 thực, kiểm self-navigation và lịch sử |
| P1 | Reload làm mất thay đổi quiz/nâng đồng hành trong phiên | So sánh 08/16 với snapshot sau reload | Khôi phục state qua backend, receipt/idempotency; không hứa lưu an toàn khi chưa persist |
| P1 | Nâng đồng hành trừ 140 G ngay, không hiện giá trước | 15, 16 | Giá + mức tăng + cap rõ trước hành động; confirmation phù hợp |
| P1 | Menu Võ đường chồng lấn ở compact | 56 | Breakpoint compact dùng drawer/grid thay menu dọc cạnh avatar |
| P2 | Vùng chạm HUD/arena nhỏ hơn 44px | Đo DOM 36px G/J, 40px settings, 34px pause/speed, 32px reroll | Tăng hit area, không cần tăng icon tương ứng |

## Phạm vi và giới hạn

- Dùng skill game-ui-ux-designer và senior-frontend; căn cứ portrait 320–430px, tap target ≥44px và GDD V6 D/E.
- Tài khoản đi thẳng U04 sau đăng nhập; không gặp U01–U03 bằng đường UI sẵn có. Không giả lập dữ liệu để tạo ảnh onboarding.
- Camera đang OFF: đã kiểm fallback quiz, chưa mở camera hoặc thay consent; U08/U09 chưa có kết quả detector thực.
- U19 không có detail page độc lập trong luồng đã thấy; ảnh 20 là lỗi nâng thẻ ngay trên kho, không phải bằng chứng hoàn thiện U19.
- U22/U23 cùng nhóm EquipmentScreen; ảnh 61 là đã sở hữu, ảnh 62 chỉ thể hiện nút nâng, chưa nâng. U24 đột phá chưa kiểm tra vì nâng nhiều lần đã bị auto-review chặn.
- U32 reconnect, U36 xác nhận mua, U37 mở rương, U47 báo cáo chưa có trạng thái riêng được trải nghiệm. Các ID trong tên ảnh là nhóm tham chiếu GDD, không được tính thành 48 màn độc lập đã đạt.
- Tháp mới kiểm trạng thái khóa; Boss kiểm D3 tháng 12 và kết quả thua, chưa đánh giá 12 Boss hoặc cân bằng.
- Đã kiểm một lượt Tab trong sheet và đọc DOM/console của browser. Chưa kiểm screen reader, zoom 200%, reduced-motion toàn bộ timeline, FPS/RAM/nhiệt hoặc điện thoại iOS/Android thật. Console được đọc ở thời điểm arena sau tải không có error/warn; không suy rộng cho toàn phiên.
- Không sửa source code/gameplay/assets nguồn; chỉ thêm ảnh và báo cáo trong public/.temp. Chưa chạy lại build/test vì đây là kiểm tra UI hiện hành, không có thay đổi mã.
- Phiên trải nghiệm có hoàn thành quiz, nâng Minh Phong một lần, chơi ải 1–3, Boss D3 và mua một Võ phục Trắng bằng xu ảo. Sau reload giữa phiên đã thấy số liệu quay về ban đầu. Trạng thái cuối chỉ là số hiển thị local, không khẳng định lưu server.

## Vị trí mã cần xem khi sửa

Các line này là mã hiện tại lúc đọc sau lượt browser, chưa sửa:

- src/features/game/ui/GameBottomSheet.tsx:14 — dialog không portal, thiếu focus vào khi mở/trap/restore/Escape; nút đóng 36px → dùng Dialog hệ thống hoặc portal có quản lý focus.
- src/features/game/app/GameLayout.tsx:68 — main tạo stacking context z-10 trong khi dock là sibling → sheet con không vượt được dock chỉ bằng tăng z-index nội bộ.
- src/features/game/app/GameLayout.tsx:61 — lastRewardBanner render toàn cục và không có thời hạn → chuyển sang toast/receipt theo hành động.
- src/features/game/app/GameApp.tsx:96 — U43/U44 dùng cùng mode SETTINGS → tạo màn budget thực.
- src/features/game/state/useGameStore.ts:231 — điều hướng giữ reward banner cũ → clear theo ngữ cảnh và kiểm nav history.
- src/features/game/state/useGameStore.ts:648 — finishPresentationDrain có mutation thưởng nhưng chưa có terminal-reward guard tại local flow → chặn xử lý lặp theo battleId/receipt.
- src/features/game/screens/BattleScreens.tsx:399 — màn kết quả dùng lastRewardBanner và refund copy chung → dùng dữ liệu reward/refund/difficulty riêng của trận.
- src/features/game/rendering/PixiBattleArena.ts:90 — height min 160; src/features/game/rendering/PixiBattleArena.ts:307 — vị trí theo phần trăm → phối hợp scale actor/HUD theo chiều cao khả dụng.
- src/features/game/screens/CampaignEconomyAdminScreens.tsx:430 — điều hướng nút giới hạn đến alias U44 → thay bằng budget view có used/remaining.
- src/features/game/screens/CampaignEconomyAdminScreens.tsx:423 — nút quality tier 36px; cùng file :229/:245 nút shop 40px → tăng touch target 44px.

## Nhận xét theo từng ảnh

Mỗi ảnh dưới đây đã được mở/quan sát trong quá trình thao tác. Ảnh 49 chỉ là chuyển tiếp resize; ảnh 62 là trạng thái chưa thực hiện nâng, không gắn nhãn thành công.

### 00. Đăng nhập: lỗi API ở lần trước — Tham chiếu

[Ảnh 00-login-api-error-375x812.jpg](00-login-api-error-375x812.jpg)

Thông báo lỗi có đường thoát rõ; ảnh thuộc lần thử trước khi đăng nhập lại thành công. Không dùng để kết luận backend hiện vẫn lỗi.

### 01. Võ đường — P2

[Ảnh 01-U04-vo-duong-375x812.jpg](01-U04-vo-duong-375x812.jpg)

Mỹ thuật võ đường và CTA Chiến đấu có trọng tâm. Chữ menu, số ST và nhãn nhân vật nhỏ; avatar đứng giữa nhiều khoảng trống. Tăng cỡ chữ và vùng chạm HUD lên 44px.

### 02. Nhiệm vụ ngày — P2

[Ảnh 02-U05-nhiem-vu-375x812.jpg](02-U05-nhiem-vu-375x812.jpg)

Sáu nhóm và mốc thưởng dễ quét. Các nút Thực hiện có cùng tên truy cập; rương chỉ biểu diễn thưởng G, chưa giải thích hết vật phẩm. Gắn tên nhiệm vụ vào accessible name và bổ sung chi tiết mốc.

### 03. Chi tiết nhiệm vụ vận động — P2

[Ảnh 03-U06-chi-tiet-nhiem-vu-375x812.jpg](03-U06-chi-tiet-nhiem-vu-375x812.jpg)

Mục tiêu và hai lựa chọn rõ. Thiếu hướng dẫn tư thế, điều kiện được phép tập và ví dụ trực quan; phần lớn màn hình trống. Dùng khoảng trống cho hướng dẫn an toàn ngắn và minh họa.

### 04. Camera đang tắt — P2

[Ảnh 04-U07-camera-dang-tat-375x812.jpg](04-U07-camera-dang-tat-375x812.jpg)

Không mở camera và có quiz thay thế là đúng hướng. Copy lộ Gate G4/P0, khó hiểu với học viên. Đổi thành lời giải thích thân thiện; thông tin kỹ thuật chỉ dành cho quản trị.

### 05. Quiz chưa trả lời — P1

[Ảnh 05-U10-quiz-chua-tra-loi-375x812.jpg](05-U10-quiz-chua-tra-loi-375x812.jpg)

Câu hỏi và lựa chọn đọc được. Nút Nộp bài vẫn hoạt động khi chưa chọn gì; câu hỏi cùng một concept lặp lại. Cần nhắc số câu chưa trả lời, đưa CTA vào vùng dễ thấy và cải thiện lựa chọn câu.

### 06. Quiz: nộp trắng, không đạt — P1

[Ảnh 06-U11-quiz-khong-dat-chua-chon-375x812.jpg](06-U11-quiz-khong-dat-chua-chon-375x812.jpg)

Có giải thích từng câu và cách quay về. Hệ thống chấm 0 ngay thay vì báo bài chưa trả lời; dễ gây cảm giác thất bại không cần thiết. Hiện cảnh báo chưa hoàn tất trước khi nộp.

### 07. Quiz đã chọn đáp án — P2

[Ảnh 07-U10-quiz-da-chon-375x812.jpg](07-U10-quiz-da-chon-375x812.jpg)

Viền vàng thể hiện lựa chọn, CTA nộp ở cuối. Trang tự cuộn khi chọn câu cuối khiến tiêu đề bị cắt ở ảnh này; các lựa chọn chưa có trạng thái radio/pressed trong snapshot. Bổ sung ngữ nghĩa chọn một đáp án.

### 08. Quiz đạt — P2

[Ảnh 08-U11-quiz-dat-375x812.jpg](08-U11-quiz-dat-375x812.jpg)

Phản hồi tích cực, giải thích và tổng thưởng xuất hiện. Chưa tách 30 G nhiệm vụ và 20 G mốc; banner +50 G tồn tại qua nhiều màn sau đó. Tạo receipt thưởng có nguồn và thời hạn hiển thị.

### 09. Hồ sơ chỉ huy — P2

[Ảnh 09-U12-ho-so-chi-huy-375x812.jpg](09-U12-ho-so-chi-huy-375x812.jpg)

Sáu trục đều ghi Chưa đánh giá, tránh bịa năng lực. Radar và chữ nhãn nhỏ, tương phản thị giác thấp trên nền cảnh. Tách rõ baseline chiến đấu khỏi biểu đồ năng lực thật và tăng nền đặc cho vùng dữ liệu.

### 10. Lịch sử đánh giá trống — P2

[Ảnh 10-U13-lich-su-danh-gia-trong-375x812.jpg](10-U13-lich-su-danh-gia-trong-375x812.jpg)

Empty state giải thích chưa có phép đo. Thiếu hướng dẫn bước tiếp theo hoặc thời điểm cập nhật, không cần thúc ép kiểm tra. Thêm cách xem quy trình xác nhận của HLV.

### 11. Đội hình 4 người — P2

[Ảnh 11-U14-doi-hinh-375x812.jpg](11-U14-doi-hinh-375x812.jpg)

Hai hàng và vai trò phân biệt bằng tên, nhãn và màu. Nhân vật nhỏ, nhiều khoảng trống giữa đội và CTA; thanh màu không có giá trị giải thích. Nâng kích thước nhân vật và làm rõ ý nghĩa chỉ báo.

### 12. Bottom sheet đổi vị trí võ sĩ — P1

[Ảnh 12-U14-chon-vi-tri-doi-hinh-375x812.jpg](12-U14-chon-vi-tri-doi-hinh-375x812.jpg)

Có đổi vị trí, nội tại và thay thế. Dock dưới đè lên phần cuối bottom sheet, che thao tác Nâng cấp. Render sheet qua portal trên dock, khóa tương tác nền và tính safe area.

### 13. Bottom sheet quy tắc đội hình — P1

[Ảnh 13-U14-thong-tin-doi-hinh-375x812.jpg](13-U14-thong-tin-doi-hinh-375x812.jpg)

Nội dung hướng dẫn phù hợp. Dock che phần lớn các dòng quy tắc, khiến nội dung không thể đọc ở vị trí ban đầu. Sửa stacking context và giới hạn chiều cao/scroll bên trong sheet.

### 14. Danh sách đồng hành — P2

[Ảnh 14-U15-dong-hanh-375x812.jpg](14-U15-dong-hanh-375x812.jpg)

Có lọc sở hữu và giá chiêu mộ. Thẻ khóa quá trong suốt trên nền sáng, chữ và trạng thái khó đọc. Dùng nền card đặc hơn; ghi rõ điều kiện ải thay vì chỉ Khóa và giá.

### 15. Chi tiết đồng hành — P1

[Ảnh 15-U16-chi-tiet-dong-hanh-375x812.jpg](15-U16-chi-tiet-dong-hanh-375x812.jpg)

Ảnh, vai trò, HP/DEF/SPD và nội tại rõ. Nút Nâng cấp không cho biết giá, mức tăng hoặc cap trước khi bấm. Hiển thị chi phí cùng so sánh trước/sau trước hành động tiêu xu.

### 16. Nâng đồng hành ngay sau một chạm — P1

[Ảnh 16-U16-nang-cap-ngay-khong-hien-gia-375x812.jpg](16-U16-nang-cap-ngay-khong-hien-gia-375x812.jpg)

Minh Phong chuyển Lv.1 sang Lv.2 ngay; kiểm tra HUD sau đó cho thấy 550 G còn 410 G. Không có giá/confirmation trước thao tác. Cần hiển thị 140 G và hiệu quả nâng trước khi người dùng quyết định.

### 17. Chiêu mộ chưa mở khóa — P1

[Ảnh 17-U17-chieu-mo-bi-khoa-375x812.jpg](17-U17-chieu-mo-bi-khoa-375x812.jpg)

Có ghi mở sau ải 5 và giá 1500 G. Nút vàng vẫn trông sẵn sàng dù thiếu điều kiện; không thấy số dư tại sheet. Hiện điều kiện riêng, số dư và trạng thái khóa ngay trước CTA.

### 18. Chiêu mộ không đủ điều kiện — P2

[Ảnh 18-U17-chieu-mo-khong-du-dieu-kien-375x812.jpg](18-U17-chieu-mo-khong-du-dieu-kien-375x812.jpg)

Có banner lỗi, không chuyển sang sở hữu. Lỗi gộp thiếu G và chưa mở khóa thành một câu chung, xa nút thao tác. Hiện cả hai điều kiện tại card và chỉ rõ điều kiện chưa đạt.

### 19. Kho thẻ — P1

[Ảnh 19-U18-kho-the-375x812.jpg](19-U18-kho-the-375x812.jpg)

Icon và NL giúp nhận biết nhanh. Chưa có mô tả hiệu ứng/chi tiết thẻ, không có lọc; nút nâng không hiện giá và mảnh. Cần xem chi tiết trước hành động và phân biệt rõ thẻ chưa sở hữu.

### 20. Nâng thẻ thiếu mảnh — P2

[Ảnh 20-U19-nang-the-thieu-manh-375x812.jpg](20-U19-nang-the-thieu-manh-375x812.jpg)

Thông báo cho biết cần 180 G và 2 mảnh. Thông tin chi phí chỉ xuất hiện sau khi thử thất bại; không có số dư mảnh ngay đây. Đưa chi phí và số đang có lên nút hoặc panel chi tiết.

### 21. Xây bộ bài — P1

[Ảnh 21-U20-xay-dung-bo-bai-375x812.jpg](21-U20-xay-dung-bo-bai-375x812.jpg)

Đếm 12/12 và lựa chọn viền rõ. Tên thẻ bị cắt trong lưới ba cột; thiếu tổng số T/P/H và giải thích hiệu ứng. Ưu tiên hai cột hoặc card chi tiết, thêm checklist điều kiện deck.

### 22. Bộ bài thiếu một thẻ — P2

[Ảnh 22-U20-bo-bai-khong-hop-le-375x812.jpg](22-U20-bo-bai-khong-hop-le-375x812.jpg)

Có báo 11/12 và lỗi cụ thể khi lưu. Có thể biết thiếu trước khi lưu, nhưng chưa được hướng dẫn ngay cạnh CTA. Thêm trạng thái kiểm tra live và xác nhận lưu thành công thay vì tái hiện thưởng cũ.

### 23. Danh mục trang bị — P1

[Ảnh 23-U21-trang-bi-375x812.jpg](23-U21-trang-bi-375x812.jpg)

Icon trang bị có nhận diện. Tất cả đều +4.0% mà chưa nêu tăng HP/ATK/DEF/SPD nào; tên bộ KH/BV khó hiểu. Bổ sung stat, tên bộ, slot đang mặc và yêu cầu mở khóa.

### 24. Mua trang bị trước khi mở khóa — P2

[Ảnh 24-U21-trang-bi-chua-mo-khoa-375x812.jpg](24-U21-trang-bi-chua-mo-khoa-375x812.jpg)

Không mua được và có lỗi. Màn vẫn hiện nút 300 G sáng mà không báo cần vượt ải 3. Hiển thị khóa và điều kiện ở từng món, không đợi người dùng bấm thử.

### 25. Cửa hàng — P1

[Ảnh 25-U35-cua-hang-375x812.jpg](25-U35-cua-hang-375x812.jpg)

Có công khai không dùng tiền thật và giới hạn mua. Danh sách thuần chữ, thiếu icon, ví và inventory; vật phẩm không có nút chưa giải thích thao tác nhận. Thêm receipt mua, số dư và điều kiện rõ từng SKU.

### 26. Dùng bình khi ST đầy — P2

[Ảnh 26-U35-binh-st-vuot-gioi-han-375x812.jpg](26-U35-binh-st-vuot-gioi-han-375x812.jpg)

Từ chối vượt cap và thông báo rõ. Người dùng phải cuộn xuống đáy mới gặp bình, không thấy số lượng sở hữu hay ST hiện tại tại đó. Thêm inventory count và 100/100 ST ngay vùng dùng bình.

### 27. Hộp thư trống — P2

[Ảnh 27-U45-hop-thu-trong-375x812.jpg](27-U45-hop-thu-trong-375x812.jpg)

Có chữ Hộp thư trống. Thiếu minh họa nhỏ, giải thích thư thưởng đến từ đâu và CTA quay về; banner thưởng cũ làm empty state mâu thuẫn. Thiết kế empty state đầy đủ.

### 28. Thử thách tuần — P1

[Ảnh 28-U42-thu-thach-tuan-375x812.jpg](28-U42-thu-thach-tuan-375x812.jpg)

Bốn luật và phí 10 ST được nêu. Dùng Shield, NL, random và W1-W4; chưa thấy lịch hiệu lực, thưởng hay điều kiện tham gia. Chuyển copy sang tiếng Việt và nêu eligibility trước CTA.

### 29. Boss tháng — P1

[Ảnh 29-U38-boss-thang-375x812.jpg](29-U38-boss-thang-375x812.jpg)

Boss, tháng và ba độ khó rõ. Sau tài khoản mới ải 0 vẫn thấy nút khiêu chiến; chưa có điều kiện mở, lượt còn lại, thưởng hoặc entitlement. Cần thể hiện khóa/gate và điều kiện theo GDD.

### 30. Boss D3 được chọn — P1

[Ảnh 30-U38-boss-do-kho-D3-375x812.jpg](30-U38-boss-do-kho-D3-375x812.jpg)

Viền vàng cho biết chọn Khó. Không có số liệu khác biệt, điều kiện hay trạng thái nghiệm thu độ khó. Chỉ hiển thị mode đã đạt gate; cung cấp mô tả mức thử thách và phần thưởng trước khi vào.

### 31. Thành tựu — P2

[Ảnh 31-U39-thanh-tuu-375x812.jpg](31-U39-thanh-tuu-375x812.jpg)

Có điều kiện và phần thưởng. Mã A01, concept, PASS, protocol là ngôn ngữ kỹ thuật; trạng thái chưa đạt bị giảm opacity khiến khó đọc. Dùng tên thành tựu và progress x/y, giữ chữ đủ rõ.

### 32. Bảng xếp hạng chưa tham gia — P2

[Ảnh 32-U40-xep-hang-chua-tham-gia-375x812.jpg](32-U40-xep-hang-chua-tham-gia-375x812.jpg)

Nêu rõ không công khai năng lực thật, đang ẩn danh. Thiếu danh sách hoặc empty/loading/error state và bước tham gia hợp lệ. Làm rõ quyền chọn tham gia và các điều kiện phụ huynh.

### 33. Tháp chưa mở khóa — P2

[Ảnh 33-U41-leo-thap-bi-khoa-375x812.jpg](33-U41-leo-thap-bi-khoa-375x812.jpg)

Có điều kiện ải 30 và nút disabled rõ. HP và mã chiến thuật chiếm nhiều chỗ, chưa có CTA đi chiến dịch. Gộp locked state với preview ngắn và nút tiếp tục hành trình.

### 34. Cài đặt và trợ năng — P2

[Ảnh 34-U43-cai-dat-375x812.jpg](34-U43-cai-dat-375x812.jpg)

Có mute, giảm chuyển động và quality tier. HIGH/NORMAL/LOW/STATIC chưa có lời giải thích; nút tier 36px dưới mức 44px của skill. Đổi nhãn dễ hiểu và cung cấp hướng dẫn chọn.

### 35. Xem giới hạn thời gian — P1

[Ảnh 35-U44-gioi-han-thoi-gian-375x812.jpg](35-U44-gioi-han-thoi-gian-375x812.jpg)

Bấm Xem giới hạn thời gian chơi nhưng vẫn hiển thị nguyên màn Cài đặt. Không có used/remaining, lịch reset hay policy riêng. Xây màn giới hạn thực thay vì alias SETTINGS.

### 36. Bảng phụ huynh — P1

[Ảnh 36-U46-phu-huynh-375x812.jpg](36-U46-phu-huynh-375x812.jpg)

Có tắt game/camera và các giới hạn 20/30 phút. Chưa có điều chỉnh thời lượng, thời gian đã dùng hay xác nhận lưu. Trong lượt review không thay consent hoặc policy; cần kiểm phân quyền riêng bằng test phù hợp.

### 37. Quản trị hệ thống — P2

[Ảnh 37-U48-quan-tri-375x812.jpg](37-U48-quan-tri-375x812.jpg)

Feature flags xuất hiện rõ. Nhãn camelCase và metadata kỹ thuật chỉ phù hợp admin; đây chưa phải quy trình draft/review/publish có audit. Không thay flag trong review; không kết luận tài khoản này thiếu quyền khi chưa xác minh role.

### 38. Quay lại bị kẹt ở cài đặt — P1

[Ảnh 38-U43-quay-lai-bi-ket-375x812.jpg](38-U43-quay-lai-bi-ket-375x812.jpg)

Sau chuỗi Settings → U44 → Parent → Back → Admin → Back, bấm Back vẫn ở Settings. Phải reload để thoát. Loại self-navigation U44/Settings và kiểm nav history theo screen thực.

### 39. Bản đồ ba chương — P2

[Ảnh 39-U25-ban-do-chien-dich-375x812.jpg](39-U25-ban-do-chien-dich-375x812.jpg)

Có tổng sao và điều kiện chương khóa. Cảnh bên trong map gần như đen, đường chấm dài chiếm phần lớn diện tích. Dùng thumbnail chương rõ hơn, nhấn mạnh chương hiện tại và rút khoảng cách.

### 40. Bản đồ 10 ải Đồi Gió — P1

[Ảnh 40-U26-danh-sach-ai-375x812.jpg](40-U26-danh-sach-ai-375x812.jpg)

Đường đi và boss cuối có cá tính, ải 1 sáng nổi bật. Dưới các ải khóa vẫn thấy biểu tượng sao vàng trông như đã đạt, trong khi DOM là sao rỗng. Sửa font/icon để sao rỗng và đã nhận khác nhau rõ ràng; tăng tương phản tên ải.

### 41. Chuẩn bị chiến đấu — P2

[Ảnh 41-U27-chuan-bi-chien-dau-375x812.jpg](41-U27-chuan-bi-chien-dau-375x812.jpg)

Đối thủ lớn, chỉ số, phí ST và CTA tốt. Gợi ý Dùng thẻ tấn công còn chung; thiếu preview đội/deck và giải thích 1-3 sao. Thêm liên kết đổi đội/bộ bài, không đổi chỉ số để vừa giao diện.

### 42. Chuẩn bị chiến đấu 320×500 — P2

[Ảnh 42-U27-chuan-bi-chien-dau-320x500.jpg](42-U27-chuan-bi-chien-dau-320x500.jpg)

Không tràn ngang, CTA vẫn nằm trong viewport; ảnh đối thủ và panel khá sát. Đây là một bố cục compact tương đối tốt. Kiểm thêm zoom và safe area trên thiết bị thật trước nghiệm thu.

### 43. Trận đấu đang tải — P2

[Ảnh 43-U28-chien-dau-luot-dau-375x812.jpg](43-U28-chien-dau-luot-dau-375x812.jpg)

Có thông báo đang tải và khóa nút tấn công khi arena chưa sẵn sàng. Vùng trống lớn chưa có tiến độ hoặc retry nếu lỗi. Cần skeleton/progress, timeout và fallback có đường thoát.

### 44. Trận 4v1 sau tải — P1

[Ảnh 44-U28-dau-truong-sau-tai-375x812.jpg](44-U28-dau-truong-sau-tai-375x812.jpg)

Đủ bốn võ sĩ và địch, thẻ/CTA đặt gần ngón cái. HP bar nằm xa nhân vật hoặc trên đầu sai khoảng cách, nhãn chân dung bị cắt; thiếu đọc hiệu ứng thẻ. Đồng bộ anchor HUD theo sprite/trim và mở panel thông tin thẻ.

### 45. Chọn thẻ để gán — P2

[Ảnh 45-U29-chon-the-gan-vo-si-375x812.jpg](45-U29-chon-the-gan-vo-si-375x812.jpg)

Viền vàng làm nổi thẻ và các võ sĩ hợp lệ. Lời Chọn gán bị cắt; cùng vàng cho nhiều trạng thái làm hướng dẫn chưa rõ. Thêm một dòng Chọn võ sĩ dùng thẻ và chỉ báo hợp lệ/không hợp lệ.

### 46. Thẻ đã gán cho chỉ huy — P1

[Ảnh 46-U29-da-gan-the-chi-huy-375x812.jpg](46-U29-da-gan-the-chi-huy-375x812.jpg)

NL giảm 3 xuống 2 và xuất hiện dấu tick. Nhãn C02 là ID kỹ thuật, thẻ bị mờ nhưng chưa chỉ rõ cách bỏ gán. Hiện tên/icon thẻ trên võ sĩ cùng thao tác hủy minh bạch.

### 47. Đang diễn hoạt chiến đấu — P2

[Ảnh 47-U30-dang-dien-hoat-chien-dau-375x812.jpg](47-U30-dang-dien-hoat-chien-dau-375x812.jpg)

Có Đang diễn biến, vô hiệu input và nút Bỏ qua. Ảnh là thời điểm đầu timeline, không kết luận chuyển động bị lỗi chỉ từ frame này. Cần kiểm HP từng hit và trạng thái cuối bằng replay tự động.

### 48. Tạm dừng trận — P1

[Ảnh 48-U31-tam-dung-tran-375x812.jpg](48-U31-tam-dung-tran-375x812.jpg)

Hai hành động tiếp tục/rời trận phân biệt tốt. Copy cam kết lưu an toàn nhưng reload ở phiên trước đã reset dữ liệu local; cần giới hạn cam kết đúng persistence. Nên giữ bối cảnh đấu trường làm nền và xác nhận trước rời trận.

### 49. Ảnh chuyển tiếp ngay sau resize — Tham chiếu

[Ảnh 49-U28-chuyen-tiep-ngay-sau-resize-320x500.jpg](49-U28-chuyen-tiep-ngay-sau-resize-320x500.jpg)

Ảnh chụp sát thời điểm đổi viewport có vùng trắng và kích thước chuyển tiếp. Không dùng ảnh này để kết luận lỗi layout ổn định; dùng ảnh 54, đã chờ một lượt quan sát và đo canvas.

### 50. Chiến đấu tốc độ 2× — P2

[Ảnh 50-U28-toc-do-2x-375x812.jpg](50-U28-toc-do-2x-375x812.jpg)

Nút tốc độ thể hiện 2× và vẫn thao tác được. Nút pause/speed/reroll đo được 34/34/32px, dưới chuẩn mobile 44px. Tăng vùng chạm, giữ hình vẽ gọn bên trong.

### 51. Chiến thắng ải 1 — P1

[Ảnh 51-U33-chien-thang-375x812.jpg](51-U33-chien-thang-375x812.jpg)

Kết quả và đường quay về rõ. Hiện +16 G nhưng ví sau trận tăng từ 500 lên 676; đây là lệch reward receipt, cần kiểm xử lý terminal lặp. Thiếu breakdown first-clear/XP/unlock, không nên dùng banner toàn cục làm receipt trận.

### 52. Võ đường sau thắng — P1

[Ảnh 52-U04-vo-duong-sau-chien-thang-375x812.jpg](52-U04-vo-duong-sau-chien-thang-375x812.jpg)

Ải tiếp theo cập nhật 2 và ST 90 đúng luồng. Ví 676 xác nhận số tăng khác +16 G trên kết quả; còn 20 phút không thay trong phiên đã thao tác nhiều màn. Đối soát receipt và budget theo server.

### 53. Trận Boss D3 — P1

[Ảnh 53-U28-chien-dau-boss-D3-375x812.jpg](53-U28-chien-dau-boss-D3-375x812.jpg)

Boss có sprite riêng và HP 7150. Scene vẫn là sân Đồi Gió thay vì bối cảnh Boss, banner +16 G của trận trước còn hiện; cần scene theo mode và không mang reward cũ vào battle.

### 54. Trận Boss 320×500 ổn định — P1

[Ảnh 54-U28-boss-compact-320x500.jpg](54-U28-boss-compact-320x500.jpg)

Đo viewport 320×500, canvas 320×160. Chỉ thấy một phần Thiết Sơn; chỉ huy/đồng hành và Boss nằm ngoài vùng arena hiển thị. Phải scale/reflow toàn đội theo chiều cao khả dụng, không chỉ cắt canvas.

### 55. Thua Boss — P1

[Ảnh 55-U34-ket-qua-thua-boss-375x812.jpg](55-U34-ket-qua-thua-boss-375x812.jpg)

Copy không ép tập thêm là phù hợp. Màn lại hiện +16 G cũ và nói hoàn 50% ST dù Boss vào với 0 ST. Dùng receipt theo battleId/mode/outcome, chỉ hiện refund thực và có CTA sửa đội hình.

### 56. Võ đường 320×500 — P1

[Ảnh 56-U04-vo-duong-320x500.jpg](56-U04-vo-duong-320x500.jpg)

Không tràn ngang và CTA chính còn thấy. Menu dọc hai bên xung đột với hàng Kho thẻ/Bộ bài/Trang bị/Cửa hàng; vùng avatar quá chật. Chuyển menu phụ thành drawer/grid ở compact breakpoint.

### 57. Võ đường 430×800 — P2

[Ảnh 57-U04-vo-duong-430x800.jpg](57-U04-vo-duong-430x800.jpg)

Bố cục rộng cân đối hơn, các nhóm menu và CTA tách rõ. Chữ phụ vẫn nhỏ so với nền cầu kỳ; nên có type scale theo nhóm thông tin, không tăng số chức năng chỉ vì thêm bề ngang.

### 58. Bottom sheet: bàn phím và dock — P1

[Ảnh 58-U14-hop-thoai-focus-va-nav-375x812.jpg](58-U14-hop-thoai-focus-va-nav-375x812.jpg)

DOM có role dialog, aria-modal và nút đóng; Tab đầu đến được nút đóng với focus nhìn thấy. Khi mở, focus ban đầu còn ở trigger; dock che nội dung. Cần đưa focus vào dialog khi mở, trap/restore focus, Escape và portal. Chưa chứng minh trap bằng một lần Tab.

### 59. Chế độ Trợ giúp — P2

[Ảnh 59-U27-che-do-tro-giup-375x812.jpg](59-U27-che-do-tro-giup-375x812.jpg)

Được chọn chủ động và số HP/ATK preview thay đổi. Chưa giải thích rõ chế độ không cấp sao chuẩn/xếp hạng. Giữ nguyên công thức GDD, bổ sung lời giải thích trước khi vào trận.

### 60. Kết quả thắng Trợ giúp — P1

[Ảnh 60-U33-chien-thang-tro-giup-375x812.jpg](60-U33-chien-thang-tro-giup-375x812.jpg)

Màn Trợ giúp vẫn vẽ ba sao vàng. Đây là thông điệp trái quy tắc không sao chuẩn, dù cần kiểm storage để biết có ghi sao hay không. Ẩn sao kết quả Friendly và ghi rõ phần thưởng first-clear.

### 61. Trang bị đã sở hữu sau ải 3 — P1

[Ảnh 61-U22-trang-bi-da-so-huu-375x812.jpg](61-U22-trang-bi-da-so-huu-375x812.jpg)

Mua được Võ phục Trắng 300 G, card có Mặc/Nâng và Lv.1. Chưa có receipt mua, ví tại màn này, so sánh chỉ số hoặc giá nâng; nút Mặc/Nâng nhỏ. Tách trạng thái sở hữu/đang mặc và preview nâng đầy đủ.

### 62. Nút nâng trang bị: chưa thực hiện — Chưa kiểm tra

[Ảnh 62-U23-nang-trang-bi-chua-thuc-hien-375x812.jpg](62-U23-nang-trang-bi-chua-thuc-hien-375x812.jpg)

Ảnh ghi trạng thái hiện tại với nút Nâng; không phải kết quả upgrade. Bộ duyệt tự động chặn chuỗi nâng nhiều lần vì tiêu xu/đổi tiến trình. Không thử đột phá hoặc vượt chặn; cần chấp thuận riêng trước phần kiểm thử này.

### 63. Võ đường cuối phiên — P2

[Ảnh 63-U04-trang-thai-cuoi-kiem-thu-375x812.jpg](63-U04-trang-thai-cuoi-kiem-thu-375x812.jpg)

Quan sát cuối: đã vượt ải 3, gợi ý ải 4, 761 G, 70 ST, 10/100 nhiệm vụ. Đây là số trên UI của phiên local, không khẳng định dữ liệu đã lưu server. Banner +18 G vẫn còn.
