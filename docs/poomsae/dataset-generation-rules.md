# Quy tắc sinh dataset Poomsae (khung xương)

Tài liệu này dành cho công cụ AI sinh dữ liệu. Đầu ra phải đọc được bằng `train-poomsae-tcn.ipynb`.
Mô tả hình dạng từng kỹ thuật lấy từ `TaekLink-Poomsae-Standards-sidebar-fixed-scroll.html` (gọi tắt: **file chuẩn**). Phải đính kèm file này cho công cụ sinh.

## 1. Nhiệm vụ

Sinh các chuỗi khung xương **liên tục** của một người đánh quyền, nhìn từ **một camera cố định đặt trước mặt ở vị trí xuất phát**, kèm nhãn từng frame.
Dữ liệu sinh chỉ dùng để train, không bao giờ dùng để kiểm thử.

## 2. Định dạng file

Mỗi bộ là một thư mục `gen-<số>/` gồm:

### 2.1 `dataset_frames.csv` (một dòng cho mỗi frame)

| Cột | Quy định |
| --- | --- |
| `frame_id` | Duy nhất trên toàn bộ dữ liệu, ví dụ `GEN_0001_000000` |
| `video_id` | `GEN_0001`. **Bắt buộc bắt đầu bằng `GEN_`** |
| `sequence_id` | `SEQ_GEN_0001` |
| `subject_id` | `GENP_01`. Cùng một vóc dáng thì cùng mã |
| `frame_index` | Liên tục từ 0 |
| `timestamp_ms` | `frame_index * 1000 / 30` (30 fps) |
| `pose_detected` | `true` / `false` |
| `stance_label`, `stance_side`, `stance_phase`, `stance_event_id` | Tấn |
| `arm_label`, `arm_side`, `arm_phase`, `arm_event_id` | Tay |
| `kick_label`, `kick_side`, `kick_phase`, `kick_event_id` | Đá |
| `source_video_ids` | **Bắt buộc với dữ liệu sinh.** Danh sách `video_id` thật đã dùng làm gốc, cách nhau bằng `;`. Nếu chỉ dựng từ file chuẩn thì ghi `NONE` |

Cột `source_video_ids` dùng để loại dữ liệu sinh từ video kiểm thử khi đo. Khai sai cột này thì kết quả đo vô giá trị.

### 2.2 `pose_landmarks.csv` (33 dòng cho mỗi frame có pose)

`frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility`

- Đúng 33 điểm MediaPipe Pose, đúng thứ tự chỉ số 0–32. Số lẻ là bên trái cơ thể người tập, số chẵn là bên phải.
- `world_*`: đơn vị mét, gốc ở giữa hai hông, `y` **dương hướng xuống**, `z` âm là về phía camera. Đây là cột model dùng.
- `x, y`: toạ độ ảnh chuẩn hoá 0–1. `visibility`: 0–1.

### 2.3 `hand_landmarks.csv` (21 dòng cho mỗi bàn tay nhìn thấy)

`frame_id,hand,landmark_index,world_x,world_y,world_z`

- `hand` là `LEFT` hoặc `RIGHT` theo cơ thể người tập. Đúng 21 điểm MediaPipe Hand.
- Hình bàn tay phải đúng với kỹ thuật: `SONNAL_*` và `HANSONNAL_*` là tay đao (ngón duỗi khép), còn lại là nắm đấm theo file chuẩn.
- Bàn tay bị che thì không ghi dòng nào.

## 3. Bộ nhãn

Chỉ được dùng đúng các mã dưới đây. Không tự thêm mã.

**Tấn (`stance_label`)**: `MOA_SEOGI`, `NARANHI_SEOGI`, `AP_SEOGI`, `JUCHUM_SEOGI`, `AP_KUBI`, `DWIT_KUBI`, `YOP_SEOGI`, `BEOM_SEOGI`, `AP_KKOA_SEOGI`, `DWIT_KKOA_SEOGI`, `HAKDARI_SEOGI`

**Tay (`arm_label`)**: `ARAE_MAKKI`, `OLGUL_MAKKI`, `MOMTONG_MAKKI`, `MOMTONG_BAKKAT_MAKKI`, `HANSONNAL_MAKKI`, `SONNAL_MOMTONG_MAKKI`, `KEODEUREO_MOMTONG_MAKKI`, `MOMTONG_JIREUGI` (gồm cả Baro và Bandae), `OLGUL_JIREUGI`, `YOP_JIREUGI`, `DUJUMEOK_JECHO_JIREUGI`, `DEUNGJUMEOK_AP_CHIGI`, `OLGUL_BAKKAT_CHIGI`, `PALKUP_DOLLYO_CHIGI`, `PALKUP_YOP_CHIGI`

**Đá (`kick_label`)**: `AP_CHAGI`, `DOLLYO_CHAGI`, `YOP_CHAGI`

**Cả ba nhóm** còn có `NONE` (không thực hiện kỹ thuật nào thuộc nhóm đó) và `IDK` (bị che, không biết).

`KEODEUREO_MOMTONG_MAKKI` giống `SONNAL_MOMTONG_MAKKI` về đường tay, chỉ khác là nắm đấm thay vì tay đao.

## 4. Quy ước trái/phải (đã đối chiếu với 11 bộ thật)

| Trường hợp | `side` là |
| --- | --- |
| `AP_SEOGI`, `AP_KUBI`, `DWIT_KUBI`, `BEOM_SEOGI`, `AP_KKOA_SEOGI`, `DWIT_KKOA_SEOGI` | Chân **ở phía trước** |
| `YOP_SEOGI` | Bàn chân xoay sang bên |
| `HAKDARI_SEOGI` | Chân nâng lên |
| `MOA_SEOGI`, `NARANHI_SEOGI`, `JUCHUM_SEOGI` | `NONE` |
| Kỹ thuật tay | Tay thực hiện đòn (không phải tay thu) |
| `DUJUMEOK_JECHO_JIREUGI` | `NONE` (hai tay) |
| Đá | Chân đá |

- Nhãn `NONE` thì side `NONE`. Nhãn `IDK` thì side `IDK`.
- `LEFT`/`RIGHT` luôn là trái/phải **của người tập**, không phải của ảnh.

## 5. Phase, event và thời điểm

- Phase: `START`, `PREPARING`, `CHAMBER`, `EXECUTING`, `END`, `NONE`, `IDK`. Thứ tự trong một event: START → PREPARING → CHAMBER → EXECUTING → END, được phép bỏ bước giữa.
- Một lần thực hiện là một `event_id` (`S001…` tấn, `A001…` tay, `K001…` đá), **các frame liên tiếp nhau**, một nhãn, một side. Hai lần liên tiếp cùng kỹ thuật phải là hai `event_id`.
- Frame `NONE` và `IDK`: để trống `event_id`.
- Ba nhóm gán độc lập: cùng một frame có thể vừa `AP_KUBI`, vừa `MOMTONG_JIREUGI`, vừa `NONE` (đá).
- `IDK` chỉ dùng khi bị che thật. Không dùng cho đoạn chuyển động khó gán.
- Sau khi kết thúc đòn và giữ tư thế, vẫn ghi nhãn kỹ thuật đó với phase `END` cho đến khi bắt đầu đòn tiếp.

## 6. Yêu cầu về chuỗi

1. Mỗi chuỗi dài **15–60 giây**, chứa nhiều động tác nối tiếp, có đoạn chuyển tiếp và đổi hướng như khi đánh quyền. Không sinh clip rời một động tác.
2. Không nhảy khung. Không khớp nào di chuyển quá 0,25 m giữa hai frame liên tiếp, trừ cổ chân và cổ tay (tối đa 0,45 m).
3. Chiều dài xương không đổi trong một chuỗi (sai số ≤ 3%).
4. Chân trụ không trượt, không xuyên sàn.
5. **Không gắn cố định tay với tấn.** Mỗi kỹ thuật tay phải xuất hiện cùng **ít nhất 4 loại tấn** khác nhau (nếu đúng kỹ thuật), và ngược lại. Đây là nguyên nhân làm model cũ đoán tấn theo tay.
6. Phần lớn chuỗi theo bài Taegeuk; ít nhất 30% chuỗi ghép ngẫu nhiên để model không học thuộc thứ tự bài.

## 7. Độ đa dạng

| Yếu tố | Yêu cầu |
| --- | --- |
| Vóc dáng | ≥ 20 `subject_id`: cao thấp, tay chân dài ngắn, gồm trẻ em |
| Tốc độ | Một đòn 0,3–3 giây; thời gian giữ 0–2 giây |
| Hướng người | Đủ 8 hướng so với camera, gồm quay lưng |
| Thuận tay | `LEFT` và `RIGHT` mỗi bên 40–60% cho mọi kỹ thuật có side |
| Chất lượng | Có người làm chuẩn và người làm chưa chuẩn (đúng kỹ thuật nhưng nông, rộng, lệch), giữ nguyên nhãn kỹ thuật |
| Nhiễu | Rung nhẹ tự nhiên, `visibility` thấp ở khớp bị thân che, thỉnh thoảng mất bàn tay |

## 8. Số lượng

Mục tiêu đề xuất (chưa được thực nghiệm chứng minh là đủ): **mỗi lớp ≥ 200 event**, chia đều trái/phải. Bổ sung theo kết quả từng lớp sau mỗi lần train.

Số event thật hiện có trong 11 bộ:

| Lớp | Event | Lớp | Event |
| --- | --- | --- | --- |
| AP_KUBI | 79 | MOMTONG_JIREUGI | 47 |
| AP_SEOGI | 68 | ARAE_MAKKI | 30 |
| DWIT_KUBI | 28 | MOMTONG_MAKKI | 24 |
| NARANHI_SEOGI | 25 | MOMTONG_BAKKAT_MAKKI | 10 |
| MOA_SEOGI | 16 | OLGUL_MAKKI | 10 |
| BEOM_SEOGI | 6 | SONNAL_MOMTONG_MAKKI | 5 |
| DWIT_KKOA_SEOGI | 3 | HANSONNAL_MAKKI | 4 |
| JUCHUM_SEOGI | 2 | OLGUL_JIREUGI | 4 |
| YOP_SEOGI | 2 | DEUNGJUMEOK_AP_CHIGI | 3 |
| AP_CHAGI | 46 | DOLLYO_CHAGI | 6 |
| YOP_CHAGI | 4 | | |

Chưa có event thật nào: `AP_KKOA_SEOGI`, `HAKDARI_SEOGI`, `KEODEUREO_MOMTONG_MAKKI`, `YOP_JIREUGI`, `DUJUMEOK_JECHO_JIREUGI`, `OLGUL_BAKKAT_CHIGI`, `PALKUP_DOLLYO_CHIGI`, `PALKUP_YOP_CHIGI`. Ưu tiên sinh các lớp này và các lớp dưới 10 event.

Lưu ý: hai video kiểm thử khó chứa đủ mọi lớp. Lớp không có trong video kiểm thử thì **chưa được đo**, dù train tốt.

## 9. Không được làm

- Không chép, cắt ghép hay biến đổi dữ liệu của `V1VVXNEFT3B` (quyen_1(1)) và `V1VW1TCB803` (quyen_2) mà không khai trong `source_video_ids`. Nên tránh dùng hai video này làm gốc.
- Không nhân bản một chuỗi rồi chỉ thêm nhiễu. Việc tăng cường đã có trong notebook.
- Không tự lật gương: notebook đã làm.
- Không ghép hai đoạn bằng cách nối thẳng; phải có chuyển động chuyển tiếp.

## 10. Kiểm tra trước khi train

Cell "Kiểm tra dữ liệu" trong notebook dừng lại khi: sai mã nhãn hoặc side; event không liên tiếp hoặc lẫn nhãn; `frame_id` trùng; thiếu `source_video_ids` ở dữ liệu `GEN_`; frame có pose nhưng không đủ 33 điểm. Nó cảnh báo khi khớp nhảy quá ngưỡng ở mục 6 và in bảng số event mỗi lớp.

Máy không kiểm được hình dạng kỹ thuật. Bạn nên xem khung xương của một số chuỗi cho mỗi lớp mới trước khi đưa vào train.
