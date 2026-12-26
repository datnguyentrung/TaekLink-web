# Đặc tả hiện trạng nhận diện và chấm đòn tay trên `/poomsae`

Phân tích mã ở `f39f5da9cb9acae4b3a58fc1725f8091a58d2afb`. Phạm vi là đòn tay và các tương tác trực tiếp với đòn đá, tấn, bài quyền và điểm chung. Tên tiếng Việt diễn giải nhãn của ứng dụng. Các ngưỡng dưới đây là quy tắc chương trình tại commit này.

## Mục lục

1. [Luồng từ video đến điểm](#1-luồng-từ-video-đến-điểm)
2. [Danh mục kỹ thuật và dữ liệu bài quyền](#2-danh-mục-kỹ-thuật-và-dữ-liệu-bài-quyền)
3. [Landmark, tọa độ và tiền xử lý](#3-landmark-tọa-độ-và-tiền-xử-lý)
4. [Phát hiện chuyển động và lọc sự kiện](#4-phát-hiện-chuyển-động-và-lọc-sự-kiện)
5. [Các phép đo và đặc tả từng nhãn](#5-các-phép-đo-và-đặc-tả-từng-nhãn)
6. [Độ tin cậy](#6-độ-tin-cậy)
7. [Chấm kỹ thuật và lựa chọn frame](#7-chấm-kỹ-thuật-và-lựa-chọn-frame)
8. [Đối chiếu bài quyền](#8-đối-chiếu-bài-quyền)
9. [Danh mục lỗi và công thức tính điểm](#9-danh-mục-lỗi-và-công-thức-tính-điểm)
10. [Cấu hình và các ngưỡng](#10-cấu-hình-và-các-ngưỡng)
11. [Kiểm chứng](#11-kiểm-chứng)
12. [Đánh giá và hướng cải thiện](#12-đánh-giá-và-hướng-cải-thiện)
13. [Tổng kết](#13-tổng-kết)

Các dẫn chiếu dạng `techniques.ts:77–91` chỉ dòng ở commit trên. Các tệp phân tích nằm trong [core](../../src/features/support/tools/poomsae/core), xử lý video trong [pipeline](../../src/features/support/tools/poomsae/pipeline), phần xem lại trong [ui](../../src/features/support/tools/poomsae/ui) và bộ luật lưu trong [storage](../../src/features/support/tools/poomsae/storage).

## 1. Luồng từ video đến điểm

```mermaid
flowchart TD
  A["Video hoặc camera · MediaPipe Pose"] --> B["PoseSample · thời gian, world, image tùy có"]
  B --> C["Lọc và nối đoạn · chọn đoạn có nhiều mẫu nhất"]
  C --> D["Làm mượt world và image · retarget sang avatar"]
  D --> E["Tốc độ cổ tay tương đối hông · từng tay"]
  E --> F["Đỉnh, đáy, dừng, giữ · loại tay thu và chuyển động nhỏ"]
  F --> G["ArmShape → armName → armSure"]
  G --> H["judgeArm trong cửa sổ dừng"]
  H --> I["Loại trong cửa sổ đá · gộp hai tay · lọc lấy đà"]
  I --> J{"Chọn bài và căn chỉnh được?"}
  J -->|Có| K["gradeForm · có thể đổi tên và chấm lại"]
  J -->|Không| M["Ghép danh sách lỗi"]
  K --> M
  M --> N["Chuẩn hóa mã · định giá · chống trùng"]
  N --> P["Điểm kỹ thuật 0–4 + trình diễn 0–6"]
```

`PoseEngine` yêu cầu một người, lấy người đầu tiên trong kết quả, đóng gói world và giữ image nếu có. `Session` tính điểm tạm từ mẫu tích lũy và dùng `scoringClient.score` cho điểm cuối (worker nếu khả dụng, đường đồng bộ dự phòng). `scorePoomsae` là interface có thể phát lại mẫu trực tiếp, còn `analyzeRun` nhận dữ liệu đã làm mượt và dựng avatar. Bộ luật của phiên đi cùng lần chấm. `handflow.ts` tính chỉ báo chuyển tiếp từ image cho phần xem lại, qua `overlay-data.ts`, không cấp tốc độ cho `detectArmTechniques` và không phát mã lỗi. `live-now.ts` đo chỉ báo tức thời, không thay thế lần phân tích sự kiện. Nguồn `pose-engine.ts:52–63,69–99`, `session.ts:435–457,692,1143–1151`, `scoring-client.ts:38–97`, `scoring.worker.ts:31–37`, `scoring.ts:102–107,137–173`, `overlay-data.ts:1–3`, `handflow.ts:12–73`.

## 2. Danh mục kỹ thuật và dữ liệu bài quyền

| STT | Tên trong source | Tiếng Việt | Nhóm | Có nhận diện | Có chấm kỹ thuật | Cơ chế | Mức hỗ trợ |
|---:|---|---|---|---|---|---|---|
| 1 | `eolgulMakki` / `bh` | Đỡ thượng đẳng | Đỡ | Có | Chiều cao, tay thu | Ba điều kiện cao và đi lên, ưu tiên đầu | Một nhãn |
| 2 | `araeMakki` / `bl` | Đỡ hạ đẳng | Đỡ | Có | Khuỷu, tay thu | Hạ thấp và quét xuống | Một nhãn |
| 3 | `eolgulJireugi` / `ph` | Đấm thượng đẳng | Đấm | Có | Khuỷu, lệch giữa, tay thu | Hai nhánh đấm chung, cổ tay cao hơn vai >6 cm | Một nhãn |
| 4 | `momtongJireugi` / `pm` | Đấm trung đẳng | Đấm | Có | Khuỷu, chiều cao thấp, lệch giữa, tay thu | Hai nhánh đấm chung, cổ tay cao hơn vai ≤6 cm | Một nhãn |
| 5 | `momtongMakki` / `bm` | Đỡ trung đẳng | Đỡ | Có | Hai biên góc khuỷu, chiều cao thấp, tay thủ | Góc gập, tầm trước, cao độ và loại trừ nhánh đẩy | Một nhãn gốc |
| 6 | `momtongMakki + dir=an` / `bi` | Đỡ giữa từ ngoài vào trong | Đỡ | Có, hậu tố | Dùng bộ đỡ giữa | `sx < -0.10 m` và `ch ≥ 0.6` | Dấu dịch chuyển; đối chiếu `blockIn` |
| 7 | `momtongMakki + dir=bakkat` / `bo` | Đỡ giữa từ trong ra ngoài | Đỡ | Có, hậu tố | Dùng bộ đỡ giữa | `sx > +0.10 m` và `ch ≥ 0.6` | Dấu dịch chuyển; đối chiếu `blockOut` |
| 8 | `chigi` / `st` | Chém / đánh | Đánh gộp | Có | Chiều cao thấp, tay thủ | Nhánh đẩy từ thấp và fallback chung | Gộp, không phân biệt đánh với chém |
| 9 | `other` / `ot` | Động tác tay khác | Kỳ vọng | Chỉ dữ liệu | Chưa triển khai | Giá trị đối chiếu rộng, không có ánh xạ về tên | Không xác định kỹ thuật |
| — | Nhiều token `hands` cùng nhịp | Tổ hợp tay hoặc hai tay | Cấu trúc nhịp | Chưa có nhãn riêng | Chưa triển khai | Ghép từng mục kỳ vọng nếu có ứng viên; tay đồng thời có thể bị gộp | Không có detector đòn kép |

Nhãn gốc có **6**. Khi tính cả hai hậu tố có **8 cách hiển thị**. Chém cạnh bàn tay, đánh bằng phần khác của bàn tay, hình nắm đấm và phân loại các đòn hai tay cụ thể không có nhãn xác định từ landmark. `techName` trả Chigi cho nhãn rơi vào nhánh mặc định. Nguồn `techniques.ts:77–91,240–242`, `names.ts:5–18`, `rules.ts:107–112`, `forms.ts:5–8,37–47`, `choreography.ts:123–134`.

| Mã | Họ trong bài | Tổng | Trái | Phải | Bên bất kỳ |
|---|---|---:|---:|---:|---:|
| bl | blockLow | 63 | 23 | 18 | 22 |
| bm | blockMid | 128 | 26 | 28 | 74 |
| bi | blockIn | 8 | 3 | 1 | 4 |
| bo | blockOut | 16 | 6 | 7 | 3 |
| bh | blockHigh | 24 | 8 | 8 | 8 |
| pm | punchMid | 111 | 35 | 52 | 24 |
| ph | punchHigh | 2 | 1 | 1 | 0 |
| st | strike | 74 | 24 | 30 | 20 |
| ot | other | 46 | 7 | 5 | 34 |

Thống kê trực tiếp 17 bài, 403 nhịp, 68 nhịp có nhiều token tay. Hai `ph` ở Taegeuk 2 nhịp 8 (phải) và 10 (trái). Ví dụ Taegeuk 3 nhịp 17 có `blL pmR`, Taegeuk 5 nhịp 5 có `bmL bmR`, Pyongwon nhịp 9 có `ot st st`. Mã bên trống thành `null`. Mỗi nhịp lưu số thứ tự, tấn, chân trước, góc xoay tùy chọn, danh sách tay và chân. Dữ liệu này không lưu góc khuỷu, hình bàn tay, quỹ đạo chuẩn hoặc thứ tự bắt buộc giữa các tay cùng nhịp. Nguồn `forms.ts:5–51`.

## 3. Landmark, tọa độ và tiền xử lý

| Landmark hoặc điểm dựng | Index (trái/phải) | Dữ liệu | Vai trò đối với đòn tay |
|---|---|---|---|
| Vai | 11/12 | World, image | Góc khuỷu, hướng thân, dựng vai và ngực, cao độ và tầm trước, tỷ lệ thân trong image |
| Khuỷu | 13/14 | World, image | Góc, frame gập nhất, vector cẳng tay, kiểm tay thả |
| Cổ tay | 15/16 | World, image | Tốc độ, vị trí, quỹ đạo, góc, kiểm tầm tay, khoảng cách hai tay |
| Hông | 23/24 | World, image | Gốc pelvis, hướng thân, tay thu mỗi bên, tỷ lệ thân |
| Gối | 25/26 | World | Tỷ lệ chiều dài chân cho một số khoảng cách của tay, gián tiếp dựng độ cao pelvis |
| Mắt cá | 27/28 | World | Tỷ lệ chân, pha trộn heading, dựng độ cao pelvis và quan hệ thời gian với đá |
| Mũi | 0 | World | Có trong bảng retarget nhưng không dùng dựng `head` hoặc chấm tay |
| Ngón út, trỏ, cái | 17/18, 19/20, 21/22 | Có trong mẫu Pose | Không được đọc trong phép đo đòn tay; có tham gia trung bình visibility của 33 điểm |
| Ngực, cổ, đầu | Dựng từ trung điểm hai vai và pelvis | Avatar | Mốc ngực/giữa, độ cao đầu. Không theo tư thế đầu từ mũi/mắt/tai |
| Pelvis và root | Trung điểm hai hông, sau dựng lại | World và avatar | Root phục vụ nhịp bài; trừ pelvis để tính vận tốc và dịch chuyển |

Nguồn `types.ts:1–23`, `skeleton.ts:7–14,30–85`, `limbs.ts:10–33`, `techniques.ts:129–152,156–242`, `stance-view.ts:33–37`.

**World** đóng gói `[x,y,z,visibility] × 33` trong hệ camera, đơn vị mét ước lượng. `retarget` giữ x, đảo y xuống thành y lên và đảo z của giá trị đầu vào thành quy ước dương về camera trước bước xoay. **Image** đóng gói `[x,y,visibility] × 33`, x từ trái sang phải và y từ trên xuống; độ sâu image không đi vào scorer. Nhân x với tỷ lệ rộng/cao để x và y cùng đơn vị chiều cao ảnh. Ví dụ ảnh 1920×1080, chênh x chuẩn hóa 0.10 và y 0.10 thành `hypot(0.17778,0.10)=0.2040` chiều cao ảnh. Khi dùng góc 2D, phép đo dùng hai trục này với z=0. Nguồn `pose-engine.ts:52–63`, `scoring.ts:137–144`, `skeleton.ts:12,30–31`, `limbs.ts:16–23`.

**Hệ avatar.** Đặt trung điểm hông làm gốc tạm. Chiếu hai vector phải → trái của hông và vai trên mặt xz, chuẩn hóa từng vector rồi cộng thành s; `o=atan2(-s.z,s.x)`. Với vector mắt cá trái trừ phải g, hệ lấy hệ số `clamp01((|g_xz|−0.18)/0.20)`, lấy dấu theo tích vô hướng với hướng trước `(sin o,0,cos o)`, rồi tính hướng từ trục bàn chân điều chỉnh góc chuẩn `atan2(±0.16,0.62)`. Bỏ hướng chân nếu lệch góc vòng >1.25 rad, nếu không trộn theo sin/cos. Unwrap chuỗi góc, lọc trung vị bán kính `max(1,round(0.15fs))`, lọc Butterworth 2.5 Hz. Xoay vector tương đối hông quanh y góc `−heading`; x dương về trái người tập, y lên, z trước trong hệ ước lượng. Ví dụ heading 90° và tay tiến theo x camera 0.30 m thì sau xoay chênh lệch là x≈0, z≈0.30 m. Góc nghiêng camera không được hiệu chỉnh riêng trong detector tay. `camera` trong `Run` không được đọc bởi detector này. Nguồn `skeleton.ts:20–53`, `techniques.ts:200–242`.

**Dựng tỷ lệ.** Dùng hướng xương từ world sau xoay. Ngực cách pelvis 0.30 m theo trục thân, cổ cách ngực 0.20 m, đầu cách cổ 0.055+0.115 m. Vai nằm ±0.095 m từ ngực dọc đường vai, hông ±0.10 m, cánh tay 0.28 m và cẳng tay 0.26 m. Vì thế nhiều ngưỡng theo mét/cm là trên avatar kích thước cố định. Những phép dùng world trực tiếp như tay thu/hai tay gần nhau nhân `legScale = 0.90 / median(chiều dài trung bình hai chân)` nếu median >0.30 m, nếu không nhân 1. Ví dụ chân 0.75 m cho scale 1.20; khoảng 0.20 m thành 24 cm. Chiều dài tay thật và chiều cao thật không được dùng làm cấu hình ngưỡng riêng cho từng người. Nguồn `skeleton.ts:7–8,55–85`, `stance-view.ts:33–37`, `techniques.ts:129–152`.

**Ảnh hưởng góc quay.** Heading vẫn được tính từ world khi quay lưng, ngang hoặc chéo. `ch=|cos heading|` gần 0 khi ngang, gần 1 ở chính diện hoặc quay lưng. Thành phần ngang dùng trong một số điều kiện bị thu nhỏ với `ch`; lệch giữa và hậu tố đỡ chỉ chạy khi `ch` đủ lớn. Hình 2D cho góc khuỷu và phát hiện hai cổ tay chồng nhau, có thể ngắn lại khi chiếu xiên. Góc cao/thấp, roll và che khuất có thể làm đổi cả góc chiếu lẫn heading; không có nhánh chấm tay riêng cho camera cao, thấp, nghiêng hoặc quay sau. `sideOn` hỗ trợ đọc tấn phục vụ nhịp, không là cổng riêng của detector tay. Nguồn `limbs.ts:16–48`, `techniques.ts:132–152,178,212–241`, `choreography.ts:181–184`.

### 3.1 Lọc và làm mượt theo thời gian

1. `scorePoomsae` bỏ world sai độ dài (132 phần tử). Image được dùng nếu có 99 phần tử và aspect >0. Cần ít nhất 10 mẫu world trước khi chia đoạn. `segmentTrack` sắp tăng theo timestamp, bỏ frame có mean visibility 33 điểm <0.5 và chia nếu gap >0.25 s. Gap còn lại >1.5× median dt được lấp tuyến tính bằng `round(gap/dt)−1` mẫu. Image chỉ lấp khi cả hai đầu có ảnh, camera khi còn cùng phần. Đoạn phải có >1 mẫu và kéo dài ≥2 s. Chọn đoạn có nhiều mẫu nhất, hòa chọn đoạn xuất hiện trước.
2. `fs=1/medianDt` trên đoạn được chọn. Median là phần tử giữa phía trên, dt sàn 0.001 s, dự phòng 1/30 khi không có hiệu timestamp. Hàm lấy mọi hiệu liên tiếp rồi chặn sàn, kể cả hiệu 0. Không có bước gọi `catmullRomResample` trong đường chấm cuối này. Sau chia đoạn, tính toán dùng `t(k)=t0+k/fs`, không dùng hiệu timestamp riêng cho mỗi phép đo.
3. World làm mượt từng tọa độ của 33 landmark. Butterworth bậc 2 tiến/lùi với cutoff `min(4,0.3fs)` chỉ để ước lượng tốc độ điều khiển bộ lọc; đầu vào của lọc một cực vẫn là tọa độ gốc. `fc=min(10,0.45fs,1+5·speed)·(0.4+0.6·clamp01(vis))`. Với `α=1/(1+fs/(2πfc))`, lọc tiến rồi lùi với cùng fc. Dưới 3 frame giữ nguyên. Bộ lọc giữ trường visibility gốc. Ví dụ fs=30, speed=1, vis=0.5 thì fc=4.2 Hz và α≈0.468.
4. Image có dữ liệu được gom lại để lọc tương tự: nhân tọa độ với `0.5/max(0.02, median chiều dài thân 2D)` để ước lượng tốc độ cho bộ lọc, sau đó chia trả về đơn vị ảnh. Frame rỗng được khôi phục rỗng. Vì dồn các frame có ảnh, hai frame hai phía một chỗ thiếu vẫn được xử lý như liền kề trong bộ làm mượt ảnh.
5. Từ avatar tính `rel[k]=wrist[k]−pelvis[k]`. Với `a=max(0,k−1), b=min(S−1,k+1)`, `raw[k]=norm(rel[b]−rel[a])·fs/(b−a)`, hoặc 0 nếu a=b. Tốc độ `c[k]` là trung bình ba raw với biên lặp. Ví dụ ở 30 Hz, chênh tương đối 0.20 m qua hai mẫu cho raw=3 m/s. Thân tịnh tiến cùng tay bị loại bằng phép trừ, xoay thân hoặc hướng trục thay đổi vẫn có thể tạo tốc độ tương đối. Gap, FPS thấp và bộ lọc làm thay đổi đỉnh; đoạn bị bỏ sẽ không có lỗi từ đòn nằm trong đó.

Nguồn `scoring.ts:102–107,137–156`, `smoothing.ts:4–50,59–112,116–139`, `geometry.ts:18–26`, `skeleton.ts:45–53,65–85`.

**Visibility.** World thiếu visibility dùng 1 khi đóng gói; trường pres­ence không được truyền vào detector tay. `seenAt` mặc định 1 khi không có world tương ứng trong `Run`. Phân loại tên và đoạn chuyển động không lọc visibility của mọi điểm đo; ngưỡng cổ tay 0.5 ở g chọn cách kiểm tay thu. Khi chấm, khuỷu cần min(visibility vai, khuỷu, cổ tay)≥0.5, chiều cao/lệch giữa cần cổ tay đòn, tay thu cần cổ tay đối diện. Không có trạng thái occlusion riêng cho từng phép chấm tay. Ảnh thiếu thì góc chỉ còn 3D. Nguồn `pose-engine.ts:52–63`, `limbs.ts:13–33`, `techniques.ts:148–194,215–235`.

## 4. Phát hiện chuyển động và lọc sự kiện

### 4.1 Mốc thời gian theo từng tay

```text
c[k] (m/s), minh họa một cụm h=4               p · đỉnh
4.0                                          /\
                                            /  \
1.8 = 0.45h -------------------------------/----\----------------
                                           /      \       chậm
0.8 = ngưỡng đỉnh ------------------------/--------\-------------   đỉnh nhỏ có thể chia cụm
0.4 = max(0.25,0.10h) -----------·---------          g___···
                               m \__lưu cửa sổ tìm launch__/ [ g ... end ]
thời gian →                 t0                 tPeak t             tHold
```

`m` là frame yên cuối tìm lùi từ đỉnh đầu cụm, đại diện đầu stroke. `p` là đỉnh mạnh nhất. `g` là frame dừng ước lượng. `end` là frame cuối cửa sổ chấm. `t0,tPeak,t,tHold` lần lượt bằng `run.t0 + [m,p,g,end]/fs`. `l` là frame launch và có thể nằm trước hoặc sau đỉnh; **`ArmShape.launch` là độ cao cổ tay so với vai tại l**, tính bằng mét. Không có event riêng cho lúc bắt đầu chuẩn bị. Biến `hold` là số frame thỏa điều kiện xác nhận dừng, có thể khác độ dài `end−g+1`. Nguồn `techniques.ts:12–17,21–62,219–242`.

| Bước | Điều kiện đúng như mã | Khi không đạt | Nguồn |
|---|---|---|---|
| 1. Đỉnh | Với `q=1..S−2`, `c[q]≥0.8`, `c[q]≥c[q−1]`, `c[q]>c[q+1]` | Bỏ điểm. Đỉnh bằng trên plateau được lấy ở cạnh xuống | `armStrokes:32–35` |
| 2. Nhóm đỉnh | Cùng nhóm nếu đáy từ top hiện tại đến q ≥0.6×min(hai đỉnh). Top đổi nếu q cao hơn. Sau đó cập nhật last nếu q ≥min(2,0.45×top) | Tách cụm nếu đáy thấp hơn. Không dùng số giây tối thiểu giữa hai đỉnh | `armStrokes:36–44` |
| 3. Đỉnh đủ mạnh | `h=c[top]≥2 m/s` | Bỏ cụm khỏi sự kiện, nhưng vẫn có thể dùng cụm đó để giới hạn vùng tìm của cụm lân cận | `armStrokes:45–54` |
| 4. Tìm m | `from=max(đáy từ last cụm trước tới first, first−round(0.6fs))`, dùng 0 nếu không có cụm trước. `quiet=min(c[from..first])+0.15`. Lùi từ first tới frame đầu tiên gặp `c≤quiet` hoặc chạm from | Dùng from khi chạm giới hạn | `armStrokes:49–52` |
| 5. Tìm g | Giới hạn `lim=max(last,min(đáy giữa hai cụm hoặc S−1,last+round(fs),S−1))`. Từ last+1 lấy k đầu tiên có `c[k]<0.45h` và (`c[k]≤max(0.25,0.10h)` hoặc min ba mẫu tiếp theo ≥ c[k]) | Chọn đáy từ last+1 đến lim. Nếu slice tương lai rỗng, min là Infinity. Đáy hòa lấy mẫu sớm | `armStrokes:32,53–58` |
| 6. Chọn end | Từ g kéo dài khi còn mẫu, `end−g<round(0.35fs)` và tốc độ kế tiếp `≤max(c[g]+0.5,0.8)` | Chốt tại điểm dừng mở rộng, luôn ép thêm g+1 nếu tồn tại, kể cả mẫu kế tiếp vượt ngưỡng | `armStrokes:59–60` |
| 7. Chồng stroke | `m≥lastEnd` với `lastEnd=g` của sự kiện đã nhận trước của cùng tay | Bỏ stroke. Bằng nhau được nhận và cửa sổ chấm vẫn có thể chồng nhau | `detectArmTechniques:206–211,245` |
| 8. Dịch chuyển | `norm(rel[g]−rel[m])≥0.20 m` | Bỏ. Đây là độ dời ròng, đường cong dài quay về gần điểm đầu vẫn bị bỏ | `detectArmTechniques:209–211` |
| 9. Tay về hông | Nếu cổ tay world vis≥0.5, `pullingHand` cho `reach<22 cm AND −12<high<35 cm`. Nếu không, dùng avatar `hypot(ch·Δx,Δz)<0.22 m AND abs(Δy−0.05)<0.20 m AND Δz<0.15 m` theo hông bên tay | Đạt điều kiện tay về hông thì bỏ. Run không có world nhưng vis mặc định 1 đi nhánh `pullingHand` với avatar | `detectArmTechniques:212–218` |
| 10. Dừng đủ lâu | Đếm ngay từ g khi `c < max(0.45h,1 m/s)`; cần `hold≥0.10fs` | Ngắn và còn mẫu sau hold thì bỏ. Ngắn do tới cuối video thì giữ nhãn với `cutOff=true` | `detectArmTechniques:219–224` |
| 11. Tay gần hông giữa | Bỏ nếu `−0.05<v.y−pelvis.y<0.20`, `abs(v.x−pelvis.x)<0.25` và `−0.05<v.z−pelvis.z<0.30`, đơn vị m | Ngoài hộp thì qua cổng này | `detectArmTechniques:222–224` |
| 12. Launch | Lấy frame có `a3` nhỏ nhất từ m đến `max(m,g−round(0.1fs))`, gồm hai đầu. Hòa lấy frame sớm | Nếu không còn khoảng, dùng m. Không có điều kiện riêng về visibility | `detectArmTechniques:225–230` |

Với fs=30 và h=4, g cần <1.8 m/s và ≤0.4 m/s hoặc không nhanh hơn min ba frame sau. Ba frame liên tục <1.8 đủ xác nhận hold, cửa sổ xét lỗi dài tối đa 11 frame gồm g. Ví dụ hai đỉnh 4 và 3: đáy 1.81 → chung, đáy 1.79 → tách. Một đỉnh 1.9 có thể tách hai cụm nhưng tự nó không tạo đòn. Tay chậm dưới ngưỡng bị bỏ; tay nhanh thiếu điểm dừng có thể dừng tại đáy dự phòng rồi thất bại ở hold, hoặc có nhãn nhưng thiếu chắc chắn nếu clip bị cắt.

### 4.2 Lọc sau khi đặt tên

- **Chồng với đá.** Bỏ tay nếu thời điểm dừng nằm trong `[kick.t0, kick.t1−0.03 s]`. Có thể mất kỹ thuật tay thật làm trong lúc đá.
- **Hai tay gần nhau về thời gian.** Sắp theo t. Tìm sự kiện đã giữ đầu tiên của tay khác có `|Δt|<0.10 s`. Giữ sự kiện nhanh hơn (hòa giữ sự kiện cũ) và bỏ lỗi tay còn lại của sự kiện giữ. Một đòn kép có thể chỉ còn một sự kiện.
- **Lấy đà.** Bỏ p nếu có sự kiện khác n đã gộp, bất kỳ tay nào, `n.t0≥p.t−0.05 s` và `n.t0−p.t<0.20 s` và `n.speed>1.5×p.speed`. Đây là heuristic lấy đà, khác mốc launch và có thể loại đòn liên tiếp thật.
- **Hai tay có cửa sổ dừng chồng nhau.** Sau bước trên, nếu tay khác có `extension≥150°` và hai đoạn `[t,tHold]` giao nhau (chạm biên cũng tính), tay đang xét được miễn lỗi tay còn lại. Không sinh nhãn hai tay.
- **Trình diễn.** Từ g tiến trong lúc `c[C]>0.25h`, `C−p<round(0.45fs)` và chưa tới cuối. `snap=clamp01((0.30−(C−p)/fs)/0.20)`. `power=round(100·min(1,(h/7.5)·(0.8+0.2·snap)))`. Đây là chỉ số trình diễn, không tham gia đặt tên hay giá lỗi. Nếu g đã muộn hơn giới hạn thì vòng lặp không lùi C về trước.

Nguồn `analyze.ts:32–42,168–199`, `techniques.ts:238–242`, `presentation.ts:4–13,21–43`.

## 5. Các phép đo và đặc tả từng nhãn

### 5.1 Định nghĩa chính xác các đặc trưng

Mọi x/y/z dưới đây dùng **avatar hệ cơ thể** trừ phép góc `a2/a3` và các phép về tay thu được ghi riêng. W, E, S, H, P, C lần lượt là cổ tay, khuỷu, vai cùng bên, đầu avatar, pelvis, ngực. `R_k=W_k−P_k`. `sg=+1` cho trái, `−1` cho phải. `high(k)=W_k.y−S_k.y`.

| Biến | Phép đo | Ví dụ, đơn vị | Giới hạn |
|---|---|---|---|
| dy, headDy, pelvisDy | Lần lượt `Wg.y−Sg.y`, `Wg.y−Hg.y`, `Wg.y−Pg.y` | W=1.20, S=1.32, H=1.68, P=1.00 → −0.12, −0.48, +0.20 m | Đầu và vai dựng bằng tỷ lệ avatar |
| rise | `(Rg−Rm).y` | y tương đối 0.16→0.43 = +0.27 m | Khác với chênh `high(g)−high(m)` khi thân/ngực đổi tư thế |
| top, bottom | max/min `high(k)` với `m≤k≤g` | −0.28, +0.02, −0.21 → +0.02 và −0.28 m | Một mẫu quá cao/thấp có thể quyết định |
| launch, across | `high(l)`, `−(Wl.x−Cl.x)·sg` | Trái, Wl.x−Cl.x=−0.09 → across=+0.09 m (lấn sang bên kia) | Chỉ vị trí tại l, không kiểm đã cắt qua đường giữa trong stroke |
| reach | `Wg.z−Sg.z` | 0.41−0.02=0.39 m | Tầm trước, không phải độ dài cánh tay |
| fwd và side | `(Rg−Rl).z`, `abs((Rg−Rl).x·ch)` | Δz=.30, Δx=.20, ch=.5 → 0.30 và 0.10 m | Trục yaw có thể đổi giữa hai frame; side giảm khi quay ngang |
| pointing | F=Wg−Eg, `Fz>abs(Fx) AND Fz>abs(Fy)` | F=(.10,.08,.22) → đúng | Hướng cẳng tay, không đo hướng nắm đấm |
| ext | max `straight(k)` trên `g..end`, khởi tạo 0 | 134°, 148°, 143° → 148° | Không lọc visibility ở bước nhận diện |
| sx | `(Rg−Rm).x·sg` | Tay phải tiến +0.12 m theo x cơ thể → sx=−0.12 m | Dấu vào trong theo tay, không đo đường cung |
| sweep | `dy−top` | dy=−.36, top=−.25 → −.11 m | Độ rơi tính từ điểm cao nhất, không bắt buộc quỹ đạo giảm đều |

Nguồn `techniques.ts:16,199–242`. Tầm lệch giữa khi chấm là `abs(W.x−C.x)·100`, khác across có dấu của launch. Ví dụ W.x=.14, C.x=.02 → 12 cm. Nguồn `judgeArm:173–179`.

**Góc khuỷu.** `jointAngle(S,E,W)=acos(clamp(dot(S−E,W−E)/max(10⁻⁶,|S−E|·|W−E|),−1,1))·180/π`. `a3` lấy ba điểm world đã làm mượt, dự phòng avatar; `a2` lấy ba điểm image đã hiệu chỉnh aspect với z=0, hoặc null. `straight=max(a3,a2??a3)`, `bent=min(a3,a2??a3)`. Ví dụ hình world với E=(0,0,0), S=(−.28,0,0), W=(.13,.225,0) cho khoảng 120°. Nếu hình chiều nhìn khác cho a2=170° thì straight=170°, bent=120°. Dùng straight cho ngưỡng tối thiểu nghĩa là chỉ một cách đọc cần đạt; dùng bent cho ngưỡng tối đa cũng vậy. Một khớp gập về phía camera có thể chiếu thành đường thẳng, còn một trục bị lỗi độ sâu có thể làm a3 quá gập. Vì vậy max/min dung thứ hai loại sai số nhưng có thể bỏ qua lỗi. Khi mẫu 2D hoặc 3D có vector lệch gần 0, sàn mẫu số giữ phép toán hữu hạn và kết quả có thể quanh 90° mà không có cờ riêng. `shownAngle` hiển thị làm tròn straight nếu a3>135°, còn lại hiển thị a3. Giá trị hiển thị có thể khác phép chấm. Nguồn `geometry.ts:7–12`, `limbs.ts:16–29`, `techniques.ts:121–124,165–169,225–228`.

**Tay thu và khoảng cách hai tay.** `pullingHand` dùng world lấy chênh cổ tay−hông cùng bên, đổi dấu y và z, nhân scale, xoay xz bằng `−heading`. Nếu không world thì trừ hai điểm avatar. Trả `high=100y` và `reach=100·hypot(x·q,z)`, q=1 khi `ch≥0.75`, q=0.3 nếu thấp hơn. Ví dụ x=.20, z=.15, y=.10 sau xoay/scale: trực diện reach=25 cm, góc ngang theo nhánh giảm reach≈16.16 cm, high=10 cm trong cả hai. `handsTogether` cần world, hai cổ tay vis≥0.5; đúng nếu khoảng cách world×scale <0.25 m hoặc khoảng cách cổ tay 2D <0.1×độ dài vector tổng hai vai trừ tổng hai hông (tức <0.2×chiều dài thân image). Ví dụ thân 0.40 chiều cao ảnh và cổ tay cách .07 thì đạt nhánh ảnh vì .07<.08. Hai cổ tay chồng hình có thể ở các độ sâu khác nhau. Nguồn `techniques.ts:127–153`, `stance-view.ts:33–37`.

### 5.2 Thứ tự quyết định

```mermaid
flowchart TD
  S["ArmShape tại g, l và cửa sổ"] --> H{"headDy > −.02, dy > .20, rise > .20?"}
  H -->|Có| HB["eolgulMakki"]
  H -->|Không| L{"low và đạt độ quét xuống?"}
  L -->|Có| LB["araeMakki"]
  L -->|Không| P{"Đạt một trong hai nhánh đấm?"}
  P -->|Có| Y{"dy > .06?"}
  Y -->|Có| PH["eolgulJireugi"]
  Y -->|Không| PM["momtongJireugi"]
  P -->|Không| B{"ext < 135°, abs(dy) < .25, reach > .08?"}
  B -->|Không| T["chigi · fallback"]
  B -->|Có| U{"pointing, bottom ≤ −.20, top ≤ dy + .06?"}
  U -->|Có| CH["chigi · nhánh đẩy từ thấp"]
  U -->|Không| BM["momtongMakki · xét thêm dir"]
```

```text
if headDy > −.02 AND dy > .20 AND rise > .20: eolgulMakki
low = pelvisDy < .05 OR dy < −.30
if low AND (sweep < −.20 OR (sweep < −.05 AND dy < −.35)): araeMakki
fromHip = launch <= −.20 AND across < .08
A = reach > .324 AND ext >= 140 AND fwd > .15
B = reach > .25 AND ext >= 110 AND fwd > .22 AND fwd > 1.2*side
if NOT low AND fromHip AND abs(dy) <= .30 AND (A OR B):
    if dy > .06: eolgulJireugi
    else: momtongJireugi
if ext < 135 AND abs(dy) < .25 AND reach > .08:
    if pointing AND bottom <= −.20 AND top <= dy+.06: chigi
    else: momtongMakki
else: chigi

if name == momtongMakki AND ch >= .6 AND abs(sx) > .10:
    dir = an if sx < 0 else bakkat
```

Nguồn `techniques.ts:65–91,225–242`. Các bảng sau cho ngưỡng trên shape đã qua cổng sự kiện. Ví dụ là hình học giả lập, thay từng tham số có ghi, không suy diễn kết quả detector từ một frame đứng yên. Các hình chiếu chỉ đánh dấu điểm đo.

### 5.3 `eolgulMakki` — đỡ thượng đẳng

| Điều kiện bắt buộc | Điểm đo | Ngưỡng |
|---|---|---|
| Tay gần cao độ đầu | Wg và H | headDy > −0.02 m |
| Tay cao hơn vai | Wg và Sg | dy > 0.20 m |
| Đi lên so với pelvis | Rm → Rg | rise > 0.20 m |

```text
     Wg •     ↑ rise (so với Rm)
     H  ○     ↕ headDy
     S  •     ↕ dy
     P  •        Wm tương đối Pm
```

Đạt cả ba thì dừng ngay cây phân loại. Bộ `(headDy,dy,rise)=(.02,.37,.30)` đạt, `(−.019,.349,.201)` sát ngưỡng vẫn đạt; `(−.02,.348,.30)` trượt đúng tại biên. Nếu dùng `dy=.24, headDy=−.11, rise=.35, ext=125, reach=.18, pointing=false` và không đạt đấm, cây cho `momtongMakki`. Không dựa góc hay hướng cẳng tay, tay chuẩn bị, đường giữa hoặc tay còn lại ở nhánh này. Giới hạn chính là đầu avatar và chiều đi lên, vì vậy động tác đưa tay lên có hình tương tự có thể cùng nhãn.

### 5.4 `araeMakki` — đỡ hạ đẳng

| Điều kiện bắt buộc | Điểm đo | Ngưỡng |
|---|---|---|
| Vị trí cuối thấp | Wg so với Pg hoặc Sg | pelvisDy <0.05 m **hoặc** dy <−0.30 m |
| Quét xuống | Wg so với high lớn nhất | sweep <−0.20 m **hoặc** (sweep <−0.05 m **và** dy <−0.35 m) |

```text
S • ── mốc vai       Wtop •
                     ↓ sweep
P • ── mốc hông      Wg   •
```

Sau khi trượt đỡ trên, `dy=−.42,top=−.10,pelvisDy=−.12` đạt nhánh sâu. `dy=−.351,top=−.300,pelvisDy=.02` cho sweep=−.051 và đạt nhánh nông. `dy=−.35,top=−.28,pelvisDy=.01` trượt nhánh nông vì dấu <. Với `dy=−.24,top=.03,pelvisDy=.06,ext=125,reach=.17,pointing=false,launch=−.10`, dù quét −.27 m, `low=false` và nhãn có thể là đỡ giữa. Hướng trong/ngoài, khuỷu và hình bàn tay không quyết định nhãn đỡ dưới.

### 5.5 `momtongJireugi` — đấm trung đẳng

| Điều kiện | Điểm đo | Ngưỡng |
|---|---|---|
| Cuối nằm ngoài vùng thấp và quanh vai | Wg, Sg, Pg | pelvisDy≥.05 m, `abs(dy)≤.30 m`, dy≤.06 m |
| Tư thế xuất phát | Wl, Sl, Cl | launch≤−.20 m, across<.08 m |
| Nhánh A | Wg−Sg, Rl→Rg và góc giữ | reach>.324 m, ext≥140°, fwd>.15 m |
| Nhánh B thay thế A | Như trên cộng độ đi ngang | reach>.25 m, ext≥110°, fwd>.22 m, fwd>1.2×side |

```text
nhìn cạnh        Sl •               Sg • —— z → Wg •
                  ↕ launch            tầm reach    E ∠
                 Wl • —— ΔR.z (fwd) ——→           •
nhìn trước       Cl • —— Δx có dấu —— Wl • (across theo bên tay)
```

Giả lập chung `headDy=−.35,pelvisDy=.22,launch=−.25,across=.02,pointing=false,dy=−.05`. A đạt với (reach=.40, ext=150, fwd=.18, side=.20), dù fwd không vượt 1.2×side. B đạt sát biên với (.251,110,.221,.18). Nếu dùng (.25,110,.221,.18) thì B trượt; A cũng trượt. Với (.35,109,.28,.10), đấm trượt, điều kiện đỡ trung đẳng có thể đạt. Điểm l không phải so trực tiếp với hông thật, cũng không xét ngón tay hoặc bắt buộc cẳng tay chỉ về trước.

### 5.6 `eolgulJireugi` — đấm thượng đẳng

Dùng cùng hình trục và hai nhánh ở [mục 5.5](#55-momtongjireugi--đấm-trung-đẳng), nhưng `.06<dy≤.30 m`. Điều kiện `pelvisDy≥.05`, `launch≤−.20`, `across<.08` và A hoặc B vẫn bắt buộc. Đỡ trên đã được kiểm trước. Mốc đầu không được dùng trực tiếp để xác nhận đấm thượng đẳng.

```text
Wg •  .06 < Wg.y−Sg.y ≤ .30 m   • H (chỉ ảnh hưởng nhánh ưu tiên đỡ trên)
Sg • ─────────────────────────
```

Với bộ chung mục 5.5 và nhánh A, dy=.16 đạt, dy=.0601 sát biên vẫn đạt, dy=.06 sang đấm trung đẳng. Nếu dy=.24, headDy=−.01 và rise=.30, cây chọn đỡ trên trước dù thỏa A và xuất phát. Giới hạn là độ cao relative vai; không thể xác nhận cao ngang mục tiêu thật.

### 5.7 `momtongMakki` — đỡ trung đẳng, `an`, `bakkat`

| Điều kiện | Điểm đo | Ngưỡng |
|---|---|---|
| Đủ hình học đỡ giữa | Góc giữ, Wg−Sg | ext<135°, `abs(dy)<.25 m`, reach>.08 m |
| Loại nhánh đẩy | Vector Wg−Eg và high trên đường | Cần **ít nhất một** trong `pointing=false`, `bottom>−.20 m`, `top>dy+.06 m` |
| Biến thể trung tính | Trục ngang ròng Rm→Rg | ch<.6 hoặc `abs(sx)≤.10 m` |
| Biến thể `an` | Trục ngang theo bên tay | ch≥.6 và sx<−.10 m |
| Biến thể `bakkat` | Trục ngang theo bên tay | ch≥.6 và sx>.10 m |

```text
           top •          y ↑
S • ───────────── Wg • ← mốc dy
                ↗  F=Wg−Eg
           Eg •
        Wm • ── Δx theo tay ── Wg •   (chiếu mặt trước)
```

Giả lập `launch=−.10, headDy=−.40, pelvisDy=.20, dy=0, reach=.20, ext=115, pointing=false, ch=.8` đạt đỡ giữa. Với `sx=0, −.15, +.15` lần lượt cho trơn, `an`, `bakkat`. Tại `ch=.60`, sx=−.1001 hoặc +.1001 m còn có hậu tố tương ứng, đúng ±.1000 m thì chỉ còn nhãn trơn; `ch=.59` cũng bỏ hậu tố dù `abs(sx)=.15`. `ext=134.9°,reach=.0801,dy=.2499` sát ba biên vẫn đạt nếu cây đã trượt các nhánh trên. `ext=135°` rơi về `chigi` với launch như trên. Nếu đặt `pointing=true,bottom=−.24,top=.03,dy=0` thì cho `chigi` dù đủ ba điều kiện đỡ giữa. Một đỡ đi chéo hoặc quay ngang có thể mất hướng; đỡ đi qua đường giữa rồi vòng lại có thể có sx nhỏ. Hậu tố không có bộ chấm riêng. Nguồn `techniques.ts:86–90,240–242`, `names.ts:10`, `choreography.ts:127–132`.

### 5.8 `chigi` — chém hoặc đánh gộp

| Đường vào nhãn | Điểm đo | Điều kiện |
|---|---|---|
| Nhánh đẩy | Wg−Eg, khuỷu giữ, Wg−Sg, quỹ đạo y | Qua cổng đỡ giữa, `pointing=true AND bottom≤−.20 m AND top≤dy+.06 m` |
| Fallback | Các điều kiện ở cây trên | Trượt cả đỡ trên, đỡ dưới, đấm và cổng đỡ giữa |

```text
          Eg • ——→ Wg •  Fz lớn hơn |Fx| và |Fy|
S • ── mốc vai    ↑    top không vượt điểm cuối quá 6 cm
        Wbottom •
```

Dùng bộ đỡ giữa ở mục 5.7, `F=(.10,.08,.22), bottom=−.24,top=.03,dy=0` đạt nhánh đẩy. `bottom=−.20,top=.06,dy=0` còn đạt đúng biên; `top=.0601` với các điều kiện còn lại giữ nguyên thành đỡ giữa. Fallback ví dụ `ext=145,dy=.02,reach=.24,launch=−.10,headDy=−.35,pelvisDy=.27`. Cùng hình đòn đấm nhưng khởi phát cao `launch=−.19`, ext=155° và các giá trị khác như nhánh A có thể cũng bị gọi `chigi`. Không có tiêu chí dương để xác nhận chạm bằng cạnh bàn tay, cổ tay, nắm đấm, đòn đánh đơn/kép. `other` chỉ có trong dữ liệu, không có giá trị ví dụ dương cho nhận diện trực tiếp.

### 5.9 Ma trận đối chiếu

Dấu — nghĩa là phép đo không phải điều kiện trực tiếp của nhánh đó. Tất cả nhánh sau vẫn chịu thứ tự ưu tiên ở mục 5.2. Đơn vị tọa độ là m, góc khuỷu là độ.

| Tiêu chí | eolgulMakki | araeMakki | momtongJireugi | eolgulJireugi | momtongMakki (+an/bakkat) | chigi nhánh đẩy |
|---|---|---|---|---|---|---|
| Launch so với vai | — | — | ≤−.20 | ≤−.20 | — | — |
| Lấn giữa ở launch | — | — | <.08 | <.08 | — | — |
| Cuối so với vai | >.20 | <−.30 là một cách low; <−.35 cho quét nông | [−.30,.06] | (.06,.30] | abs(dy)<.25 | abs(dy)<.25 |
| Cuối so với đầu | >−.02 | — | — | — | — | — |
| Cuối so với hông giữa | — | <.05 là một cách low | ≥.05 | ≥.05 | — | — |
| Đi lên so với hông | >.20 | — | — | — | — | — |
| Đi xuống từ top | — | <−.20 hoặc (<−.05 và dy<−.35) | — | — | — | — |
| Khuỷu giữ | — | — | A≥140° hoặc B≥110° | Như đấm giữa | <135° | <135° |
| Tầm trước | — | — | A>.324 hoặc B>.25 | Như đấm giữa | >.08 | >.08 |
| Tiến từ launch | — | — | A>.15 hoặc B>.22 và >1.2×side | Như đấm giữa | — | — |
| Cẳng tay chĩa trước | — | — | — | — | Loại nếu cùng bottom≤−.20 và top≤dy+.06 | Bắt buộc, cùng bottom≤−.20 và top≤dy+.06 |
| Dịch ngang ròng | — | — | — | — | Hậu tố khi ch≥.6 và abs(sx)>.10 | — |

Fallback `chigi` không có ngưỡng độc lập. Vị trí tay còn lại không chọn tên trong bất kỳ nhánh nào. Không có phép chấm chính xác quỹ đạo qua đường giữa hoặc góc cổ tay. Nguồn `techniques.ts:77–100,200–242`.

## 6. Độ tin cậy

`armSure` phân loại lại nhiều lần, thay từng trường một và giữ nguyên tất cả trường còn lại. Thử ±0.03 m độc lập cho từng `launch,dy,across,reach,top`. Nếu tên không kết thúc bằng `Jireugi`, thử thêm `ext±5°`. Kết quả đúng khi mọi lần đều giữ tên gốc. Không perturb `headDy,pelvisDy,rise,bottom,fwd,side,pointing`, visibility hoặc hướng `dir`. Ví dụ `dy=.061` của một đấm thượng đẳng có thể vẫn thuộc họ đấm khi perturb nhưng thành đấm trung đẳng ở dy=.031, nên `armSure=false`. Một đỡ cao với `headDy=−.019` vẫn có thể `armSure=true`, vì headDy không được thay đổi. Không có xác suất hoặc điểm confidence liên tục.

`Technique.confident = !cutOff && armSure(shape,name)`. Tên vẫn nằm trong kết quả khi false. `judgeArm` làm rỗng mọi lỗi kỹ thuật riêng của sự kiện đó. Điểm trình diễn vẫn dùng sự kiện và đối chiếu bài vẫn có thể dùng nó như ứng viên. Điều kiện chọn bài có thể nâng `confident` lên true rồi gọi lại `judgeArm`. Cờ `ScoreReport.reliable` chỉ dựa trên tổng số sự kiện tay và chân ≥5, độc lập với `confident` của từng đòn. `measurementCoverage` của report hiện tính từ tấn, không là độ tin cậy đòn tay. Nguồn `techniques.ts:93–100,156–164,219–242`, `analyze.ts:185–199,274–289`, `scoring.ts:57,160–169`.

`elbowNames` là tập tên khác tên gốc khi phân loại lại lần lượt với ext=100°, 120°, hoặc ext=180° **và** reach×1.3, fwd cộng 0.3×reach gốc. Nó không quyết định confidence. Nó được lưu để cho phép bài quyền đổi tên một số sự kiện đang chắc chắn. Một đấm sai có thể đi vào `chigi` ngay ở phân loại và không bị chấm theo góc đấm; bài quyền đôi khi phục hồi sự kiện, tùy nhịp và ứng viên. Nguồn `techniques.ts:236–242`, `analyze.ts:187–198`.

## 7. Chấm kỹ thuật và lựa chọn frame

### 7.1 Cửa sổ, thứ tự và các điều kiện miễn

- `window_` đổi `t,tHold` thành chỉ số bằng round rồi clamp về range. Duyệt tất cả frame trong khoảng đóng. `best` giữ frame hợp lệ có hàm `miss` nhỏ nhất; nếu bằng nhau giữ frame trước. Không có frame thỏa visibility thì bỏ tiêu chí. Để tìm góc thẳng nhất, lấy min của `−straight`; để tìm góc gập nhất, lấy min của `bent`. Kiểm chiều cao tay thu dùng `max(min−high,high−max)`; có thể âm khi nằm trong khoảng.
- Chấm theo thứ tự khuỷu min, khuỷu max riêng đỡ giữa, thấp, giữa, độ cao chuẩn đầu, guard, reach tay thu, high tay thu. Khi reach tay thu lỗi thì trả về ngay, bỏ high. Khi có lỗi, `tJudge` dùng thời gian lỗi **đầu tiên được thêm theo thứ tự tiêu chí**, có thể khác stop hoặc thời gian của các lỗi còn lại. Sau khi lọc miễn, mã giá 0 hay khử trùng, timestamp này không được tính lại. Khi không có lỗi từ `judgeArm` thì `tJudge=t`.
- Nếu `confident=false` bỏ tất cả lỗi riêng. Nếu **bất kỳ** frame trong cửa sổ có `handsTogether`, nhãn bắt đầu bằng `momtong` chỉ còn chấm khuỷu (hai biên với đỡ giữa). Các nhãn còn lại bỏ tất cả. Điều kiện này không yêu cầu tay chạm trong nhiều frame hoặc hai tay đều tạo stroke.
- Ngưỡng hình học chỉ chạy khi tham số và nhóm hoạt động. Visibility cổ tay quyết định các phép vị trí, visibility ba điểm quyết định phép khuỷu. Đo `guard` có nhánh dùng a3 của tay còn lại, nhưng bước chọn frame của guard chỉ kiểm visibility cổ tay còn lại. Lệch giữa cần thêm `|cos(heading)|≥0.75`; nếu cả cửa sổ nhìn xiên thì miễn.
- Lỗi tay còn lại có thể bị bỏ ở gộp sự kiện và ở hai cửa sổ tay chồng nhau (mục 4.2). Khi bài quyền gọi chấm lại, phép miễn ở `analyze.ts:196` tìm đối tác trong mảng đã gộp; chỉ có hai sự kiện và một bị bỏ thì không còn đối tác để tìm. Vì vậy lỗi đã miễn có thể xuất hiện lại. Chấm tạm còn xóa lỗi nếu `tHold` ở trong 0.30 s cuối dữ liệu, chỉ chấm bài quyền ở kết quả cuối.

Nguồn `techniques.ts:102–124,155–196`, `analyze.ts:164,169–199,270–284`, `scoring.ts:134–153`.

**Ví dụ giả lập.** Đấm giữa có ba frame hợp lệ ở 4.000, 4.033, 4.067 s. Góc straight lần lượt 142°, 156°, 151° mất lỗi min nhờ frame 4.033. Lệch giữa tương ứng 14, 14, 10 cm mất lỗi nhờ frame 4.067. Nếu cao độ thiếu 31, 38, 36 cm thì frame 4.000 đã qua ngưỡng >32 cm. Không có frame nào đồng thời đạt cả ba, nhưng không phát ba lỗi đó. Đổi lệch giữa thành 12, 15, 14 cm thì vẫn phát `d01_14` với 12 cm ở 4.000. Một frame chỉnh tay sau g có thể xóa lỗi, và một frame đạt đủ cho một tiêu chí. Khi clip dừng ngay sau đòn, g có thể là điểm dự phòng, cửa sổ bị cắt và cờ `cutOff` có thể miễn toàn bộ. Nếu phần cuối đủ hold, hệ vẫn chấm trên số frame thực có. Nguồn `techniques.ts:56–60,102–124,165–179,219–242`.

### 7.2 Phép đo dùng trong bảng chấm

Mỗi dòng áp dụng mặc định 0.1 điểm nếu lỗi được định giá. Tất cả có miễn chung ở mục 7.1. Trị số so ngưỡng là số thực; giá trị lỗi sau quyết định được làm tròn độ nguyên hoặc 0.1 cm. `slack=2 cm`, `noiseDeg=5°` ở bộ mặc định.

| Ký hiệu | Công thức và cách chọn frame |
|---|---|
| E↓ | `max(straight)` ở frame khuỷu thấy được, phát lỗi nếu nhỏ hơn ngưỡng dưới sau dung sai |
| E↑ | `min(bent)` ở frame khuỷu thấy được, phát lỗi nếu lớn hơn ngưỡng trên sau dung sai |
| L | `min(100·(S.y−W.y))` giữa frame cổ tay thấy được |
| C | `min(100·abs(W.x−chest.x))` chỉ frame cổ tay thấy được và ch≥.75 |
| H | `min(100·(head.y+.12−W.y))`, mốc danh định đầu avatar +12 cm |
| D | `min(pullingHand.reach)` của tay còn lại có thấy cổ tay |
| Y | `min(max(ymin−high,high−ymax))` của tay còn lại có thấy cổ tay |
| G | `min(max(reach−guard.max, a3≥150° ? 10−high : −Infinity))`, cổ tay còn lại thấy được |

Chấm G với `miss>2` nên một frame đạt khi reach≤64 cm **và** (a3<150° hoặc high≥8 cm). Lỗi hiển thị reach so với 62 cm kể cả khi hạng `10−high` mới là nguyên nhân. Với D, ngưỡng dùng **≥**. Với Y, đúng sát hai biên mở rộng cũng bị lỗi. Với L/C/H dùng **>**. Nguồn `techniques.ts:15,121–142,156–196`, `rules.ts:26–33,107–112,131–132`.

### 7.3 Bảng chấm riêng cho sáu nhãn gốc

| Momtong jireugi | Mã | Phép | Chuẩn danh định | Dung sai | Điều kiện trừ | Điểm | Miễn riêng ngoài mục 7.1 |
|---|---|---|---|---|---|---:|---|
| Duỗi khuỷu | d01_17 | E↓ | ≥160° | 5° | <155° | 0.1 | Vẫn chạy khi together |
| Độ thấp | d01_15 | L | ≤30 cm | 2 cm | >32 cm | 0.1 | Together |
| Lệch giữa | d01_14 | C | ≤9 cm | 2 cm | >11 cm | 0.1 | Together hoặc thiếu frame có ch≥.75 |
| Tầm tay thu | d01_21 | D | ≤25 cm | 2 cm | ≥27 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |
| Cao độ tay thu | d01_21 | Y | −12…28 cm | 2 cm | max sai lệch tốt nhất ≥2 cm | 0.1 | Như D; bỏ nếu D đã lỗi |

| Eolgul jireugi | Mã | Phép | Chuẩn | Dung sai | Trừ | Điểm | Miễn riêng |
|---|---|---|---|---|---|---:|---|
| Duỗi khuỷu | d01_17 | E↓ | ≥160° | 5° | <155° | 0.1 | Together |
| Lệch giữa | d01_14 | C | ≤9 cm | 2 cm | >11 cm | 0.1 | Together hoặc thiếu frame có ch≥.75 |
| Tầm tay thu | d01_21 | D | ≤25 cm | 2 cm | ≥27 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |
| Cao độ tay thu | d01_21 | Y | −12…28 cm | 2 cm | max sai lệch tốt nhất ≥2 cm | 0.1 | Như D; bỏ nếu D đã lỗi |
| Chiều cao cuối của đấm thượng đẳng | — | — | Chưa triển khai | — | — | — | Nhãn phân biệt bằng dy vẫn có ở nhận diện |

| Arae makki | Mã | Phép | Chuẩn | Dung sai | Trừ | Điểm | Miễn riêng |
|---|---|---|---|---|---|---:|---|
| Duỗi khuỷu | d01_17 | E↓ | ≥155° | 5° | <150° | 0.1 | Together |
| Tầm tay thu | d01_21 | D | ≤25 cm | 2 cm | ≥27 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |
| Cao độ tay thu | d01_21 | Y | −12…28 cm | 2 cm | max sai lệch tốt nhất ≥2 cm | 0.1 | Như D; bỏ nếu D đã lỗi |
| Cao độ cuối đỡ hạ | — | — | Chưa triển khai | — | — | — | Chỉ xuất hiện trong nhận diện |

| Eolgul makki | Mã | Phép | Chuẩn | Dung sai | Trừ | Điểm | Miễn riêng |
|---|---|---|---|---|---|---:|---|
| Cao độ cuối | d01_15 | H | thiếu ≤7 cm từ đầu+12 cm | 2 cm | thiếu >9 cm, tức W.y thấp hơn đầu+3 cm ở mọi frame hợp lệ | 0.1 | Together |
| Tầm tay thu | d01_21 | D | ≤25 cm | 2 cm | ≥27 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |
| Cao độ tay thu | d01_21 | Y | −12…28 cm | 2 cm | max sai lệch tốt nhất ≥2 cm | 0.1 | Như D; bỏ nếu D đã lỗi |
| Góc khuỷu đỡ trên | — | — | Chưa triển khai | — | — | — | — |

| Momtong makki, gồm an và bakkat | Mã | Phép | Chuẩn | Dung sai | Trừ | Điểm | Miễn riêng |
|---|---|---|---|---|---|---:|---|
| Gập khuỷu quá mức | d01_17 | E↓ | ≥80° | 5° | <75° | 0.1 | Vẫn chạy khi together |
| Khuỷu quá thẳng | d01_17 | E↑ | ≤135° | 5° | >140° | 0.1 | Vẫn chạy khi together, cùng mã E↓ |
| Tay đòn thấp | d01_15 | L | ≤30 cm | 2 cm | >32 cm | 0.1 | Together |
| Tay còn lại không thủ | d01_21 | G | reach≤62 cm, tay thả a3≥150° cần high≥10 cm | 2 cm | best miss>2 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |

| Chigi | Mã | Phép | Chuẩn | Dung sai | Trừ | Điểm | Miễn riêng |
|---|---|---|---|---|---|---:|---|
| Tay đòn thấp | d01_15 | L | ≤30 cm | 2 cm | >32 cm | 0.1 | Together |
| Tay còn lại không thủ | d01_21 | G | reach≤62 cm, tay thả a3≥150° cần high≥10 cm | 2 cm | best miss>2 cm | 0.1 | Together, gộp hoặc tay kia đang ra đòn |
| Khuỷu, hình chém/đánh riêng | — | — | Chưa triển khai | — | — | — | — |

Cách đọc Y với mặc định: nếu frame tốt nhất vẫn có high≤−14 hoặc high≥30 cm thì trừ. Nếu một frame đạt khoảng mở (−14,30) thì Y qua, miễn đang xét tới Y. Các tiêu chí tư thế chuẩn bị, góc cổ tay, hướng nắm đấm, hình bàn tay, đường cong quỹ đạo chuẩn, tay/chân kết thúc đồng bộ đều **chưa triển khai** với mọi nhãn. Vị trí cuối chỉ được kiểm bằng cao độ hoặc lệch giữa ở nhóm có khai báo. Tay còn lại có `guard` hoặc `hikite`, không có ràng buộc vị trí ngón tay. Nguồn `rules.ts:26–33,107–112,170–180`, `techniques.ts:155–196`.

## 8. Đối chiếu bài quyền

### 8.1 Cắt chuỗi và tìm cách căn chỉnh

`gradeForm` dùng tần số của Run. Với mỗi frame, tính tốc độ sai phân giữa hai frame lân cận cho bốn đầu chi so với pelvis (không dùng trung bình ba mẫu trong detector), tốc độ root camera và tốc độ đổi heading. Tổng hoạt động là `.6·max(hai tay)+.8·max(hai chân)+1.2·rootSpeed+.3·abs(Δheading)/dt`, làm mượt trung bình trong bán kính `max(1,round(.10fs))`. Mốc cắt là cực tiểu sớm nhất trong bán kính `max(2,round(.20fs))`, hoặc hai mép. Độ sâu đáy là min của đỉnh hai phía (tìm đến 1.5 s mỗi phía) trừ hoạt động tại đáy; giữ nếu >.35 hoặc là mép. Mốc cách nhau <.25 s cạnh tranh, giữ mốc có hoạt động thấp hơn, hòa giữ cũ. Nguồn `choreography.ts:17–59`.

`align` dùng quy hoạch động, xếp **các nhịp liên tiếp** lên **các đoạn liên tiếp**, cho phép bắt đầu/kết thúc giữa bài. Đo mức hoạt động bỏ lại bằng tổng tích lũy `max(act−1.2,0)/fs`. Chi phí vào từ nút hiện tại là `.8·busyBefore+.25·số nhịp bỏ đầu`. Một chuyển tiếp tối đa 6 s có chi phí:

| Hạng | Giá trị cộng vào chi phí |
|---|---|
| Nền, thời lượng, độ sâu cắt | `.6+.15·abs(log(max(.1,dur)/1.6))−.6·min(3,depth)` |
| Quá ngắn / quá dài | +5 nếu dur<.3 s; +.5·(dur−3.5) nếu dur>3.5 s |
| Thiếu hoạt động | +1.5 nếu đỉnh act<.8 |
| Dấu hiệu chân | Có đá mà peak chân<3.5 m/s, +1.5·min(2,số đá cần); không cần đá mà peak chân>7 m/s, +.6 |
| Số sự kiện đá | +1.2 mỗi thiếu, +1 mỗi thừa trong `(a,b]` |
| Xoay | Góc kỳ vọng tuyệt đối ≥90° và quay đo được <45°, +.5; không kỳ vọng xoay mà quay >135°, +.3 |
| Kết thúc | +.5·busyAfter + .25 mỗi nhịp bỏ cuối |

Backtrack từ đường có tổng nhỏ nhất. Cần ít nhất hai mốc, ít nhất 8 frame đầu vào và số đoạn khớp ≥min(4, số nhịp). Loại tay chưa đi trực tiếp vào hàm chi phí. Sau căn chỉnh, lấy khúc yên quanh mốc b với act<1, mở lùi ≤.20 s và tới ≤.80 s. Nếu tổng <.20 s chọn lại lo tối đa .10 s trước b trong đoạn, kéo hi tới khi span ≥.25 s hoặc hết clip. Các điểm này dùng cho bằng chứng tư thế và đọc tấn; quy tắc đá không được phân tích thêm. Nguồn `choreography.ts:62–121,159–184`.

### 8.2 Ghép chuyển động và tỷ lệ khớp

1. Ứng viên chưa dùng, `stop > a−.05 s` và `stop ≤ b+.25 s`. Duyệt kỳ vọng đá trước rồi tay, mỗi sự kiện chỉ dùng một lần trong toàn bài. Chọn greedy ứng viên tốt nhất cùng họ chi (tay/chân), ưu tiên ứng viên xuất hiện trước khi bằng điểm.
2. Cùng family được 1, cặp `blockMid–blockIn`, `blockMid–blockOut`, `blockIn–blockOut` và `punchMid–punchHigh` được .5, có `other` được .25 nếu không trùng, khác còn lại 0. Để **chọn** ứng viên, 0 chuyển thành .2, sai tay nhân .7; hệ số riêng cho đá là `.6+.4·min(1,height/1.2)`. Khi **ghi nhận** `matched` dùng similarity gốc, không giữ hệ số sai tay. `pick` cho đổi tên chỉ lưu nếu tay đúng hoặc kỳ vọng không chỉ định tay. `dir` tạo family in/out, nhãn đỡ giữa trơn tạo `blockMid`.
3. `evidence` xem frame giữa khúc yên và xét **một trong hai tay**, không gắn đúng tay kỳ vọng. Tư thế thấp là cổ tay dưới vai >.22 m (hoặc >.35 m theo nhánh đối chứng), tầm ngang với hông >.15 m và góc avatar ≥135°. Tư thế đưa ra là cổ tay >vai−.25 m và cách ngực trên xz >.30 m. Tư thế cao là cổ tay >đầu−.05 m. Đỡ thấp ưu tiên thấy thấp, nếu không mà đưa ra thì mâu thuẫn. Nhóm đấm và đỡ giữa ưu tiên thấy đưa ra, nếu không mà thấp .35 thì mâu thuẫn. Đỡ trên ưu tiên thấy cao, nếu không mà thấp .35 thì mâu thuẫn. Sau các nhánh này là unclear. Strike và other trả shows mặc định khi có frame.
4. Có ứng viên: tăng matched nếu similarity≥.5 hoặc là đá hoặc evidence=shows. Nếu không tăng partly; chỉ đặt clash khi evidence=contradicts, similarity=0 và hai base khác nhau (mọi đỡ chung base block, mọi đấm chung base punch). Thiếu ứng viên: lấy tốc độ đầu chi cao nhất ở `a+1..b`, chỉ tay kỳ vọng nếu biết bên. Nếu ≥1.5 m/s cho tay (≥2.5 đá), shows tính matched, còn lại tính partly. Tư thế này giúp nhịp đứng vững trước detector tay bị lọt, không tạo `Technique` mới.
5. `moves=(matched+.5·partly)/số mục kỳ vọng`, hoặc 1 nếu rỗng. `fits=1` nếu tấn đúng hoặc không yêu cầu; khi khác thì .6 nếu tấn không chắc, nếu chắc thì .5 cho hai loại cùng nhóm walking, .3 còn lại. Nhịp unseen nếu peak<.8 và không có ứng viên; match khi fits và moves đều ≥.9; close khi cả hai ≥.5; các trường hợp còn lại differs. `wrongMove` cần không unseen, fits≥.9, matched=0 và clash=true. Một nhịp có một tay đúng có thể che tay sai.
6. `share=(số match + số close)/số nhịp không unseen`, hoặc 0 nếu không có nhịp thấy. Mẫu số không bắt buộc chứa hết nhịp bài. Status swapped vẫn tính mẫu số nhưng không là match/close.

Nguồn `choreography.ts:123–155,159–240`.

### 8.3 Bài quyền đổi nhãn và kích hoạt chấm lại

`analyzeRun` chỉ xét khi `share≥ADOPT_SHARE=.80`. Lấy `picks` theo đúng `tip` và `t`, ánh xạ blockLow/Mid/In/Out/High, punchMid/High, strike về sáu tên gốc. `other` không ánh xạ. Với nhãn chưa chắc, kể cả `cutOff`, có thể nhận tên kỳ vọng ngay. Với nhãn chắc, nếu tên bằng nhau thì bỏ qua; nếu khác thì chỉ nhận khi tên nằm trong `elbowNames`, hoặc tên gốc là araeMakki, nhịp không yêu cầu blockLow và tên mới là momtongMakki/chigi. Khi tên đổi thì xóa `dir`. Cùng tên nhưng trước đó chưa chắc có thể nhận `confident=true` và chấm lại. Hệ giữ nguyên kết quả căn chỉnh, share và cờ wrongMove từ trước khi đặt lại tên, nên báo cáo có thể thể hiện một nhãn đã sửa cùng trạng thái nhịp cũ. Các cổng này không chứng minh nhãn kỳ vọng là kỹ thuật thực tế. Nguồn `analyze.ts:32–42,184–199`, `techniques.ts:236–242`.

### 8.4 Sai tay, sai hướng, thiếu, thừa và đảo nhịp

| Trường hợp | Hành vi hiện tại |
|---|---|
| Sai loại | Chỉ tạo `d03_05` từ wrongMove nếu có bài, share≥.8 và ≥6 nhịp thấy. Không dùng riêng confidence tay làm điều kiện phát lỗi. Không chọn bài thì không phát |
| Sai tay | Giảm điểm chọn ứng viên 30% và cấm lấy pick cho đổi tên. Vẫn có thể khớp nhịp. Chưa phát `d03_06` |
| Sai hướng | Hậu tố trung đẳng ảnh hưởng similarity; ngay cả in với out vẫn có .5 và tính matched. Hướng xoay bài ảnh hưởng chi phí căn chỉnh; chưa phát `d03_07` |
| Thiếu đòn | Không có ứng viên chỉ làm giảm moves hoặc dùng bằng chứng tốc độ. `findSkip` cố tìm **thiếu cả nhịp** (phân tích bên dưới), còn `formDeductions` có thể phát `d03_08` nếu FormResult chứa skipped và đủ wellRead |
| Thừa đòn | Sự kiện không được chọn có thể vẫn được chấm kỹ thuật riêng; việc dư tay không có hạng trừ trong moves và chưa phát `d03_09` |
| Đảo thứ tự | `markSwaps` với hai nhịp kề, có tay đầu tiên ở mỗi nhịp, khác base, không unseen và cặp chưa bị đánh dấu: cả hai tư thế phải không `shows` cho chính mình nhưng `shows` khi đối chéo. Đặt `swapped`, liên kết số nhịp, xóa wrongMove. `formDeductions` có ứng viên lỗi literal `swapped` ở nhịp sau nếu wellRead. Giá mặc định bằng 0 do mã không có trong bảng hoặc alias. Thứ tự giữa các tay trong cùng nhịp không được đối chiếu theo thời gian |

**Nhánh thiếu nhịp bất khả đạt theo cấu trúc hiện tại.** `findSkip` xét từ index 1 và cần ít nhất 4 nhịp tính từ ứng viên. Với mỗi nhịp kể từ ứng viên đến hết bài, yêu cầu có piece của chính nó và piece tiếp theo. So điểm tư thế tay +1/−1/0 và tấn +.5/−.5/0 để tìm tổng lợi ≥3, lấy lợi lớn nhất. Nếu tìm được sẽ chấm lại với một nhịp bị loại, chấp nhận khi còn ít nhất `pieces.length−1` nhịp. Tuy nhiên `pieces` là đoạn con liên tiếp xếp theo thứ tự nhịp gốc. Với **nhịp cuối cùng** trong vòng so sánh, nếu có piece thì nó là piece cuối nên `at+1` hết mảng; nếu không có thì index là undefined. Hai trường hợp đều làm `complete=false`. Đây là kết luận tĩnh về đường gọi bình thường, không dựa vào việc fixture có hay không có ví dụ thiếu. Một `FormResult` tạo bên ngoài với `skipped` vẫn đi qua hàm định lỗi. Nguồn `choreography.ts:168,227–239,243–275`, `deductions.ts:137–162`, `rules.ts:203–208,223–259,306`.

## 9. Danh mục lỗi và công thức tính điểm

### 9.1 Lỗi tay 0.1

| Mã | Tên lỗi | Áp dụng | Trạng thái | Đo và ngưỡng mặc định | Miễn / source |
|---|---|---|---|---|---|
| d01_13 | Sai vị trí chuẩn bị tay | — | Chỉ khai báo | Launch tham gia nhận diện, chưa có detector lỗi | `rules.ts:171`; `techniques.ts:83–84,228–234` |
| d01_14 | Sai vị trí kết thúc tay | Hai đấm | Chạy | Lệch giữa C>11 cm (9+2) | Visibility, ch≥.75, together, confidence; `techniques.ts:173–179` |
| d01_15 | Sai độ cao đòn tay | Đấm giữa, đỡ giữa, chigi, đỡ trên | Chạy | L>32 cm (30+2) hoặc H>9 cm (7+2) với đỡ trên | Visibility, together, confidence; `techniques.ts:173–179` |
| d01_16 | Sai quỹ đạo đòn tay | — | Chỉ khai báo | Tín hiệu quỹ đạo dùng nhận diện/đọc chuyển tiếp | `rules.ts:174`; `techniques.ts:229–241`; `handflow.ts:47–71` |
| d01_17 | Sai góc khuỷu tay | Hai đấm, đỡ dưới, đỡ giữa | Chạy | E↓<155/150/75° tùy nhóm, E↑>140° riêng đỡ giữa, dung sai 5° | Mục 7.3, vẫn xét together với hai loại momtong; `techniques.ts:161–170` |
| d01_18 | Sai góc cổ tay | — | Chỉ khai báo | Không ước lượng góc bàn tay | `rules.ts:176` |
| d01_19 | Sai hướng nắm đấm | — | Chỉ khai báo | `pointing` là hướng cẳng tay, không là hướng nắm đấm | `rules.ts:177`; `techniques.ts:230–234` |
| d01_20 | Sai hình dạng bàn tay | — | Chỉ khai báo | Không đọc ngón để chấm | `rules.ts:178`; `techniques.ts:129–152,156–196` |
| d01_21 | Sai vị trí tay thu về | Sáu nhãn | Chạy | D≥27, Y ngoài khoảng mở (−14,30), hoặc G>2 cm | Visibility, together, confidence và miễn tay đồng thời; `techniques.ts:181–195`; `analyze.ts:169–199` |
| d01_22 | Tay và chân kết thúc không đồng bộ | — | Chỉ khai báo | Có bộ lọc chồng với đòn đá và dời điểm bắt đầu đánh giá tấn; không so độ lệch thời điểm để trừ mã này | `rules.ts:180`; `analyze.ts:169,212–214` |

### 9.2 Lỗi tay 0.3

| Mã | Tên | Trạng thái | Khi trừ | Khi miễn hoặc không tới nhánh | Nguồn |
|---|---|---|---|---|---|
| d03_05 | Sai loại đòn tay | Có đường chạy với bài | wrongMove và wellRead | Không bài, chưa căn được, share thấp, <6 nhịp thấy, không clash hoặc có mục đã khớp | `choreography.ts:184–224`, `deductions.ts:142–154` |
| d03_06 | Sai tay thực hiện | Chỉ khai báo | — | Sai bên chỉ ảnh hưởng chọn ứng viên và adoption | `rules.ts:205`, `choreography.ts:193–203` |
| d03_07 | Sai hướng thực hiện đòn tay | Chỉ khai báo | — | Không sinh fault theo dir | `rules.ts:206`, `choreography.ts:127–132` |
| d03_08 | Thiếu đòn tay | Có hàm tạo lỗi nhưng upstream không thể tạo skipped theo luồng bình thường | wellRead, mỗi phần tử skipped → lỗi ở cuối nhịp trước hoặc giây 0 | Không phát do thiếu riêng một tay; mảng skipped rỗng trên đường căn chỉnh hiện tại | `choreography.ts:229–239,257–275`, `deductions.ts:156–160` |
| d03_09 | Thừa đòn tay | Chỉ khai báo | — | Ứng viên dư không có nhánh phạt | `rules.ts:208`, `choreography.ts:184–216` |

Hai mã được đánh dấu triển khai trong catalog là `d03_05` và `d03_08`. Tách **có handler** (2/5) khỏi **có tuyến chạy được từ kết quả căn chỉnh bình thường** (1/5). Lỗi `swapped` là ứng viên không được định giá, không tính thành mã tay 0.3 thứ sáu. Lỗi sai chân trước, hướng tấn và lệch trục thuộc nhóm khác. Nguồn `rules.ts:203–208,259–268`, `deductions.ts:142–162`.

### 9.3 Giá, chống trùng và điểm chung

`buildDeductions` tạo một nhóm lỗi per technique, gắn `techniqueIndex`, bắt đầu ở `tJudge`, kết thúc `tHold` cho tay. `applyLevels` tách mỗi issue thành một deduction, đổi alias cũ về mã chuẩn, tra `levelOf`, bỏ giá 0 và đổi 1/3 thành 0.1/0.3. Khóa chống trùng là `scope:mã` theo thứ tự holdIndex → techniqueIndex → `round(t×10)` nếu không có index. Gặp lại cùng mã trong scope thì giữ lần đầu; cùng mã của hai đòn khác index vẫn tính riêng. Các lỗi bài quyền thường ở scope thời gian, vì vậy hai ứng viên cùng mã trong một ô 0.1 s có thể bị gộp. Hai mã khác nhau cùng đòn cộng dồn. Ví dụ đấm giữa lỗi khuỷu, cao độ, lệch giữa và tay còn lại bị 4×.1=.4 theo mặc định; lỗi khoảng cách và độ cao tay thu cùng mã, với lỗi khoảng cách trả sớm. Không có trần điểm trừ riêng mỗi đòn hay mỗi loại tay. Nguồn `analyze.ts:164,199,278–289`, `deductions.ts:20–43,94–96,212–222`, `rules.ts:237–254,306`.

Điểm kỹ thuật toàn bài là `round1(max(0,4−sum(deductions.points)))` ngay cả trong chế độ tự do. Điểm trình diễn cộng riêng từ speed/power, nhịp và năng lượng rồi tổng làm tròn một chữ số. Nếu không có sự kiện, trình diễn bằng 0. Khi có sự kiện, từng mục nằm trong [0.5,2], với `band(x)=.5+1.5·clamp01(x)`. Speed/power lấy `(.6·q50+.4·q90−30)/55`, dùng chỉ số quantile `floor(p·n)` chặn biên. Nhịp lấy .5×tỷ lệ snap≥.5 và .5×flow (flow phạt hai sự kiện cùng đầu chi/cùng nhóm tay chân cách <.3 s hoặc bất kỳ cặp kề nhau cách >3 s). Năng lượng lấy .4×snap trung bình +.3×steadiness +.3×drop tấn đã chuẩn hóa. Lỗi chính xác không trừ trực tiếp khỏi điểm trình diễn. `summariseFaults` hiển thị tối đa ba mã có tổng điểm cao nhất rồi đến số lần. Nguồn `presentation.ts:13–43`, `scoring.ts:57–60,77–100,158–169`.

## 10. Cấu hình và các ngưỡng

Thứ tự lấy cấu hình trên web: bộ luật đang chọn → `cleanRules` khi đọc hoặc nhập (bổ sung mặc định theo từng khóa hợp lệ) → truyền vào phiên → tham số nhóm và khóa bật/tắt → dung sai hiện hành → giá mã lỗi. Thư viện mặc định có các nhóm và tham số tay bật, giá theo catalog. `activeParam` bỏ nhóm false/tham số off; `tolerance` lấy max, mặc định khi thiếu, và 0 nếu tắt. `levelOf` trả 0 nếu mã vắng. Bộ luật custom có thể đổi giá thành 0, 0.1 hoặc 0.3. Các mức giá là giá cuối, thay cả hằng MINOR/MAJOR gắn lúc tạo ứng viên. Danh mục detect có công tắc cho tấn, không có công tắc đặt tên tay; chỉnh mức cho tay, view mode và calibration không trực tiếp đổi hằng `armName`, có thể ảnh hưởng gián tiếp qua chấm hoặc chấm tấn dùng để căn chỉnh. Nguồn `storage/rule-sets.ts:14,17–38,51–79`, `session.ts:435–457,1143–1151`, `rules.ts:270–314`, `analyze.ts:165–199,278–289`.

| Giai đoạn | Hằng, biến hoặc biểu thức | Mặc định và đơn vị | Khi tăng / khi giảm | Nguồn |
|---|---|---|---|---|
| Đầu vào | NUM_LANDMARKS, STRIDE, samples tối thiểu | 33, 4, 10 mẫu; ảnh 33×3 | Kích thước schema; tăng/giảm mức samples làm chặt/nới cổng đầu vào | `types.ts:5–13`, `scoring.ts:137–149` |
| Theo dõi | minVis, maxGapS, minLenS | .5, .25 s, 2 s | minVis/minLen tăng bỏ nhiều đoạn hơn; maxGap tăng nối qua gap dài hơn, tăng nguy cơ giả chuyển động | `smoothing.ts:87–112` |
| Timestamp | Ngưỡng lấp, sàn dt, mặc định nếu không có hiệu | 1.5×dt, .001 s, 1/30 s | Tăng ngưỡng lấp thì nội suy ít; tăng sàn dt làm giảm fs tối đa | `smoothing.ts:5–9,94–106` |
| Lọc world | minHz/maxHz/beta, trần Nyquist thực hành, prefilter | 1/10 Hz/5, .45fs, min(4 Hz,.3fs) | Tăng cutoff hoặc beta bám chuyển động nhanh hơn và giữ nhiễu nhiều hơn; giảm làm mượt mạnh hơn | `smoothing.ts:12–29,59–80` |
| Lọc world | Trọng số vis và số frame tối thiểu để lọc | .4+.6×vis; 3 frame | Tăng hệ số hiệu dụng giữ thêm biến thiên ở khớp che; giảm cắt biến thiên mạnh hơn | `smoothing.ts:60–79` |
| Lọc image | TORSO_M, sàn thân ảnh | .5 m, .02 đơn vị ảnh | Tăng TORSO_M làm tăng tốc độ quy đổi cho lọc; tăng sàn giảm scale khi thân nhỏ | `smoothing.ts:115–139` |
| Góc lấy từ hai nguồn | Mẫu số sàn, clamp cos | 10⁻⁶, [−1,+1] | Sàn cao hơn làm góc tiến về 90° với xương suy biến; clamp giữ miền acos | `geometry.ts:7–12` |
| Tốc độ tay | Sai phân ±1, mean 3 mẫu | 2 khoảng dt trong lõi, 3 mẫu | Cửa sổ lớn hơn hạ đỉnh hẹp; nhỏ hơn nhạy nhiễu | `geometry.ts:18–26` |
| Heading | Bắt đầu pha chân, độ rộng pha, ngưỡng lệch, guard | .18 m, .20 m, 1.25 rad, atan2(±.16,.62) rad | Tăng 2 tham số chiều dài làm giảm lực pha ở cùng khoảng chân; tăng ngưỡng góc cho phép chân kéo hướng ở góc lệch lớn hơn | `skeleton.ts:22–47` |
| Heading | Bán kính median, cutoff | max(1,round(.15fs)), 2.5 Hz | Median lớn làm chậm đổi hướng ngắn; cutoff lớn làm theo nhanh hơn | `skeleton.ts:45–47` |
| Avatar | Vai ngang, tay trên, cẳng tay, ngang hông, các đoạn thân | .19, .28, .26, .10 mỗi bên, .30/.20/.055/.115 m | Tăng độ dài tay tăng tầm và tốc độ avatar cùng góc; tăng các đoạn thân đổi mốc ngực/đầu; giảm có tác động ngược | `skeleton.ts:7–8,65–81` |
| Avatar | Chân, mắt cá danh định, pelvis và lift | .45+.45 m; .08 m; pelvis danh định .98 m, clamp [−.35,+.08] quanh .98, lift+.03 m lọc 2 Hz | Tác động độ cao avatar và tỉ lệ tay thu; offset pelvis chung triệt tiêu khi trừ pelvis cùng frame | `skeleton.ts:7–8,55–81` |
| World scale | Chiều dài chân danh định, sàn dùng scale | .90 m, >.30 m | Tăng tử số tăng khoảng tay thu/hai tay; tăng sàn làm nhiều đoạn dùng 1 | `stance-view.ts:33–37` |
| Stroke | PEAK_FLOOR, MIN_ARM_PEAK, VALLEY | .8 / 2 m/s / .6 | Tăng floor/minPeak mất đỉnh nhỏ; tăng VALLEY tách cụm dễ hơn | `techniques.ts:14,21–48` |
| Stroke | Cập nhật last | ≥min(2 m/s,.45h) | Tăng cổng ít dời last bởi dao động nhỏ | `techniques.ts:38–41` |
| Stroke | Cửa sổ m và quiet | .6 s, đáy+.15 m/s | Tăng cửa sổ có thể tìm đầu xa hơn; tăng quiet thường dừng lùi sớm hơn trong quá trình tìm | `techniques.ts:49–52` |
| Stroke | Cửa sổ tìm g, cổng giảm tốc và kiểm đáy | round(fs) frame; <.45h, ≤max(.25 m/s,.1h), hoặc không vượt min 3 mẫu sau | Tăng giới hạn thời gian tìm xa hơn; nâng cổng tốc độ dễ chấp nhận g sớm hơn | `techniques.ts:53–58` |
| Stroke | HOLD_S, giới hạn tốc độ, thêm tối thiểu một mẫu | .35 s, ≤max(c[g]+.5,.8) m/s, +1 frame nếu có | Tăng độ dài/tốc độ giới hạn mở rộng cơ hội lấy frame tốt; giảm xét gần g hơn | `techniques.ts:59–60` |
| Sự kiện | Độ dời, xác nhận dừng | ≥.20 m, hold≥.10fs frame với c<max(.45h,1 m/s) | Tăng độ dời hoặc thời gian dừng bỏ đòn ngắn; tăng ngưỡng tốc độ giữ thì dễ đủ hold | `techniques.ts:208–224` |
| Sự kiện | Tay thu nhìn thấy | reach<22 cm; −12<high<35 cm | Nới hộp loại nhiều pha tay về hông hơn | `techniques.ts:215–218` |
| Sự kiện | Avatar dự phòng tay thu | hypot(ch·Δx,Δz)<.22 m; abs(Δy−.05)<.20 m; Δz<.15 m | Tăng bán kính, dải y hoặc giới hạn trước thì loại nhiều hơn | `techniques.ts:217–218` |
| Sự kiện | Hộp hông giữa | y∈(−.05,.20), abs(x)<.25, z∈(−.05,.30) m | Mở biên loại nhiều chuyển động gần hông hơn | `techniques.ts:223–224` |
| Launch | Khoảng trước g không tìm khuỷu gập nhất | round(.10fs) frame | Tăng làm frame launch phải sớm hơn | `techniques.ts:225–230` |
| Đỡ trên | headDy, dy, rise | >−.02, >.20, >.20 m | Tăng từng biên làm khó vào nhánh ưu tiên | `techniques.ts:78` |
| Đỡ dưới | low & sweep | pelvisDy<.05, dy<−.30; sweep<−.20 hoặc (sweep<−.05 và dy<−.35) m | Nới một biên dưới dạng < tăng tập phân loại; đổi LOW_SHOULDER .30 lên cao làm điều kiện dy<−LOW_SHOULDER chặt hơn | `techniques.ts:14,79–81` |
| Đấm | fromHip, max độ cao, tách hai đấm | launch≤−.20, across<.08, abs(dy)≤.30, thượng đẳng khi dy>.06 m | Nâng max abs hoặc across mở tập đấm; tăng .06 giảm nhãn thượng đẳng | `techniques.ts:83–85` |
| Đấm A | REACH×.6, góc, fwd | .54×.6=.324 m, ≥140°, >.15 m | Tăng đòi đưa xa/duỗi hơn | `techniques.ts:14,84` |
| Đấm B | reach, PUNCH_MIN_EXT, fwd, tỷ lệ hướng | >.25 m, ≥110°, >.22 m, fwd>1.2·side | Tăng làm mất các đấm cong, ngắn hoặc chéo nhiều hơn | `techniques.ts:74–75,84` |
| Đỡ giữa/chigi | Cổng giữa, điều kiện đẩy | ext<135°, abs(dy)<.25 m, reach>.08 m; bottom≤−.20 m, top≤dy+.06 m, Fz>cả abs(Fx), abs(Fy) | Tăng trần ext/abs(dy) mở nhánh đỡ giữa; tăng sàn reach đóng nhánh; nới điều kiện đẩy chuyển nhiều đỡ giữa sang chigi | `techniques.ts:86–90,234` |
| Hướng đỡ | ch, sx | ≥.6, abs(sx)>.10 m | Tăng làm ít hậu tố hơn; giảm làm dễ gán hướng hơn | `techniques.ts:240–242` |
| Tin cậy | Perturb độc lập | ±.03 m, ±5° (trừ nhãn đấm) | Tăng độ nhiễu thử thường làm ít nhãn chắc hơn, nhiều trường hợp miễn hoặc cần bài | `techniques.ts:93–100` |
| Đổi nhãn | elbowNames | 100°,120°,180°; nhánh cuối reach×1.3, fwd+.3×reach | Đổi tên ứng viên theo cây; tăng hệ số reach thường mở ứng viên đấm trong nhánh thử | `techniques.ts:237` |
| Phối hợp | Chồng đá, gộp hai tay, lấy đà, đối tác | −.03 s ở cuối đá; <.10 s; [−.05,.20) s với tỷ lệ >1.5; ≥150° | Tăng khoảng gộp bỏ nhiều đối tác; tăng tỷ lệ lấy đà loại ít; tăng góc đối tác miễn ít | `analyze.ts:36,168–199` |
| Miễn do dữ liệu | MIN_VIS, cos, q ngang, handsTogether | .5, .75, .3; <.25 m hoặc <.1 vector tổng thân 2D | Tăng visibility làm ít frame hợp lệ; tăng cos làm ít frame chấm lệch giữa; tăng q ngang hoặc giảm ngưỡng together làm ít trường hợp qua tiêu chí tay tương ứng | `limbs.ts:13–33`, `techniques.ts:131–152,178` |
| Tay thu/thủ và đòn | Tất cả chuẩn danh định | Các bảng mục 7.3, guard 62 cm, khuỷu thả 150° và high 10 cm, mốc H đầu+.12 m | Tăng cận dưới khuỷu làm chặt; tăng cận trên khoảng cách/độ thấp làm nới; tăng mốc H làm chặt đỡ trên; tăng high của guard làm chặt với tay duỗi | `rules.ts:26–33,107–112`, `techniques.ts:127–128,165–194` |
| Dung sai | camera.noiseDeg, camera.noiseCm | 5°, 2 cm, chỉnh trong [0,20], off=0 | Tăng ít lỗi hơn, giảm nhiều hơn; ranh giới dùng đúng <, >, ≥ ở mục 7 | `rules.ts:129–133,290–298` |
| Form | Hoạt động, mốc cắt, DP, bằng chứng, ghép, match và skip | Toàn bộ giá trị ở mục 8.1–8.4 gồm shortlist .05/.25 s, tỷ lệ .7, similarity 1/.5/.25/0, fallback .2 | Tăng cửa sổ ghép có thể nhặt nhầm sự kiện; tăng ngưỡng fit/moves làm match/close khó hơn; giảm ngưỡng speed thử làm nhịp dễ qua khi chưa có ứng viên | `choreography.ts:17–275` |
| Form | ADOPT_SHARE, MIN_SHARE, WELL_READ | .80, .50, .80 + ít nhất 6 nhịp | Tăng giảm số phiên được đổi nhãn hoặc phát lỗi bài; giảm làm dễ phạt hoặc ép tên từ căn chỉnh yếu | `analyze.ts:32–34,187`, `deductions.ts:137–159` |
| Điểm tạm | RUNNING_MARGIN_S | .30 s | Tăng trì hoãn lỗi gần mép clip | `analyze.ts:39,270–284` |
| Trình diễn | Ngưỡng snap, tốc độ chuẩn, trọng số, làm tròn | .25h; .45/.30/.20 s; 7.5 m/s; .8+.2×snap; mục 9.3 | Tăng tốc độ chuẩn làm giảm power; nâng ngưỡng .25h có thể kết thúc đo decay sớm hơn, tăng snap | `techniques.ts:238–242`, `presentation.ts:5–43` |
| Giá / hiển thị | Level, giới hạn, bucket, ngưỡng reliable, top | [0,1,3] phần mười; accuracy 4 điểm; bucket .1 s; 5 sự kiện; 3 lỗi tóm tắt | Tăng giá trừ nhiều hơn; tăng độ rộng bucket gộp nhiều hơn; tăng reliable đòi nhiều sự kiện hơn | `rules.ts:13–15,306`, `deductions.ts:17–43`, `presentation.ts:13`, `scoring.ts:57–60,77–100,164` |

Dấu `>` và `≥` khác nhau tại biên. Các tham số cm mặc định trong UI có bước 0.5 cm và thường có giới hạn [−100,300], còn độ có bước 1 và giới hạn [0,180] trừ các trường override như dung sai. `camera.clearDeg` và `camera.stanceTolerancePct` chỉ phục vụ tấn, không cộng vào ngưỡng khuỷu. Nguồn `rules.ts:17–22,129–133,290–314`, `analyze.ts:147–157`.

## 11. Kiểm chứng

### 11.1 Phát lại landmark có trong repo

Chạy trực tiếp `scorePoomsae` với [fixture Koryo](../../src/features/support/tools/poomsae/core/__fixtures__/koryo-run.json.gz), giải nén trong bộ nhớ và giải lượng tử như `koryo-run.test.ts:9–17` (world /1000, image /10000 và giữ aspect). Trong 1.801 frame có 1.738 mẫu mang đủ hai mảng. Kết quả một đoạn, fs≈29.985 Hz. Đọc `ArmShape` ngay trước `judgeArm` bằng instrument lúc nạp TypeScript trong bộ nhớ để nối đặc trưng từng sự kiện với kết quả cuối. Các trị số dưới đây làm tròn để đọc, việc so ngưỡng thực thi trên số chưa làm tròn.

| Chế độ | Sự kiện tay cuối | Phân bố nhãn gốc | Lỗi tay | Điểm kỹ thuật toàn bài / tổng |
|---|---:|---|---|---|
| Tự do | 41 | 16 chigi, 5 đấm giữa, 6 đỡ giữa, 13 đỡ dưới, 1 đỡ trên | 0 | 3.4 / 8.0 |
| Chọn Koryo | 41 | 12 chigi, 5 đấm giữa, 11 đỡ giữa, 12 đỡ dưới, 1 đỡ trên | 1 × d01_17, trừ 0.1 | 3.1 / 7.7 |

Koryo có 16 match, 12 close, 2 differs, share 28/30≈.9333; không có skipped hoặc wrongMove. Chênh tổng điểm kỹ thuật giữa hai chế độ còn có lỗi tấn. Fixture kiểm được hành vi phần mềm với một đường landmark có sẵn. Chưa có nhãn độc lập đủ để tính precision/recall, chưa chạy lại suy luận MediaPipe từ các tệp MP4 và chưa đo tác động thay camera trên cùng động tác. Không có đấm thượng đẳng trong lần phát lại này.

| Stop (s) | Tay | Nhãn thô → chọn Koryo | Số đo và điều kiện thực thi | Conf. thô → cuối | Lỗi tay và lý do |
|---:|---|---|---|---|---|
| 6.61997 | Phải | chigi → momtongMakki | dy=−.2571, pelvisDy=.0248, sweep=−.1061, ext=112.96°, reach=.3564; low nhưng sweep không đủ, abs(dy)>.25 nên fallback; dịch dy +.03 có thể vào đỡ giữa | false → true | Không lỗi, nhãn được chấm lại sau khi bài nhận pick |
| 8.68767 | Phải | chigi → chigi | ext=167.05°, reach=.5034, fwd=.3778; launch=−.1695 và across=.2907 đều không qua fromHip | true → true | 0 lỗi tay |
| 8.98782 | Trái | momtongJireugi → giữ | dy=−.1645, launch=−.3249, across=−.3363, reach=.4968, fwd=.6622, ext=173.17°; nhánh A qua | true → true | 0 lỗi tay, khuỷu không phát lỗi |
| 10.12172 | Phải | momtongMakki → giữ | dy=−.1104, reach=.3619, ext=116.39°, pointing=false, không phát hiện nhánh đấm | true → true | 0 lỗi tay |
| 15.89127 | Phải | araeMakki → giữ | dy=−.3561, pelvisDy=−.0481, top=−.0222, ext≈143.61°; cả hai frame giữ có handsTogether | true → true | 0 lỗi tay dù ext dưới 150°, do miễn together |
| 16.45822 | Phải | momtongMakki an → chigi | dy=−.0585, reach=.3184, ext=92.57°, pointing=false, dir=an; khi xét ext thử khác, `elbowNames` chứa chigi | true → true | 0 lỗi tay, xóa `dir` khi đổi tên |
| 17.79222 | Phải | araeMakki → giữ | dy=−.5194, pelvisDy=−.2430, top=.0324 → sweep≈−.5518; ext=161.92° | true → true | 0 lỗi tay |
| 24.3955 | Phải | momtongJireugi → giữ | dy≈−.1629, launch≈−.2456, across≈−.2963, reach≈.4355, fwd≈.3527, side≈.2543, ext≈122.41°. B qua vì .3527>1.2×.2543. Opposite chigi được gộp, tốc độ 2.68 <3.19 m/s | true → true | Không chấm khuỷu do max visibility của bộ ba ≈.131 <.5 |
| 27.03017 | Trái | chigi → momtongMakki | dy=−.1553, launch=−.1102, across=.2655, reach=.4831, fwd=.2942, ext=156.55°; đấm trượt fromHip, đỡ giữa trượt ext. Khi thử ext=100°/120° thì vào đỡ giữa | true → true | d01_17 ở 27.13022 s với bài, 141° >140°; tự do không phát lỗi |
| 40.33682 | Phải | eolgulMakki → giữ | headDy=−.01556, dy=.35683, rise=.52206 đều qua; mỗi frame giữ có handsTogether | true → true | 0 lỗi tay vì miễn together toàn bộ |

**Truy vết 27.03017 s:** m=803, p=807, g=810, l=806, end=817. Peak=5.6976 m/s; khúc giữ kết thúc 27.26362 s. `gradeForm` chọn `blockMid` cho tay trái và `analyzeRun` chấp nhận `momtongMakki` qua `elbowNames`. Khi chấm cận tối đa, frame tốt nhất là 813, với a3≈140.9812°, a2≈151.5514°, bent≈140.9812°, visibility bộ ba≈.784. Ngưỡng thật 135+5=140°, vậy tạo đúng 0.1 điểm. Kết quả không chứng minh đòn này đúng tên theo giám khảo; nó tái hiện thay đổi từ luật chọn bài và luật góc. Nguồn `techniques.ts:167–169,225–245`, `analyze.ts:187–197`, `koryo-run.test.ts:87–103`.

### 11.2 Kiểm tra thực thi và giới hạn test

- **Ví dụ giả lập.** Chạy chính phần thân `armName` và `armSure` biên dịch trong bộ nhớ. 23 case kiểm tên ở mục 5 và một case biến thiên confidence của đấm mặt đạt kết quả dự kiến. Đây là kiểm cổng nhận diện với đặc trưng đã đo, không phải 24 clip hoặc test từ đầu vào MediaPipe.
- **Bộ test hiện có.** Chạy `npm run test:unit -- --cache=false` với bốn tệp `core/forms.test.ts`, `core/koryo-run.test.ts`, `core/rules.test.ts` và `core/scoring.test.ts` (truyền đường dẫn đầy đủ dưới thư mục Poomsae). **65 qua, 5 lỗi**. Hai lỗi so baseline toàn bài khác về mã tấn, vẫn có `d01_17 @27.1` khi chọn Koryo. Hai lỗi yêu cầu ít nhất 4 tấn ngựa nhưng có 3; một lỗi chấm tạm thừa `d01_09 @22.8` và `d01_07 @39.4`. Ba tệp forms/rules/scoring qua toàn bộ.
- **Biến đổi fixture.** `koryo-run.test.ts:118–144,175–181,224–240` kiểm trường hợp đấm giữ khuỷu 120°, tay thu bị sửa lên ngực, gập khuỷu chỉ khi vung, đỡ giữa tay thẳng/hạ thấp, lỗi tạm và dữ liệu không ảnh. Các khung bị thay hình học trong test là dữ liệu tổng hợp từ fixture.
- **Thiếu phủ sau đổi mã.** Kiểm tra âm ở `koryo-run.test.ts:74–77,95–97` so khóa cũ như `punchBent`, `armBent` và `noHikite` với output canonical bằng bằng nhau chuỗi. Test có thể qua khi lỗi tương ứng xuất hiện. Map mã cũ đơn thuần vẫn có thể chọn nhầm lỗi đỡ giữa 27.13022 trong cửa sổ kiểm lỗi đấm 27.4±.6 s. Cần định danh sự kiện theo tay, tên và timestamp để kiểm lại. Nguồn `deductions.ts:25–39`, `rules.ts:237–241`.

## 12. Đánh giá và hướng cải thiện

FP là nhận nhầm hoặc phạt oan, FN là bỏ sót nhận diện hoặc bỏ sót mức phạt. Mức độ là đánh giá ảnh hưởng có thể có, không là tần suất đã đo. Các đề xuất dưới đây là thiết kế cho giai đoạn sau.

| Mã | Vấn đề | Nguyên nhân trong source | Tình huống | FP/FN | Mức | Đề xuất |
|---|---|---|---|---|---|---|
| A01 | Nhãn có thể quyết định trước môn chấm, hoặc bị đổi bởi bài | `techniques.ts:78–91,236–242`, `analyze.ts:187–198` | Fixture 27.030 s đổi từ chigi chắc chắn sang đỡ giữa và kích hoạt lỗi khuỷu | FP/FN nhãn hoặc điểm so với chuẩn người chấm chưa có | Cao | Giữ ứng viên và nhãn quan sát; lưu lý do/context áp dụng tiêu chí kỳ vọng để truy vết |
| A02 | Thiếu cả nhịp không tới điểm trừ | `choreography.ts:168,257–275` | Đã chứng minh tĩnh vòng so sánh luôn thất bại ở nhịp cuối | FN | Cao | Dùng chuyển tiếp bỏ một nhịp trong căn chỉnh, kiểm cả thiếu đơn lẻ và video cắt |
| A03 | Đảo nhịp phát hiện nhưng không định giá | `deductions.ts:154`, `rules.ts:259,306` | Có trạng thái swapped nhưng giá 0; cờ wrongMove bị xóa | FN | Cao | Xác định quy tắc tính phạt và kiểm kết quả từ detect đến pricing trước khi chọn mã |
| A04 | Đòn kép mất một tay hoặc được miễn quá rộng | `analyze.ts:169–184,196–199`, `techniques.ts:148–171` | Hai stop gần nhau, hai tay nhìn chồng trong một frame hoặc đoạn đá chồng tay | FN; có thể FP tay thu sau chấm lại | Cao | Giữ hai sự kiện và thông tin liên kết, tạo tiêu chí hai tay theo dữ liệu nhịp |
| A05 | Lấy đà và đòn chậm/không dừng khó tách | `techniques.ts:31–60,209–224`, `analyze.ts:181` | Đòn yếu cạnh đòn mạnh hoặc đường tay dài về gần điểm đầu | FP/FN | Cao | Benchmark ngưỡng theo nhịp, giữ độ dời và đường đi như hai đại lượng có thể quan sát |
| A06 | Góc camera và world gây sai phép đo | `skeleton.ts:30–53`, `limbs.ts:16–29`, `techniques.ts:215–235` | Đòn đưa theo độ sâu làm góc 2D trông thẳng; heading thay đổi khi xoay nhanh hoặc camera nghiêng | FP/FN | Cao | Hiệu chỉnh hướng camera và đánh giá sai số từng nguồn theo góc quay trên clip đã chú giải |
| A07 | Ngưỡng theo avatar và scale chân | `skeleton.ts:7–8,65–80`, `stance-view.ts:33–37`, `techniques.ts:131–152` | Tỷ lệ thân và tay khác nhau dù chiều dài chân bằng nhau | FP/FN | Vừa | Kiểm bộ mẫu nhiều vóc dáng, thử đơn vị tương đối theo vùng cơ thể của từng tiêu chí |
| A08 | Frame tốt riêng che khuất đồng thời | `techniques.ts:104–124,173–195` | Sửa mỗi lỗi tại một thời điểm khác trong đoạn giữ | FN nếu cần tư thế đúng đồng thời | Cao | Định nghĩa số frame đồng thuận hoặc đánh giá tư thế chung, lưu bằng chứng mỗi tiêu chí |
| A09 | Confidence bền ngưỡng có thể cao dù không chấm được | `techniques.ts:94–99,225–242` | Fixture 24.3955 s cho ext≈122.41° và tên chắc trong khi vis dưới ngưỡng chấm | FN điểm, độ chắc hiển thị khó diễn giải | Cao | Phân biệt độ ổn định của nhãn với mức quan sát theo phép đo và đưa lý do miễn vào kết quả |
| A10 | Không phân biệt chém/đánh hoặc hình bàn tay | `techniques.ts:86–91,129–153,156–196` | Đầu cẳng tay cùng vị trí, hình bàn tay khác | FN loại lỗi và kiểu đòn | Cao | Thu thập điểm bàn tay có gắn nhãn và xác định độ phân giải tối thiểu trước khi chấm |
| A11 | Hai hướng đỡ và sai tay có thể đều khớp nhịp | `choreography.ts:127–132,192–223` | Đỡ in được ghép out hoặc dùng tay đối diện | FN lỗi bài | Cao | Tách bằng chứng hướng và bên khỏi điểm chọn ứng viên, bổ sung test từng nhịp |
| A12 | Một chuẩn gộp cho nhiều động tác | `rules.ts:107–112`, `techniques.ts:158–194` | Đỡ `an`/`bakkat` cùng bộ đỡ giữa; chém/đánh cùng guard và giới hạn thấp | FN lỗi riêng | Vừa | Chỉ thêm chuẩn riêng sau khi nhãn quan sát phân biệt được và có fixture đủ mẫu |
| A13 | Kiểm tra âm dùng khóa cũ | `koryo-run.test.ts:74–77,95–97` | Đổi mã nhưng test tìm chuỗi alias | FN của test | Vừa | Kiểm bằng mã chuẩn và khớp sự kiện, bên tay, thời điểm |

### 12.1 Standards

Đối chiếu thay đổi tay từ upstream cục bộ `1e310a97c752d7b691bca8158a1929a2ebaedf23` đến snapshot phân tích. Mốc upstream dùng cho review bổ sung; toàn bộ đặc tả hiện trạng dựa trên HEAD. Không ghi nhận vi phạm bắt buộc trong `AGENTS.md` ở phần tay. Hai nhận định bảo trì:

1. **Possible Primitive Obsession.** `Issue.key: string` và các helper phát lỗi nhận chuỗi bất kỳ, trong khi danh mục có `FaultId`. Sai chính tả có thể biên dịch và âm thầm nhận giá 0. `techniques.ts:12–15,173`, `rules.ts:139–143,306`.
2. **Possible Duplicated Code.** `OTHER_HAND` lặp các alias `d01_21` đã có trong rules và được dùng ở ba chỗ lọc. Khóa phát lỗi mới có thể dùng chung một predicate dựa trên mã chuẩn. `analyze.ts:42,177,196,199`, `rules.ts:237–241`.

### 12.2 Spec

Các phát hiện so với yêu cầu “sai đòn, thiếu đòn, thừa đòn, sai tay và sai hướng”, “sai thứ tự” và “nguy cơ hệ thống sử dụng bài quyền để ép kết quả nhận diện” trong phần đối chiếu của đề bài:

1. **Thiếu tuyến phát lỗi thiếu đòn.** Handler có giá nhưng trạng thái skipped không sinh ra trên đường bình thường, mục 8.4.
2. **Đảo nhịp chỉ hiện trạng thái.** Giá của literal `swapped` là 0, mục 8.4.
3. **Đổi kiểu đòn thay đổi tiêu chí thực tế.** Fixture có thay đổi cả khi nhãn cũ đang chắc; các ngưỡng hình học trong `techniques.ts` không đổi so upstream, nhưng chuyển mã chuẩn và đầu vào đánh giá tấn trong căn chỉnh ảnh hưởng kết quả. Mục 8.3 và 11.1.
4. **Sai tay, sai hướng và thừa đòn chỉ được hỗ trợ một phần ở bước khớp hoặc chỉ khai báo.** Các mã tồn tại trong bảng giá, chưa có tuyến phát. Mục 8.2 và 9.2.

Các điểm trên mô tả hành vi so với phạm vi cần khảo sát. Nhánh thiếu nhịp và giá đảo nhịp có cùng hạn chế trên upstream. Thay đổi chuyên về tay trong diff chủ yếu là chuyển khóa legacy sang canonical và cách miễn lỗi tay còn lại, còn thay đổi phân loại tấn có thể gián tiếp đổi `fits`, share và việc adopt. **Standards: 2 nhận định, đáng chú ý nhất là lỗi đánh máy mã có thể làm mất điểm trừ. Spec: 4 phát hiện, đáng chú ý nhất là thiếu nhịp không tới đường trừ điểm.**

### 12.3 Thiết kế module cho giai đoạn tiếp theo

Interface từ `PoseSample[]` sang `ScoreReport` đã cho phép phát lại fixture và kiểm toàn chuỗi mà không phải chạy trình duyệt. Đây là seam có hai cách thực thi (scoring worker và đồng bộ) cùng một implementation chấm. Nên tận dụng seam này để so sánh behavioral parity theo cùng timestamp, luật và mẫu. Để tăng depth của module chấm tay, có thể giữ một interface hẹp trả sự kiện, nhãn quan sát, bằng chứng và lỗi. Tri thức về ngưỡng, visibility, cửa sổ và miễn lỗi nên có locality trong module chấm tay. Bài quyền có thể đưa yêu cầu đã căn chỉnh vào lần chấm và nhận lại lý do đổi tiêu chí, để người gọi không phải suy diễn từ các cờ ở nhiều chỗ. Chỉ mở seam mới nếu có cách đo thực sự khác cần thay thế; các ma trận ngưỡng ở tài liệu này phục vụ kiểm qua interface, không đòi xuất mọi hàm nội bộ.

## 13. Tổng kết

1. **6 tên nhận diện gốc**. Năm tên từ các điều kiện dương của đỡ hoặc đấm, `chigi` từ nhánh đẩy và fallback. Hai biến thể hướng đỡ giữa tạo tổng cộng 8 cách hiển thị.
2. **6 nhóm cấu hình chấm** do cùng `judgeArm` thực thi. Hướng `an`/`bakkat` dùng chung bộ chuẩn với đỡ giữa; `other` và đòn kép không có nhóm riêng.
3. **4/10 lỗi tay 0.1 đang chạy**. Với lỗi tay 0.3, **2/5 có handler hoặc được đánh dấu triển khai**, **1/5 có đường chạy từ kết quả căn chỉnh bình thường**.
4. **Nhận diện** phụ thuộc vào vận tốc cổ tay tương đối hông, đỉnh/đáy và giữ, cổng loại tay về hông, cao độ cổ tay, vị trí khuỷu gập nhất, tầm trước, góc khuỷu giữ, cẳng tay và độ dịch ngang. Bài quyền có thể đổi nhãn sau nhận diện.
5. **Trừ điểm kỹ thuật** phụ thuộc vào góc khuỷu, cao độ cuối, lệch đường giữa ở đấm và khoảng cách/cao độ tay còn lại. Visibility, khung giữ, confidence và miễn hai tay quyết định có đủ căn cứ áp quy tắc.
6. **Chưa tách được** chém với đánh, các dạng bàn tay, từng loại đòn kép, chuẩn quỹ đạo theo kiểu đòn và các hướng ngoài hậu tố đỡ trung đẳng. Dữ liệu bài quyền có thể mô tả nhiều token nhưng không bổ sung detector các biến thể đó.
7. **Vấn đề ưu tiên** là làm cho nhãn quan sát, kỳ vọng bài và tiêu chí đã áp dụng truy vết được; xử lý thiếu nhịp trong căn chỉnh; đo độ tin cậy và các pha hai tay bằng fixture có nhãn trước khi thêm mã lỗi hoặc nâng mức phạt.
