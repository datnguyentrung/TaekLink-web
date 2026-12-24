# Poomsae: chấm đúng đòn, đúng khung hình kết thúc

Phạm vi: `src/features/support/tools/poomsae`. Dữ liệu thật: `core/__fixtures__/koryo-run.json.gz`
(1801 khung, video Koryo 60 giây, chính là bài trong ảnh lỗi). Chạy bằng code cũ ra đúng 5.5 điểm và 29 lỗi như trên app.

## 1. Nguyên nhân (đã đo trên dữ liệu thật)

| # | Nguyên nhân | Bằng chứng |
|---|---|---|
| A | **Cắt đòn sai.** `detectArmTechniques` lấy đỉnh vận tốc đầu tiên, rồi "kết thúc" ở khung đầu tiên < 30% đỉnh. Đòn đi liền nhau bị gộp hoặc chốt giữa chừng. | Tay phải: đỉnh 2.1 m/s lúc 13.29 (rút tay về hông) nuốt luôn cú đấm thật (đỉnh 3.7 m/s lúc 13.49, dừng 13.66–13.76). |
| B | **Đặt tên đòn không xét điểm xuất phát.** Tay duỗi thẳng ra trước ở tầm vai là gọi "đấm". | 13.39: tay trái xuất phát ngang vai (−1 cm) rồi quét ra = chém. Đấm xuất phát từ hông (−37 cm). |
| C | **Góc chỉ lấy từ 3D (world landmarks).** Chiều sâu của MediaPipe nhiễu, tay/chân thẳng bị đo thành gập. | 13.39: khuỷu 3D = 141–150°, 2D = **174°**. Moa seogi 44.0: gối 3D 154°, 2D 173°. |
| D | **Tay thủ đo trên avatar.** `retarget` đặt vai chỉ cao hơn hông 0.3 m nên cổ tay bị kéo thấp khoảng 25–32 cm. | 17.76: thật **+13 cm** trên hông, avatar −18.6. 19.49: thật +5 cm, avatar −19.5. |
| E | **Trừ điểm cả khớp bị che.** | Quay lưng (23.6–24.6, 47–49 s): visibility cổ tay 0.0–0.1 vẫn bị trừ. |
| F | **Tấn không chắc chắn (`sure=false`) vẫn bị trừ gối / xê dịch chân**, trái với chú thích của `pickStance`. Không có dung sai đo. | 13.69: 169° so với chuẩn 170°. 24.33, 50.01: "dwit kubi" nhìn từ sau lưng. |
| G | **Đá:** đỉnh đá = lúc cổ chân xa hông nhất trong cả đoạn, có thể rơi vào lúc chân đã đặt xuống. | 23.96: "thấp hơn hông 75 cm". |
| H | **Sai tấn theo bài** khi góc quay không thấy chiều sâu; dữ liệu Koryo nhịp 20, 25 kết thúc ở juchum chứ không phải ap seogi. | 25.60, 27, 28, 30; 32.60, 39.27. |
| I | **Thời điểm popup** gắn với đầu tấn / giữa cú vung, không phải khung đã chấm. | Bấm vào lỗi thì dừng ở khung chưa hoàn thành. |

## 2. Nguyên tắc

1. Mỗi đòn/tấn có **cửa sổ đã dừng** `[t, tHold]`; chỉ chấm trong cửa sổ đó.
2. Lỗi chỉ tồn tại khi **không khung nào** trong cửa sổ đạt chuẩn (đã trừ dung sai).
3. Khớp phải thẳng: dùng `max(3D, 2D)`. Một chi thẳng ngoài đời luôn thẳng trên ảnh, nên cả hai cùng gập mới là gập.
   Khớp phải gập: dùng `min(3D, 2D)`.
4. Không thấy rõ (visibility < 0.5) hoặc không chắc tên đòn/tấn thì không trừ.
5. `deduction.t` = khung đã chấm. Bấm lỗi sẽ dừng đúng khung đó.

## 3. Việc cần làm

### Bước 1 — Đưa landmark 2D vào bộ chấm
- `PoseSample` thêm `image?: number[]` ([x,y,vis]*33) và `aspect?: number`. `session.ts` (chỗ `this.samples.push`) điền từ `obs.image`, `obs.aspect`. Tùy chọn: thiếu thì chạy như cũ với 3D.
- Đi qua `segmentTrack` (nội suy khe hở cả hai loại), làm mượt không trễ pha giống world, gắn vào `Run.image?: number[][]` với x đã nhân `aspect`. `world[k]` và `image[k]` phải luôn cùng khung.
- File mới `core/limbs.ts`: `limbAngles(run, k, 'elbowL'|'elbowR'|'kneeL'|'kneeR') -> { a3, a2: number|null, straight, bent, vis }`. 3D tính từ `run.world` (không phải avatar), 2D từ `run.image`.

### Bước 2 — Cắt đòn tay theo thung lũng vận tốc
- Mỗi cổ tay: tìm đỉnh cục bộ; hai đỉnh kề nhau là hai nét riêng khi thung lũng giữa chúng < 60% đỉnh nhỏ hơn, ngược lại gộp.
- `t0` = thung lũng trước; `t` = **khung dừng**: cực tiểu vận tốc đầu tiên sau đỉnh khi đã < 45% đỉnh. Nếu tay còn đang chậm dần thì đi tiếp tới cực tiểu, không dừng ở ngưỡng.
- `tHold` = khung cuối trước khi tay đi tiếp, tối đa `t + 0.35 s`, tối thiểu 1 khung sau `t` nếu có.
- Bỏ nét là động tác rút về hông / vào thế chuẩn bị (giữ các bộ lọc đang có, đánh giá tại khung dừng mới).

### Bước 3 — Đặt tên đòn
- Đấm: điểm đầu nét gần hông cùng bên (thấp hơn vai ≥ 20 cm), đường đi gần thẳng về trước. Xuất phát ngang vai/tai hoặc vắt chéo thân rồi quét ra → không phải đấm: `chigi` nếu tay duỗi, `momtongMakki` nếu khuỷu gập.
- Trả thêm `confident: boolean` (khoảng cách giữa hai ứng viên đầu). Đòn không chắc: vẫn hiện tên, **không trừ lỗi riêng của đòn**.
- Khi có chọn bài và căn được bài (`share >= 0.8`): đòn không chắc được nhận họ đòn mà nhịp đó yêu cầu nếu cùng tay và cùng nhóm tay/chân. Không bao giờ dùng bài để đổi một đòn đã chắc chắn (sẽ che mất lỗi sai động tác).
- `techGloss.chigi` = `Chém / đánh`.

### Bước 4 — Chấm lỗi đòn trên cửa sổ dừng
- Khuỷu đấm / đỡ dưới, gối khi đá: `straight` tốt nhất trong cửa sổ; trừ khi `< min − noiseDeg`.
- Tay thủ: đo từ `run.world`, nhân hệ số chiều dài chân như `stance-view.ts` (tách hàm dùng chung), so với hông cùng bên; lấy giá trị tốt nhất trong cửa sổ. Cổ tay thủ visibility < 0.5 → bỏ qua.
- Tay/chân ra đòn visibility < 0.5 → bỏ lỗi góc và độ cao.
- Tham số mới `camera.noiseDeg` ("Sai số đo góc cho phép", mặc định 5°, nhóm nâng cao). Bộ luật đã lưu thiếu tham số này phải tự nhận mặc định.
- Đá: đỉnh phải nằm trong các khung cổ chân cao ≥ 70% độ cao lớn nhất của cú đá.
- `Technique` thêm `tHold`, `tJudge`.

### Bước 5 — Chấm tấn
- Lấy phần đã ổn định của tấn: bỏ phần trước khi đòn kèm theo dừng. Góc gối theo nguyên tắc 3 và `noiseDeg`.
- `sure === false` → không có lỗi tấn, không `footShift`.
- `HoldReport.tJudge` = khung đại diện trong phần đã ổn định; mọi deduction của tấn dùng nó cho `t`.
- `otherStance`: bỏ khi tấn yêu cầu cần thấy chiều sâu (apSeogi, apKubi, dwitKubi, beom) mà góc quay không thấy, trừ khi tấn nhìn thấy là juchum chắc chắn. Koryo nhịp 20 và 25: `S` → `J`.

### Bước 6 — Hiển thị
- Review vẽ khung xương **đã làm mượt không trễ pha** thay cho khung thô. Xem lại đã có sẵn cả video nên khung xương không cần chạy chậm hơn hình; dừng hình phải khớp người.
- Thứ tự mỗi đòn: thẻ tên hiện ở `t − NAME_LEAD_S` (0.08 s) → khung xương đã chốt của đòn (tô sáng chi, góc) ở `t` → popup lỗi ở `tJudge`. Hằng số đặt một chỗ.
- `visibleAt`: không hiện trước `d.t` (chỉ giữ 0.02 s cho sai số tua).
- Góc trên khung xương và bảng số liệu dùng số từ `limbs.ts`, để không hiện 140° trên cánh tay thẳng.
- Báo cáo cũ trong lịch sử thiếu trường mới vẫn phải mở được.

## 4. Tiêu chí nghiệm thu (test trên fixture, form = koryo và không form)

Đòn phải có (sai số ±0.08 s):

| Lúc dừng | Tay | Đòn |
|---|---|---|
| 8.65 | phải | chigi |
| 8.95 | trái | momtongJireugi |
| 13.40 | trái | chigi |
| 13.70 | phải | momtongJireugi |
| 14.86 | trái | momtongMakki |
| 17.76 | phải | araeMakki |
| 18.10 | trái | chigi |
| 19.52 | trái | araeMakki |
| 19.86 | phải | chigi |

Lệch thời gian hoặc tên thì xem lại dữ liệu trước; **không** sửa bảng để test qua, và không viết code riêng cho video này.

Lỗi phải biến mất: punchBent 13.4 / 14.8 / 24.3 / 27.4; hikiteHeight 17.8 / 19.5 / 21.2 / 57.8; backKneeBent 13.7 / 19.7 / 36.3;
kneesBent 40.5 / 42.7 / 47.2 / 48.6 / 54.4; armBent và noHikite 24.0 / 24.3 / 47.6 / 48.7; kickLow 24.0; footShift 24.3 / 50.0;
otherStance 25.6 / 32.6 / 39.3 / 47.2 / 48.9 / 51.8.

Không trừ thiếu — sửa fixture rồi chấm lại, lỗi **phải** xuất hiện (cả world lẫn image, trong toàn bộ cửa sổ dừng):
- gập khuỷu cú đấm 13.7 còn khoảng 120° → `punchBent`;
- tay thủ của đòn đỡ 17.76 đưa lên ngang ngực → `hikiteHeight` hoặc `noHikite`;
- gập gối sau của tấn 13.7–14.2 còn khoảng 145° → `backKneeBent`;
- chỉ gập trong lúc vung tay rồi thẳng ở khung dừng → **không** có lỗi.

Ngoài ra: `npx tsc -b`, `npx eslint` trên thư mục poomsae, và toàn bộ test poomsae đều qua.
