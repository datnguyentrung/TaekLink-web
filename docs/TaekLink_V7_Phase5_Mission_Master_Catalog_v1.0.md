# TaekLink V7 — Mission Master Catalog & Student Progression Design v1.0

**Phạm vi:** Phase 5.1 (đặc tả nghiệp vụ cho Phase 5), tổng hợp 6 đợt khảo sát 128 câu. **Trạng thái:** baseline nghiệp vụ; chưa nghiệm thu thuật toán, định mức, kinh tế hoặc production. **Ngày:** 16/12/2026.

## 0. Cách sử dụng đặc tả

- **[CHỐT]**: lựa chọn trực tiếp của chủ sản phẩm; giữ nguyên trừ khi một yêu cầu mới hơn thay thế.
- **[ĐỀ XUẤT]**: quyết định thiết kế để hòa giải, triển khai hoặc lấp chỗ trống; cần được duyệt trước khi phát hành.
- **[KIỂM CHỨNG]**: cần kết quả Motion Lab, HLV, test thiết bị, kiểm thử cân bằng hoặc audit source.
- Các ID, tên nhiệm vụ, trọng số, tham số, công thức và API logic dưới đây là đề xuất, không phải danh mục đã được seed hoặc endpoint đã tồn tại. Không tự sửa các migration lịch sử, số dư, hồ sơ thể chất chính thức hay gameplay đã nghiệm thu.
- Không dùng điểm nhiệm vụ trong game để khẳng định sức khỏe hoặc năng lực thể chất thật. Bài kiểm tra năng lực chính thức là quy trình riêng, không phát sinh tự động từ lượt chơi.

## 1. Tóm tắt sản phẩm

[CHỐT] Ít động tác nền tảng, nhiều cách chơi; AI Camera đặt thẳng chính diện, chấm realtime. Không yêu cầu quay ngang hoặc upload video. Không mở rộng kỹ thuật xoay người, tấn pháp, bài quyền, chống đẩy, plank, gập bụng; không có nhiệm vụ khởi động/giãn cơ riêng (vẫn có thể hướng dẫn an toàn trước/sau tập). Không thiết kế nhiệm vụ giữ chân, ép dẻo hoặc thăng bằng riêng. Không có chuỗi nhiều loại động tác trong một nhiệm vụ vận động; một loại động tác có thể nhận tín hiệu trái/phải lặp hoặc ngẫu nhiên.

[CHỐT] Ưu tiên chân: **chạy rút gối → rút gối cao từng chân → hất chân cao → đá vẩy chân qua gối**. Đấm mục tiêu ảo là nhánh kỹ thuật song song. Squat, bật nhảy hai chân, Jumping Jack, bước chân nhanh được chọn nhưng thấp hơn về ưu tiên (P2 đề xuất).

Luồng: Motion/Quiz/Attendance/Game evidence → Mission Engine → xác minh → Reward Ledger → 6 chỉ số tích lũy và phong độ → combat snapshot của Võ Đạo Tháp. Không thay đổi simulation giữa trận.

## 2. Nhóm và cơ cấu nhiệm vụ

| ID nhóm đề xuất | Tên | Xác minh | Phạm vi |
|---|---|---|---|
| FITNESS | Thể lực | AI Camera | Rút gối, squat, bật nhảy, jumping jack, bước chân nhanh |
| TECHNIQUE | Kỹ thuật & Phản xạ | AI Camera | Hất chân, đá vẩy, đấm mục tiêu; tín hiệu dùng chung với thể lực |
| TKD_KNOWLEDGE | Kiến thức Taekwondo & Võ đạo | Quiz | Thuật ngữ/tên kỹ thuật, luật đối kháng/quyền, lễ nghi, an toàn, tác phong, tình huống |
| CENTER_KNOWLEDGE | Kiến thức trung tâm | Quiz | Lịch sử/tên/thông tin trung tâm, HLV, nội quy |
| ATTENDANCE | Chuyên cần | HLV xác nhận trong game | Đi tập và được xác nhận hợp lệ |
| GAME | Thử thách Võ Đạo Tháp | Backend game | Checkpoint, hoàn thành leo tháp, tham gia/đánh bại Boss |

[CHỐT] 5 bài tiêu chuẩn: 3 vận động + 2 kiến thức. Thêm 2 bài vận động nâng cao tự chọn, xuất hiện ngay, mức cao hơn vừa phải, thưởng 1,5–2 lần, chỉ một lượt có thưởng mỗi bài. Chuyên cần hiển thị riêng hàng ngày. Thưởng mốc 2/5, 3/5, 5/5 chỉ tính các bài tiêu chuẩn khác nhau hoàn thành lần đầu; không thêm thưởng mốc nâng cao. Không bắt buộc làm hết. 1 đổi/ngày ngẫu nhiên cùng nhóm. Ngày/tuần/tháng/thành tích dài hạn.

[ĐỀ XUẤT] Hai bài kiến thức mặc định một Taekwondo và một trung tâm; random trong từng pool hợp lệ, danh sách chung theo ngày/tenant. Không giao bài chưa mở khóa độ khó/không được phép tập; giữ cùng template và định mức cho người đủ điều kiện, cho học viên khác lựa chọn bài an toàn tương đương hoặc bỏ qua không phạt. Câu 77C mới hơn: không xếp game vào 5 bài tiêu chuẩn, giữ game là thử thách riêng/tuần/tháng (tối đa 1 bài game ngày nếu sau này bật slot riêng). Chuyên cần là slot riêng, không tính 5 hoặc 7. Ngày không có lịch tập: đề xuất N/A hoặc nghỉ, không yêu cầu tập thêm để giữ phong độ; câu 123 chưa chốt.

## 3. Motion Engine Catalog

| ID | Động tác | Ưu tiên | Đặc trưng quan sát đề xuất (không phải chuẩn đã duyệt) |
|---|---|---|---|
| HIGH_KNEE_RUN | Chạy rút gối | P0, chân #1 | Đỉnh đầu gối tương đối hông, chu kỳ từng chân, nhịp/luân phiên, biên độ |
| HIGH_KNEE_RAISE | Rút gối cao từng chân | P0, chân #2 | Nâng từng gối, ngưỡng tương đối cơ thể, reset, bên chân |
| HIGH_LEG_SWING | Hất chân cao | P1, chân #3 | Mốc cổ chân/bàn chân tương đối cơ thể; hướng lên/xuống, chân thực hiện |
| LEG_FLICK | Đá vẩy qua gối | P1, chân #4 | Quỹ đạo cổ chân và mốc gối phù hợp động tác mẫu; không tự định nghĩa kỹ thuật khi chưa xem video |
| PUNCH_TARGET | Đấm mục tiêu ảo | P0 song song (đề xuất) | Vị trí bàn tay/cổ tay, chuyển động đấm hướng mục tiêu, đúng tay, ngưỡng tin cậy |
| SQUAT | Squat cơ bản | P2 | Biên độ hông/gối quan sát từ chính diện; không khẳng định độ sâu/góc 3D nếu không quan sát được |
| TWO_FOOT_JUMP | Bật nhảy hai chân | P2 | Dịch chuyển thân/hai chân, chu kỳ tiếp đất, không nhầm rung camera |
| JUMPING_JACK | Bật nhảy dang tay chân | P2 | Pha mở/đóng tay chân, đồng bộ, chu kỳ |
| FAST_STEPS | Bước chân nhanh | P2 | Chuyển động chân luân phiên, nhịp, phân biệt jitter |

9 biến thể động tác; hai rút gối có thể chia sẻ core, tức 8 họ motion engine. Virtual Target Engine là lớp gameplay dùng chung, không phải mô hình pose riêng. Không suy ra lực đấm/đá hay tốc độ phản xạ thần kinh từ một webcam. Chỉ phát hành động tác và tổ hợp đã qua xác minh chính diện.

## 4. Challenge Mode Catalog

| ID | Luật | Kết thúc/đạt | Metric |
|---|---|---|---|
| REP | Số lượt hợp lệ | Đủ N, trong giới hạn phiên | validCount |
| TIME | Time Attack | Đủ N trong T; hoặc ghi điểm trong T với ngưỡng đạt | validCount, elapsed |
| SURVIVAL | Tín hiệu tuần tự; hết giờ hoặc bắt đầu trước tín hiệu là miss | Miss thứ 3 kết thúc; đạt N trước đó hoặc đạt ngưỡng điểm trong thời lượng giới hạn | hits, misses |
| SPEED_UP | Cửa sổ tín hiệu ngắn dần tới sàn an toàn | Đạt mục tiêu, hết giờ hoặc miss cap nếu cấu hình | hits, response latency |
| COMBO | Lượt đúng liên tiếp | Đạt chuỗi N; lỗi theo luật reset combo | maxCombo |
| RHYTHM | Tín hiệu âm thanh/nhịp | Đủ lượt đúng cửa sổ nhịp | onBeatCount |
| RANDOM_REFLEX | Tín hiệu bất ngờ, trái/phải có thể lặp | Đủ N hit trong giới hạn | signal-to-hit latency |
| PRECISION | Mục tiêu vùng/độ cao phù hợp, đúng bên/loại | Đủ N lượt hợp lệ | hit rate, quality |

[CHỐT] Sai tay/chân hoặc không đạt vùng không được cộng điểm, chưa tính miss ngay nếu còn thời gian; miss khi hết hạn hoặc thực hiện trước tín hiệu. Không trừ nhiều lần cho cùng một target (đề xuất). Đo thời gian từ tín hiệu đến đạt mục tiêu, không gọi là thời gian phản xạ sinh lý. Mỗi mục tiêu tối đa một hit; re-arm kỹ thuật để không đếm giữ nguyên tư thế, không thêm yêu cầu thu tay/chân chuẩn võ thuật ngoài câu 52C. Tín hiệu ngẫu nhiên nằm trong vùng đã hiệu chuẩn theo cơ thể (đề xuất kỹ thuật). Một động tác trong mỗi phiên; không trộn đấm và đá trong cùng thử thách. Cho phép tín hiệu âm thanh/hình ảnh hoặc nhịp tự chọn.

Mỗi mode dùng schema chung: targetCount N, maxDuration T, cueWindow, interCueDelay, cadence, missLimit, comboTarget, targetZone, sidePolicy, validityProfile, trackingPolicy, cooldown/rest, algorithmVersion. Mỗi mode có whitelist motion tương thích; không nhân tất cả tổ hợp một cách máy móc. Mức Dễ/Trung bình/Khó khác nhau theo số lượt, thời gian, vùng mục tiêu và tốc độ tín hiệu; mở khóa theo hoàn thành mức trước (CHỐT). 15–30 giây là thời lượng thông thường được chọn, không phải yêu cầu áp dụng cho mọi bài hoặc học viên. Mức nâng cao mỗi ngày là biến thể cao hơn vừa phải, không cần enum độ khó thứ tư (đề xuất).

## 5. Mission Master Catalog — các mẫu nhiệm vụ đề xuất

Các bảng dưới là danh mục seed templates cụ thể, không phải ngưỡng đã xác nhận. Mỗi mẫu hỗ trợ 3 profile độ khó nếu phù hợp, nhưng chỉ phát hành từng profile đã kiểm chứng. N/T/W/Z là số lượt, thời gian, cửa sổ tín hiệu và vùng mục tiêu do HLV và Motion Lab xác nhận. STR = Sức mạnh, END = Sức bền, SPD = Tốc độ, REF = Phản xạ, ACC = Chính xác, INT = Trí tuệ. Stat mapping là đề xuất, không là đo lường thể chất.

### 5.1. Thể lực

| Mission ID | Tên | Motion | Mode | Điều kiện đạt cấu hình | Điểm chính/phụ đề xuất |
|---|---|---|---|---|---|
| FIT-01 | Chạy rút gối cơ bản | HIGH_KNEE_RUN | REP | N lượt hợp lệ từng chân | END |
| FIT-02 | Đôi chân siêu tốc | HIGH_KNEE_RUN | TIME | N trong T | SPD/END |
| FIT-03 | Giữ nhịp chạy | HIGH_KNEE_RUN | RHYTHM | N lượt đúng nhịp | END/SPD |
| FIT-04 | Chạy không lỡ nhịp | HIGH_KNEE_RUN | SURVIVAL | N hit, chưa đủ 3 miss | END/REF |
| FIT-05 | Tăng tốc từng nhịp | HIGH_KNEE_RUN | SPEED_UP | N hit qua các mức nhịp | SPD |
| FIT-06 | Gối đúng mốc | HIGH_KNEE_RUN | PRECISION | N đỉnh gối đạt Z | ACC/END |
| FIT-07 | Chuỗi chạy hoàn hảo | HIGH_KNEE_RUN | COMBO | N lượt đúng liên tiếp | ACC/SPD |
| FIT-08 | Rút gối cao cơ bản | HIGH_KNEE_RAISE | REP | N lượt hợp lệ | STR |
| FIT-09 | Rút gối nhanh | HIGH_KNEE_RAISE | TIME | N trong T | SPD |
| FIT-10 | Trái hay phải? | HIGH_KNEE_RAISE | RANDOM_REFLEX | N tín hiệu đúng bên | REF/ACC |
| FIT-11 | Rút gối liên hoàn | HIGH_KNEE_RAISE | COMBO | N hit liên tiếp | ACC/REF |
| FIT-12 | Gối thần tốc | HIGH_KNEE_RAISE | SPEED_UP | N hit qua các cửa sổ W | SPD/REF |
| FIT-13 | Rút gối sinh tồn | HIGH_KNEE_RAISE | SURVIVAL | N hit trước miss thứ 3 | REF |
| FIT-14 | Gối chạm mốc | HIGH_KNEE_RAISE | PRECISION | N lượt đạt Z | ACC/STR |
| FIT-15 | Squat cơ bản | SQUAT | REP | N chu kỳ hợp lệ | STR |
| FIT-16 | Squat theo nhịp | SQUAT | RHYTHM | N chu kỳ đúng nhịp, không ép tốc độ | STR/END |
| FIT-17 | Bật nhảy cơ bản | TWO_FOOT_JUMP | REP | N chu kỳ hợp lệ | STR |
| FIT-18 | Bật nhảy theo tín hiệu | TWO_FOOT_JUMP | RANDOM_REFLEX | N tín hiệu đúng | REF/STR |
| FIT-19 | Jumping Jack | JUMPING_JACK | REP | N chu kỳ mở/đóng hợp lệ | END |
| FIT-20 | Nhịp điệu toàn thân | JUMPING_JACK | RHYTHM | N lượt đúng nhịp | END/ACC |
| FIT-21 | Bước chân nhanh | FAST_STEPS | TIME | N bước hợp lệ trong T | SPD |
| FIT-22 | Bước chân phản xạ | FAST_STEPS | RANDOM_REFLEX | N tín hiệu đúng bên | REF/SPD |

FIT-15–22 là backlog P2. Không coi squat chấm chính diện đã đo được mọi lỗi kỹ thuật; chỉ phát hành các metric khả thi. Không bắt buộc mọi bài có mode nhanh/Survival nếu không phù hợp.

### 5.2. Kỹ thuật & Phản xạ

| Mission ID | Tên | Motion | Mode | Điều kiện đạt cấu hình | Điểm chính/phụ đề xuất |
|---|---|---|---|---|---|
| TEC-01 | Hất chân cơ bản | HIGH_LEG_SWING | REP | N lượt trong biên độ phù hợp | ACC |
| TEC-02 | Hất chân đúng mốc | HIGH_LEG_SWING | PRECISION | N lượt đạt Z an toàn | ACC |
| TEC-03 | Hất chân theo tín hiệu | HIGH_LEG_SWING | RANDOM_REFLEX | N tín hiệu đúng bên, cửa sổ phù hợp | REF/ACC |
| TEC-04 | Hất chân liên tiếp | HIGH_LEG_SWING | COMBO | N lượt hợp lệ liên tiếp trong giới hạn | ACC |
| TEC-05 | Đá vẩy cơ bản | LEG_FLICK | REP | N lượt hợp lệ theo động tác mẫu | ACC |
| TEC-06 | Đá vẩy đúng mốc | LEG_FLICK | PRECISION | N lượt đạt mốc gối đã xác nhận | ACC |
| TEC-07 | Đá vẩy phản xạ | LEG_FLICK | RANDOM_REFLEX | N tín hiệu đúng chân | REF/ACC |
| TEC-08 | Đá vẩy liên hoàn | LEG_FLICK | COMBO | N lượt liên tiếp | ACC |
| TEC-09 | Nắm đấm chính xác | PUNCH_TARGET | PRECISION | N mục tiêu đúng tay/loại chuyển động | ACC |
| TEC-10 | Nắm đấm thần tốc | PUNCH_TARGET | TIME | N hit trong T | SPD/REF |
| TEC-11 | Võ sĩ phản xạ | PUNCH_TARGET | RANDOM_REFLEX | N mục tiêu bất ngờ | REF |
| TEC-12 | Ba lần bỏ lỡ | PUNCH_TARGET | SURVIVAL | N hit trước miss thứ 3 | REF |
| TEC-13 | Tốc độ tăng dần | PUNCH_TARGET | SPEED_UP | N hit, W giảm tới sàn | SPD/REF |
| TEC-14 | Combo hoàn hảo | PUNCH_TARGET | COMBO | N hit liên tiếp | ACC/REF |
| TEC-15 | Nắm đấm theo nhịp | PUNCH_TARGET | RHYTHM | N hit theo nhịp | ACC/REF |

TEC-01–08 P1; TEC-09–15 nhánh P0 đề xuất. Đá vào mục tiêu ảo chỉ dùng động tác chân đã chọn và đã được kiểm chứng (có thể dùng TEC-03/07 với target zone phù hợp); không phát sinh đá Tolo/đá trước hoặc động tác xoay người. Không đá/đấm điện thoại, không mục tiêu ép nâng chân quá khả năng. Chưa triển khai mục tiêu di chuyển hoặc ghi nhớ chuỗi vì không được chọn ở câu 48.

### 5.3. Kiến thức Taekwondo & Võ đạo

[CHỐT] Chủ đề: thuật ngữ/kỹ thuật, luật đối kháng và quyền, lễ nghi/đạo đức/an toàn. Không mở ngân hàng lịch sử/cấp đai riêng ở đợt đầu (57C không chọn). Câu hỏi A/B/C/D, đúng/sai, ghép thuật ngữ/ý nghĩa. Hình/animation/video được dùng minh họa; không tạo mode nhận diện kỹ thuật qua hình/video độc lập (58C không chọn). Ba độ khó; 4 mode Quiz; câu sai giải thích và đưa lại ôn tập. AI sinh câu hỏi, quản trị viên kiểm duyệt trước khi publish. Chế độ Practice và Ranked/Reward tách biệt (không nhất thiết có bảng xếp hạng).

| ID | Tên | Chủ đề | Mode | Điều kiện | Điểm đề xuất |
|---|---|---|---|---|---|
| TKQ-01 | Thuật ngữ võ sĩ | Tên kỹ thuật/tiếng Hàn | COUNT | N câu đúng | INT |
| TKQ-02 | Ghép tên kỹ thuật | Thuật ngữ–ý nghĩa | COUNT | N cặp đúng | INT |
| TKQ-03 | Luật thi đấu | Đối kháng/quyền | COUNT | N câu đúng | INT |
| TKQ-04 | Võ đạo mỗi ngày | Lễ nghi, tôn trọng | COUNT | N câu đúng | INT |
| TKQ-05 | An toàn khi tập | An toàn/tình huống | COUNT | N câu đúng | INT |
| TKQ-06 | Tác phong võ sĩ | Võ phục, dụng cụ, thái độ | COUNT | N câu đúng | INT |
| TKQ-07 | Tinh thần đồng đội | Ứng xử/tình huống | COUNT | N câu đúng | INT |
| TKQ-08 | Kiến thức thần tốc | Pool đã duyệt | TIME | N đúng trong T | INT |
| TKQ-09 | Quiz sinh tồn | Pool đã duyệt | SURVIVAL | N đúng trước lỗi thứ 3 | INT |
| TKQ-10 | Chuỗi đáp án đúng | Pool đã duyệt | COMBO | N đúng liên tiếp | INT |
| TKQ-11 | Vé luyện tập | Taekwondo | UNLOCK | 3/3 đúng | Mở một lượt; không tự phát sinh điểm thưởng thứ hai |

### 5.4. Kiến thức trung tâm

[CHỐT] Ngân hàng dùng chung; nội dung về trung tâm, HLV, nội quy. [ĐỀ XUẤT] Dùng template chung có placeholder và binding tenant từ dữ liệu đã duyệt; đáp án theo tenant/version. Không hiển thị HLV hoặc lịch sử trung tâm khác. Nếu thiếu dữ liệu, loại câu khỏi pool. Không bắt buộc mỗi tenant tạo ngân hàng riêng.

| ID | Tên | Chủ đề | Mode | Điều kiện | Điểm đề xuất |
|---|---|---|---|---|---|
| CTQ-01 | Hiểu về võ đường | Tên/lịch sử/thông tin | COUNT | N đúng | INT |
| CTQ-02 | Hiểu về HLV | Thông tin chuyên môn công khai/đã duyệt | COUNT | N đúng | INT |
| CTQ-03 | Nội quy võ đường | Nội quy/lễ nghi | COUNT | N đúng | INT |
| CTQ-04 | Kiến thức trung tâm tốc độ | Pool tenant | TIME | N đúng trong T | INT |
| CTQ-05 | Quiz trung tâm sinh tồn | Pool tenant | SURVIVAL | N đúng trước lỗi thứ 3 | INT |
| CTQ-06 | Chuỗi kiến thức võ đường | Pool tenant | COMBO | N đúng liên tiếp | INT |

### 5.5. Chuyên cần

| ID | Tên | Điều kiện | Xác minh | Thưởng đề xuất |
|---|---|---|---|---|
| ATT-01 | Đến lớp tập luyện | Buổi tập hợp lệ, HLV xác nhận trong game | HLV có quyền, đúng tenant/học viên/buổi | Xu/EXP, thành tích, END và/hoặc đóng góp phong độ |

Không tự động thay HLV bằng dữ liệu điểm danh (68B). Có thể đọc lịch/điểm danh làm gợi ý và liên kết session ID, HLV vẫn xác nhận. Một buổi không thưởng hai lần; giới hạn chuyên cần/ngày cần duyệt. Hành vi tích cực do HLV xác nhận có thể là thành tích riêng không tạo nhóm nhiệm vụ võ đạo mới; phạm vi thưởng chưa chốt.

### 5.6. Võ Đạo Tháp

| ID | Tên | Điều kiện | Thưởng đề xuất |
|---|---|---|---|
| GM-01 | Chạm mốc võ đạo | Checkpoint hợp lệ | Xu/EXP |
| GM-02 | Chinh phục đường leo | Hoàn thành thử thách leo đã xác minh | Xu/EXP |
| GM-03 | Thử sức với Boss | Attempt tham gia hợp lệ | Xu/EXP giới hạn |
| GM-04 | Hạ gục Boss | Victory được xác minh đủ mức | Xu/EXP giới hạn |

Không cộng chỉ số rèn luyện trực tiếp từ việc cày game (đề xuất). Không trùng reward source với phần thưởng chapter/boss hiện có; cần ledger source khác và policy duyệt. Phase 4 verification vẫn phải được kiểm chứng runtime; không cấp tài sản quan trọng từ kết quả chưa đáng tin cậy.

### 5.7. Tuần, tháng, thành tích dài hạn (mẫu tổng hợp, không thêm engine)

| ID | Tên | Điều kiện cấu hình |
|---|---|---|
| META-01 | Tuần rèn luyện | Hoàn thành N nhiệm vụ ngày khác nhau trong tuần |
| META-02 | Tháng võ sĩ | Hoàn thành N nhiệm vụ ngày khác nhau trong tháng |
| META-03 | Hành trình chuyên cần | N buổi hợp lệ trong kỳ; không phạt ngày không lịch |
| META-04 | Kỷ lục cá nhân | Cải thiện một thành tích đã xác minh, cùng ruleset/độ khó |
| META-05 | Bước tiến dài hạn | Mốc tích lũy thành tích hoặc điểm game, không giả định năng lực thật |

Các mẫu META là [ĐỀ XUẤT] cụ thể hóa 87AD. Không tạo thử thách vận động/quiz tuần tháng riêng ngoài các aggregate đã chọn; quota và thưởng cần duyệt. Tổng danh mục: 59 mẫu = 22 thể lực + 15 kỹ thuật + 11 Taekwondo (gồm 1 quiz mở khóa) + 6 trung tâm + 1 chuyên cần + 4 game; cộng thêm 5 mẫu tổng hợp = 64. Không đồng nghĩa tất cả phải phát hành cùng lúc.

## 6. Phân bổ, độ khó, lượt tập

[CHỐT] Mỗi bài vận động tiêu chuẩn có 3 lượt thành công có thưởng, **bao gồm lần đầu**. Hai lượt thêm, từng lượt mở bằng Quiz Taekwondo đạt 3/3. Lượt thêm thứ hai chỉ mở sau khi hoàn thành lượt thêm thứ nhất (đề xuất diễn giải tuần tự). Quiz mở khóa không sử dụng lại một kết quả, một quiz success chỉ gắn với một entitlement. Không bán lượt hoặc reset quota bằng đổi thiết bị. Bài nâng cao nhận thưởng một lần, không áp dụng mở khóa.

[ĐỀ XUẤT] Phạm vi hai lượt bổ sung là từng nhiệm vụ tiêu chuẩn (101A/102A kết hợp yêu cầu mới). Tối đa lý thuyết 3×5+2 = 17 lượt vận động thành công/ngày; không phải mục tiêu tập hoặc cam kết mọi học viên được làm đủ. Tối đa 6 quiz mở khóa (18 câu đúng nếu mỗi quiz đúng ngay) nếu mọi entitlement được mở. Cap tổng điểm, tổng thời lượng kể cả lượt không đạt, tổng lượt/nhịp và khoảng nghỉ do HLV xác nhận có thể chặn sớm hơn. Không coi hết quota là hình phạt. Lượt không đạt không tiêu hao entitlement thưởng, nhưng vẫn tiêu hao ngân sách thời lượng/attempt nếu đã vận động. Lượt lỗi tracking được retry không mất quyền thưởng; không bỏ qua giới hạn tổng vận động. Không chuyển điểm chưa nhận sang ngày sau.

| Nguồn | Số lần nhận thưởng lý thuyết | Tính mốc 2/5, 3/5, 5/5 |
|---|---:|---|
| 3 bài vận động tiêu chuẩn | 3 mỗi bài, tối đa thêm 2 bằng Quiz | Chỉ lần hoàn thành đầu mỗi bài |
| 2 bài kiến thức tiêu chuẩn | 1 mỗi bài (đề xuất) | Có |
| 2 bài vận động nâng cao | 1 mỗi bài | Không |
| Quiz mở khóa | 1 entitlement mỗi lần đạt 3/3 | Không |
| Chuyên cần | Theo sự kiện buổi hợp lệ/policy | Không |

[ĐỀ XUẤT] Slot swap chỉ cho slot tiêu chuẩn chưa hoàn thành/chưa có reward; không reset lượt của slot, không đổi sang cùng template để farm. Gán dailyAssignmentId, slotId và templateVersion bất biến. Nếu chưa có đủ engine phát hành, dùng nhiều mode của cùng core thay vì đưa thuật toán chưa đạt vào pool. Cấp độ Dễ → Trung bình → Khó mở theo lần hoàn thành mức trước (per template hoặc engine+mode theo policy đề xuất). Học viên chưa đủ điều kiện nhiệm vụ nâng cao vẫn nhìn thấy nhưng có giải thích/không bị phạt. Không dùng độ khó đồng nhất để ép người đang ốm hoặc vượt khả năng.

## 7. Reward Economy

[CHỐT] Vận động thưởng xu, EXP, điểm chỉ số tích lũy và phong độ. Độ khó cao hơn thưởng nhiều điểm chỉ số (90C). Lượt tái luyện tập nhận phần thưởng tương ứng trong giới hạn tăng trưởng (103D). Chỉ số điểm cố định theo nhiệm vụ + bonus chất lượng (115B); 93D chọn cả độ khó/chất lượng và cap ngày. Vượt mục tiêu không thưởng vượt mức công bố (92A). Mốc 2/5,3/5,5/5 (91D). Mỗi nâng cao có hệ số 1,5–2, không thêm milestone nâng cao (108D/110D).

[ĐỀ XUẤT] Reward preview hiển thị base và quality bonus tối đa trước khi bắt đầu. Sau xác minh: rawStatPoints = basePoints[difficulty] + floor(qualityBonusMax × qualityFactor); qualityFactor trong [0,1], chỉ metric đủ tin cậy. Không thưởng theo số rep vượt mục tiêu. AdvancedMultiplier áp dụng tối thiểu điểm chỉ số, và xu/EXP nếu policy từng bài công bố (chưa quyết định cụ thể). Số điểm thực cấp = min(rawStatPoints, remainingDailyCap, remainingStatCap, 100−currentStat), phân bổ nguyên theo weights với tổng bảo toàn; phần vượt cap không tự quy đổi thành tài sản khác. Với nhiều chỉ số, mỗi mẫu có weight rõ, không cộng đầy đủ cùng một lượng vào mọi chỉ số. Các số dưới là ví dụ test cấu hình, không phải economy đã chốt.

| Policy minh họa | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Base stat | 2 | 3 | 4 |
| Bonus chất lượng tối đa | 1 | 1 | 2 |
| Xu / EXP | Cùng base từng template | Cùng base từng template | Cùng base từng template |

Mức nâng cao ví dụ multiplier 1,5–2 so với bài chuẩn tương đương; không tự nhân thêm nhiều hệ số khiến vượt cap. Daily stat cap, wallet/EXP amount, milestone bonus amount, quality thresholds, rounding chính xác, và tỷ trọng nâng cao phải được duyệt sau simulation kinh tế. Không dùng chất lượng AI chưa được hiệu chuẩn để tăng tiền/tài sản quan trọng. Practice quiz không tự thưởng lặp; quiz entitlement không grant thêm xu/EXP mặc định. Lần retry thất bại không phát thưởng. Reward ledger có idempotency business key theo assignment+slot+entitlementIndex; cập nhật ví, EXP, stat, form, mốc daily trong transaction phù hợp. Không coi UI +1/animation là phát thưởng chính thức.

## 8. Sáu chỉ số nhân vật và mapping

[CHỐT] 6 trục: STR Sức mạnh, END Sức bền, SPD Tốc độ, REF Phản xạ, ACC Chính xác, INT Trí tuệ. Thang điểm tích lũy 0–100. Một chỉ số → một thuộc tính chiến đấu chính (112A); trí tuệ ảnh hưởng tích nội năng và hồi chiêu (113AC); kỷ luật/chuyên cần ảnh hưởng HP/phòng thủ và phong độ (114AD) nhưng không có trục kỷ luật thứ 7 (111B). Giới hạn tăng sức mạnh khoảng 50% so với nhân vật cơ bản (117C); một thanh phong độ chung (118A); cập nhật hồ sơ ngay sau backend xác minh (127A).

[ĐỀ XUẤT] Hòa giải 112A/113AC/114AD bằng 6 mapping chính và bonus nhỏ, tách biệt có nguồn gốc kiến thức/chuyên cần nếu cần. Không tạo trục chỉ số thứ 7 hoặc thứ 8.

| Stat | Nguồn nhiệm vụ | Thuộc tính chính đề xuất |
|---|---|---|
| STR | Nâng gối, squat, bật nhảy | Sát thương kỹ thuật |
| END | Chạy rút gối, jumping jack, chuyên cần | HP tối đa |
| SPD | Time Attack, bước chân nhanh | Tốc độ di chuyển Boss Arena |
| REF | Random Reflex, Survival, Speed Up | Thời gian hồi kỹ thuật |
| ACC | Precision, Combo | Chí mạng nếu engine đã hỗ trợ; nếu chưa, cần quyết định một thuộc tính thay thế trước khi kích hoạt |
| INT | Quiz kiến thức | Tốc độ tích nội năng |

Để giữ yêu cầu INT hỗ trợ hồi chiêu, đề xuất bonus kiến thức nhỏ trong cùng ngân sách cooldown, không thêm công thức cấp stat thứ hai công khai; cần chốt tỷ lệ với REF. Chuyên cần có thể cộng END (HP), thành tích kỷ luật metadata và điểm phong độ; không tạo trục kỷ luật. Nếu muốn thêm phòng thủ thay HP, cần quyết định lại mapping và audit engine. Không tự tạo crit, cooldown, defense ngoài cơ chế có thật mà không kiểm thử. Không để tốc độ/chỉ số làm hỏng khả năng leo tháp. Không cộng chồng snapshot thể chất cũ và điểm game mới vượt cap.

[ĐỀ XUẤT] Công thức minh họa cho thuộc tính tăng: effectiveStat_i = P_i/100 × (0,8 + 0,2 × F_i/100); bonus_i = Bmax_i × effectiveStat_i; attr = base × (1 + bonus_i). P và F là điểm tích lũy và phong độ nội bộ. Đối với cooldown: cooldown = base / (1 + boundedBonus), giữ sàn và các rule combat. Bmax <= 0,5 và giới hạn cuối cùng tính gộp với adapter hiện có, không cộng 50% cho từng nguồn rồi nhân tiếp. Ví dụ P=60,F=100,Bmax=0,5 → +30%; F=50 → +27%. Số 0,8/0,2, từng cap và cách map ACC/INT đều chưa được duyệt. Có thể giữ adapter 0,9–1,3 hiện có đến khi balance test chứng minh việc nâng trần là phù hợp. Chỉ số/điểm profile cập nhật ngay, run/attempt snapshot immutable cho đến lần khởi tạo hợp lệ tiếp theo; không đổi sức mạnh đang chiến đấu.

## 9. Phong độ, suy giảm và phục hồi

[CHỐT] Điểm tích lũy dài hạn không bị xóa bởi suy giảm phong độ. Phong độ riêng theo nguồn nhiệm vụ (76B), nhưng UI chỉ một thanh chung (118A). Tất cả nhóm có thể suy giảm. Sau 2 ngày liên tiếp không hoạt động, giảm nhẹ và tăng dần; tối đa mất 50% phần phong độ (120C), không phải 50% điểm tích lũy hoặc tổng chiến lực. Phục hồi dần theo độ khó và chất lượng (121B). Chính sách nghỉ/ốm/chấn thương chưa chọn (100/122).

[ĐỀ XUẤT] Lưu 6 bucket theo stat hoặc nguồn tương ứng; UI Form = trung bình trọng số bucket (mặc định đều). Chuyên cần có thể refresh bucket END/đóng góp form; quiz INT; chỉ nguồn phù hợp refresh lastQualifiedActivity. HLV xác nhận ngày nghỉ có lịch/ốm/chấn thương và cho phép nghỉ không mất phong độ; ngày không có cơ hội chuyên cần không tính là thiếu hoạt động chuyên cần. Không gửi cảnh báo ép học viên tập bù; không khóa game vì phong độ thấp. Không trừ tích lũy, xu, EXP. Hai ngày grace: ngày thứ 3 mới giảm (diễn giải đề xuất). Mức sàn 50/100 nếu chuẩn phong độ 100 (cách diễn giải 120C cần duyệt), hoặc áp dụng tương đương cho phần bonus phong độ. Ví dụ test: F khởi đầu 100; d=3 giảm 2, d=4 giảm 4, d=5 giảm 6, d=6 giảm 8, d>=7 giảm 10 mỗi ngày đến sàn; F=98,94,88,80,70,60,50. Mỗi lần phục hồi add = baseRecovery[difficulty]+boundedQualityBonus; cap ngày và F<=100. Không yêu cầu tập bù. Nếu học viên mới chưa có điểm, khởi tạo theo baseline hiện có hoặc policy trung tính đã duyệt. Tính theo ngày nghiệp vụ server, xử lý idempotent khi bỏ nhiều ngày, không dựa đồng hồ thiết bị.

## 10. AI Camera / Motion Lab và UX

[CHỐT] Chính diện thẳng, realtime; không kỹ thuật xoay người; không quay ngang. Video ngang có thể giữ đối chứng R&D nhưng không dùng làm điều kiện production. Ưu tiên /support Motion Lab, tái sử dụng code đã nghiên cứu thay vì tạo engine song song. Camera permission, full-body/framing, đủ sáng, một người, kiểm tra visibility, hiệu chuẩn chiều dài cơ thể, trái/phải theo giải phẫu kể cả preview mirror. Hướng dẫn rõ vùng mục tiêu, bắt đầu/đếm ngược, feedback xanh/âm thanh/+1/Combo/Perfect; một rep/target chỉ một event. Người dùng không cần hiểu góc khớp kỹ thuật. Tạm dừng/không chấm khi tracking không đáng tin, cho chơi lại không mất lượt thưởng (125D). Không tự coi lỗi nhận diện là động tác sai.

[ĐỀ XUẤT] Student UX: chọn bài → hướng dẫn trực quan + quy tắc camera → calibration → ready → countdown → active → result pending verification → result/retry. Overlay dùng normalized geometry, mirror transform và aspect ratio nhất quán. State machine rep READY → ACTIVE → TARGET → REARM hoặc RESET; xác nhận chu kỳ theo engine, không đếm giữ peak, không cộng +1 hai lần. Cue state PENDING → LIVE → HIT/MISS → CLOSED; false-start xử lý đúng một lần; đo signal-to-hit theo monotonic timestamp. Tracking loss ngắn có thể pause/re-arm theo chính sách version hóa; mất dài invalidate và cho retry, không dùng pause để gian lận Time Attack. Mọi mode phải có hard session limit, bao gồm retry budget. Không kết hợp nhiều động tác trong một phiên.

| Motion | Hướng dẫn học viên đề xuất |
|---|---|
| Chạy rút gối | Đường mốc ngang tương đối hông, chỉ rõ gối trái/phải, nhịp, count hợp lệ |
| Rút gối cao | Tín hiệu chân cần nâng, mốc đạt, hướng dẫn hạ để nhận lượt mới |
| Hất chân cao | Vùng mục tiêu theo biên độ đã duyệt, không mặc định qua đầu |
| Đá vẩy | Mốc và hướng chuyển động từ video mẫu đã xác nhận, không áp đặt kỹ thuật khác |
| Đấm mục tiêu | Vùng ảo trong tầm phù hợp; chỉ định tay; biến mất/phát sáng khi hit; không đánh vào thiết bị |

[CHỐT] Quality: đạt/không đạt là điều kiện hoàn thành, quality score dùng phân tích và bonus giới hạn. [KIỂM CHỨNG] Ngưỡng, trọng số, visibility, jitter, latency, tolerance, min/max, event matching cần HLV và dataset có nhãn. Không đánh giá góc 3D/độ sâu không quan sát đáng tin từ chính diện. Không nhận diện danh tính hoặc upload/lưu video học viên mặc định. Video test local không được public/deploy/commit nếu chưa được phép. Thông báo quyền riêng tư và các quyền quản trị phù hợp với học viên nhỏ tuổi.

## 11. Data model & server contract (logical, chưa áp đặt tên bảng/API)

| Domain | Trường/invariant chính |
|---|---|
| MotionDefinition | id, version, viewpoint=FRONT, requiredLandmarks, model/algorithm version, eligibility |
| ChallengeDefinition | mode, allowedMotionIds, parameters, difficultyProfiles, feedback, limits |
| MissionTemplate | id, groupId, engine/mode, difficulty, objective, verificationPolicy, rewardPolicy, statWeights, enabled/version |
| DailyAssignment/Slot | tenant, student, businessDate, slotId/type, template/version, swapCount, firstCompletion |
| Attempt | attemptId, slotId, timestamps, evidenceSummary, status, algorithm/model version, quality, reason |
| RewardEntitlement | assignment/slot/index, FREE/QUIZ, unlockProofId, used status; unique per slot/index |
| QuizAttempt | purpose DAILY/PRACTICE/UNLOCK, tenant, questionVersion, target entitlement, verified score |
| RewardLedger | businessKey, source, coins, XP, stat delta, form delta, createdAt; unique |
| StatProfile/Form | six P values, internal F buckets, lastQualifiedDate, lastDecayDate, revision |
| AttendanceConfirmation | tenant, student, classSessionId, coachId, approvedAt, audit |
| AssessmentRecord | formal real-life assessment separate, no automatic mutation by game rewards |

State: ASSIGNED → READY → ATTEMPTING → SUBMITTED → VERIFIED/REJECTED/UNSCORABLE → REWARDED. Per reward entitlement: LOCKED → AVAILABLE → CONSUMED; failure does not consume. Quiz unlock and reward grant atomic, cannot reuse proof, concurrent claims deduped. Use existing `game_mission_*`, quiz, wallet/ledger, game profile, physical axis/snapshot if appropriate after audit; avoid parallel incompatible schema. Server resolves tenant and object ownership from auth, date Asia/Ho_Chi_Minh consistent with existing project. Catalog shared, tenant bindings scoped. HLV may enable/disable, assign and create templates in approved configuration boundaries; cannot override safety/algorithm or reward limits unilaterally. Audit and authorize modifications.

Logical endpoints: GET daily/mission catalog, POST swap, POST attempt/start, POST attempt/finish/evidence, GET attempt status, POST quiz/start and submit, POST unlock, POST coach attendance confirmation, GET profile/stat/form/ledger. Reuse existing endpoint conventions. No need API per render frame. No raw video upload by default. No trust client coin/EXP/stat values. Backend checks session, revision, replay/duplicate, eligible template, evidence shape, elapsed time, bounds, caps and computes rewards. [CHỐT] frontend chấm + backend rule/limit validation (126B). [GIỚI HẠN] Điều này không chứng minh video là người thật hay chống sửa client hoàn toàn; replay/integrity/liveness là phương án tăng cường cần đánh giá trước khi cấp phần thưởng có giá trị cao. Không gọi rule validation là anti-cheat hoàn chỉnh. Có thể giới hạn reward/feature flag ở pilot.

## 12. Roadmap triển khai Phase 5 (đề xuất theo phụ thuộc)

| Milestone | Công việc | Điều kiện ra |
|---|---|---|
| 5.0 | Motion Lab /support | Inference thật, video benchmark và annotation; chưa phải production |
| 5.1–5.3 | Catalog, policy, quiz bank | Chốt phần unresolved, approve profiles/seed; content review |
| 5.4–5.7 | Motion production | Run → Raise; Punch song song; Swing → Flick; P2 sau khi cần | 
| 5.8 | Student UX | Chính diện, target, realtime count, feedback, retry, mobile |
| 5.9 | Mission backend | Assignment, quota 3+2, Quiz unlock, verified reward, concurrency |
| 5.10 | Stats/Form | 6 axes, growth/decay, mapping & immutable combat snapshot |
| 5.11 | HLV/Admin | Catalog, assignment, quiz review, attendance, rest policy |
| 5.12 | Independent E2E | PostgreSQL, tenant isolation, real API/browser, iPhone, AI quality |

Không chờ mọi motion P2 mới phát hành P0 pilot. Không chạy Phase 5 economy production trước khi Phase 4 integration và wallet concurrency được nghiệm thu. Cần sử dụng branch/worktree riêng nếu Phase 4.6 và Lab đang cùng sửa repository. Không tự deploy.

## 13. Acceptance criteria & test cases

- Motion: đối chiếu event-level labels (start/peak/end, side, valid/invalid/unscorable), precision/recall, false accept/reject, count error, hold-at-peak, false-start, wrong-side, timeout, dropped frame, mirror, low confidence, tracking loss, rapid alternating/repeated side. Dataset pilot không đủ kết luận toàn bộ học viên; tách tune/held-out khi có thể. Không đặt số accuracy như kết quả đã đo. Camera thật chính diện trên điện thoại; benchmark video và live dùng cùng engine.
- Mission: đúng 3 vận động+2 quiz+2 nâng cao; chuyên cần riêng; chỉ lần đầu của 5 slot tính mốc; nâng cao tự chọn; một swap không reset; common daily list với eligibility safety; không có bài chưa release.
- Quota: 3 thành công mỗi bài tiêu chuẩn; lượt 4/5 unlock tuần tự bằng quiz 3/3; proof one-time, không cross slot/user/tenant, không duplicate; advanced đúng 1; cap tổng ghi nhận cả attempt thất bại cho thời lượng, không đếm thất bại thành reward use; retry khi tracking mất.
- Reward: verify amount do backend tính; quality bonus có trần công bố; không thêm khi vượt N; concurrent transaction/timeout sau commit/2 tabs/2 devices/replay; balance+ledger+stats+milestones consistency; no duplicate. Không chỉ dùng Mockito để tuyên bố PostgreSQL pass.
- Form: grace 2 ngày, sàn 50% bonus, nhóm tương ứng, ngày nghỉ đã phê duyệt, không mất tích lũy, lazy/job idempotency, timezone, cap phục hồi, snapshot không đổi giữa trận.
- Quiz: ABCD/T-F/matching, four modes, sai có giải thích và review, tenant binding không leak, admin approval, unlock proof 3/3 không reuse; practice không farm.
- Privacy/security: auth, object ownership, cross-tenant, rate limits, payload cap, video assets không public, camera release on exit, không ghi video/biometric data mặc định; parent/coach scope theo quyền hiện hành.
- Live E2E: login → daily → calibration → đạt rep → submit → verify → reward/6 stats/form → replay lần 2/3 → quiz 3/3 → lần 4 → quiz 3/3 → lần 5 → advanced reward once → reload/second device → game lobby/profile → new run snapshot; cả failure/eligibility/rest. Test mobile Safari thật; không coi Playwright WebKit là thiết bị thật.

## 14. Quyết định còn mở và cách hòa giải

| Điểm | Quyết định/đề xuất xử lý | Trạng thái |
|---|---|---|
| 7 cá nhân hóa chưa chọn vs 6A/80A | Cùng nhiệm vụ/định mức cho người đủ điều kiện; safety eligibility/fallback, không cá nhân hóa toàn bộ | Đề xuất |
| 25–29,38 bỏ trống | Không thêm nhóm sức bền/upper body/core/flexibility/balance/hold độc lập; các động tác được chọn sau vẫn giữ | Đề xuất theo yêu cầu thu hẹp |
| 73B vs 77C | Tối đa 1 không đồng nghĩa bắt buộc; game nằm ngoài 5 chính | Hòa giải đề xuất |
| 64A vs dữ liệu riêng trung tâm | Bank template chung, bind tenant đúng | Đề xuất |
| 67A/68B/69A/78B/123 blank | HLV xác nhận; hiện riêng hàng ngày; no schedule N/A, không phạt | Phần đầu chốt; ngoại lệ đề xuất |
| 70D vs 71D | Ghi thành tích HLV riêng, không nhóm võ đạo độc lập | Đề xuất |
| 86C vs yêu cầu mới +101–109 | Lặp thành công nhận thưởng theo 3+2 mỗi bài; không thưởng vượt mục tiêu/record ngoài quota | Chốt phần lớn; scope 2 extra diễn giải |
| 91D vs 110D | Thưởng 2/5,3/5,5/5; không mốc nâng cao | Chốt |
| 90C/93D/92A/115B | Base điểm theo độ khó + bonus chất lượng giới hạn công bố; không thưởng rep vượt N | Hòa giải đề xuất |
| 111B/112A/113AC/114AD | Sáu trục, INT chính energy + bonus cooldown nhỏ; discipline metadata/END/form | Đề xuất cần duyệt mapping phụ |
| 76B vs 118A | Nội bộ bucket, UI một thanh | Đề xuất |
| 96B/119A/120C | Grace 2 ngày, từ ngày 3, giảm dần tăng tốc, tối đa mất nửa bonus phong độ | Diễn giải/công thức đề xuất |
| 100/122 blank | Nghỉ định kỳ/ốm/chấn thương không phạt, không bắt buộc tập bù | Đề xuất cần duyệt |
| 126B vs anti-cheat production | Rule/limit baseline không đủ chứng minh tính thật; cap/feature gate và nâng verification theo rủi ro | Giới hạn kỹ thuật |
| 127A vs immutable snapshot Phase 4 | Profile update ngay; combat snapshot mới ở lần khởi tạo hợp lệ | Đề xuất bảo toàn kiến trúc |
| Điều kiện safety/định mức, reward caps | Chưa có số chuẩn HLV/dataset/economy; không seed production | Kiểm chứng |

## 15. Phụ lục — nhật ký 128 câu

Dữ liệu lựa chọn gốc; dấu `—` là chưa quyết định, không tự chuyển thành lựa chọn chính thức. Các yêu cầu bổ sung văn bản có quyền ưu tiên khi mâu thuẫn.

| Đợt | Lựa chọn nguyên văn rút gọn |
|---|---|
| 1 (1–20) | 1ABD, 2D, 3AD, 4ABCD, 5D, 6A, 7—, 8ABCD, 9B, 10B, 11B, 12B, 13ABCD, 14ACD, 15B, 16D, 17B, 18C, 19C, 20D |
| 2 (21–40) | 21ABD, 22A, 23AB, 24D, 25—, 26—, 27—, 28—, 29—, 30ABCD, 31AC, 32A, 33ACD, 34A, 35A, 36A, 37A, 38—, 39C, 40A |
| 3 (41–56) | 41AB, 42D, 43B, 44C, 45B, 46D, 47ABCD, 48AD, 49AD, 50C, 51B, 52C, 53A, 54ABCD, 55A, 56C |
| 4 (57–76) | 57ABD, 58ABD, 59ABCD, 60D, 61A, 62D, 63ABC, 64A, 65C, 66D, 67A, 68B, 69A, 70ABCD, 71D, 72ABC, 73B, 74D, 75D, 76B |
| 5 (77–100) | 77C, 78B, 79B, 80A, 81B, 82ABCD, 83B, 84A, 85A, 86C, 87AD, 88D, 89ABCD, 90C, 91D, 92A, 93D, 94D, 95B, 96B, 97ABCD, 98C, 99B, 100— |
| 6 (101–128) | 101A, 102A, 103D, 104A, 105A, 106A, 107A, 108D, 109A, 110D, 111B, 112A, 113AC, 114AD, 115B, 116A, 117C, 118A, 119A, 120C, 121B, 122—, 123—, 124D, 125D, 126B, 127A, 128ABCD |

10 câu chưa chọn: 7,25,26,27,28,29,38,100,122,123. Một số đã được thu hẹp hoặc làm rõ qua yêu cầu văn bản sau, nhưng không sửa lịch sử lựa chọn. Bổ sung: camera chính diện realtime; ít động tác nhiều mode; ưu tiên 4 động tác chân theo thứ tự; tái luyện tập 3 lượt gồm lượt đầu, thêm hai qua quiz, hai bài nâng cao. Không có xác nhận HLV cho ngưỡng, không có source audit mới trong tài liệu này.
