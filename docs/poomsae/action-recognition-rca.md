# Nhận diện kỹ thuật Poomsae: Root Cause Analysis và phương án cải tiến

Ngày 30/12/2026. Giai đoạn nghiên cứu: không sửa mã nguồn, không huấn luyện lại model.

Quy ước độ tin cậy: **[Đã xác minh]** là đo được hoặc đọc trực tiếp từ mã nguồn; **[Giả thuyết]** là cần thí nghiệm thêm.

## 1. Kết luận

Model kém trên bài quyền thật vì **được học một bài toán khác với bài toán lúc chạy**, không phải vì kiến trúc yếu. Có bốn nguyên nhân gốc, tác động khác nhau lên từng nhóm:

1. **Tấn sai chủ yếu do dataset.** Model học đoán tấn từ tay. Toàn bộ 500 clip `AP_SEOGI` đều đi kèm `MOMTONG_MAKKI`. Giữ nguyên chân, chỉ thay thân trên, E06 đổi từ 10% lên 81% đúng.
2. **Tay sai chủ yếu do cửa sổ thời gian.** Model học clip đã cắt sẵn một động tác, nhưng khi chạy phải nhìn 64 frame (2,1 giây), trong đó 95% cửa sổ chứa nhiều hơn một nhãn tay.
3. **Validation F1 ≈ 1,0 không đo khả năng tổng quát hóa.** Train và validation là các biến thể của cùng một số ít động tác trong cùng 11 video.
4. **Realtime tệ hơn upload do gán thời gian.** Dự đoán mô tả giữa cửa sổ nhưng được gán vào frame cuối. Bản upload bù bằng cách nhìn tương lai khoảng 1,3 giây.

Preprocessing, thứ tự landmark, label mapping và file ONNX **không phải** nguyên nhân: đã kiểm tra và khớp.

**Đề xuất:** làm lại dữ liệu từ video liên tục, dùng một model nhân quả nhỏ dự đoán từng frame (TCN), rồi giải mã theo trình tự bài quyền đã chọn. Thử nghiệm không cần huấn luyện cho thấy riêng bước giải mã đã nâng F1@50 của tấn từ 8,7 lên 73,4 (4 video, có giới hạn ở mục 7).

**Phát hiện đáng chú ý:** video Ground Truth `bo-so-1` (`V1VVXNEFT3B`) nằm trong dataset huấn luyện: 271 clip, trong đó 187 clip thuộc tập train. Model vẫn sai trên video đã học, nên kết quả hiện tại là cận lạc quan. Với người mới có thể còn kém hơn.

## 2. Kết quả ba model so với Ground Truth

747 frame, 30 FPS. Frame có nhãn `IDK` bị loại. Đây là file smoothed đã xuất.

| Model | Nhóm | Frame acc | Macro P | Macro R | Macro F1 | Edit | F1@10 | F1@25 | F1@50 | tIoU TB |
|---|---|---|---|---|---|---|---|---|---|---|
| E01 LSTM | Arm | 51,6 | 49,6 | 48,1 | 44,6 | 56,2 | 45,2 | 38,7 | 19,4 | 0,22 |
| E03 Transformer | Arm | 60,5 | 62,7 | 61,0 | 60,1 | 53,8 | 61,9 | 47,6 | 23,8 | 0,37 |
| E06 Hybrid | Arm | 62,2 | 68,5 | 66,2 | 61,8 | 65,0 | 66,7 | 61,1 | 38,9 | 0,42 |
| E01 LSTM | Stance | 41,6 | 68,8 | 67,1 | 57,1 | 33,3 | 42,9 | 42,9 | 14,3 | 0,31 |
| E03 Transformer | Stance | 60,5 | 64,6 | 79,8 | 63,6 | 38,5 | 44,4 | 38,9 | 27,8 | 0,44 |
| E06 Hybrid | Stance | 45,2 | 52,4 | 56,1 | 48,4 | 50,0 | 30,8 | 23,1 | 15,4 | 0,21 |
| E01 LSTM | Kick | 95,2 | 84,4 | 94,7 | 88,5 | 33,3 | 50,0 | 50,0 | 25,0 | 0,57 |
| E03 Transformer | Kick | 93,8 | 80,0 | 92,0 | 84,6 | 100 | 100 | 100 | 100 | 0,58 |
| E06 Hybrid | Kick | 92,2 | 76,5 | 88,5 | 80,9 | 100 | 100 | 100 | 50,0 | 0,49 |

Kick chỉ có 2 sự kiện trong video này, và 91% frame là `NONE`. Không nên kết luận nhóm này đã tốt.

### Theo từng lớp (Precision/Recall/F1, %)

| Nhóm | Lớp (số frame GT) | E01 | E03 | E06 |
|---|---|---|---|---|
| Arm | ARAE_MAKKI (121) | 39/80/52 | 53/72/61 | 57/92/70 |
| Arm | MOMTONG_JIREUGI (238) | 53/34/41 | 53/41/46 | 90/37/52 |
| Arm | MOMTONG_MAKKI (80) | 84/34/48 | 46/49/48 | 65/100/78 |
| Arm | OLGUL_MAKKI (71) | 0/0/0 | 85/46/60 | 66/27/38 |
| Arm | NONE (143) | 72/93/81 | 77/97/86 | 66/76/70 |
| Stance | AP_SEOGI (409) | 100/13/23 | 99/35/51 | 87/45/60 |
| Stance | AP_KUBI (179) | 42/56/48 | 50/84/63 | 35/14/20 |
| Stance | NARANHI_SEOGI (91) | 82/100/90 | 65/100/79 | 44/65/52 |
| Stance | NONE (68) | 52/100/68 | 44/100/62 | 45/100/62 |
| Kick | AP_CHAGI (68) | 69/94/80 | 61/90/73 | 55/84/66 |

### Sai ở đâu, khi nào, vì sao

Các ô là số frame trong confusion matrix.

| Lỗi | Bằng chứng | Nguyên nhân |
|---|---|---|
| `AP_SEOGI` → `AP_KUBI` | E01 140, E03 150, E06 47 trên 409 | Shortcut tay → tấn (RC1) |
| `AP_SEOGI` → `YOP_SEOGI` | E01 129 | Shortcut; `YOP_SEOGI` chỉ có 2 sự kiện thật, 1 người |
| `AP_SEOGI` → `NONE` | 64 / 82 / 84 | `NONE` của tấn gần như chỉ xuất hiện cùng đòn đá, nên lan ra quanh cú đá |
| `AP_KUBI` → `JUCHUM_SEOGI` | E06 94 trên 179, cuối bài (frame 616–747) | Mẫu `JUCHUM` có thân trên không khớp video nguồn |
| `MOMTONG_JIREUGI` → `ARAE_MAKKI` | 122 / 72 / 60 trên 238 | Hai động tác liền nhau nằm chung cửa sổ (RC2) |
| `OLGUL_MAKKI` → lớp khác | E01 đúng 0 trên 71, 32 frame thành `PALKUP_DOLLYO_CHIGI` | Cửa sổ lẫn cú đá kế tiếp; lớp đích không có sự kiện thật đã gán nhãn |
| Đòn đá bắt đầu sớm | Lệch biên bắt đầu 11–18 frame | Cửa sổ dài trùm lên giai đoạn trước cú đá |

Biên của các sự kiện khớp được lệch trung vị 8–18 frame lúc bắt đầu và 1–22 frame lúc kết thúc.

## 3. Lỗi đến từ khâu nào

Tôi cô lập từng khâu bằng chính module `preprocessing.py` và `temporal_smoother.py` của backend.

| Bước | Arm | Stance | Kick | Ý nghĩa |
|---|---|---|---|---|
| Clip validation chạy qua backend (E01/E03/E06) | 100% | 100% | 100% | Preprocessing và ONNX khớp |
| Cắt sẵn đúng biên GT, 11 video, E01 / E03 | 75% / 77% | 55% / 59% | 75% / 76% | Lỗi còn lại dù cắt hoàn hảo: do dữ liệu và model |
| Cắt sẵn đúng biên GT, video 1, E06 | **94%** | **39%** | 2/2 | Tay gần như đúng khi cắt chuẩn; tấn thì không |
| Trượt W=64, căn giữa, video 1, E06 (raw, frame acc) | 63–69% | 44–49% | 92–93% | Mất mát do cửa sổ trộn |
| Trượt W=64, gán frame cuối (realtime), E06 | **26–27%** | 37–38% | 87% | Mất mát thêm do trễ |

Khoảng giá trị ở hai dòng cuối là do dùng stride 8 trên landmark GT hoặc stride 4 trên landmark trong file zip.

**Raw so với Smoothed.** Tôi phát lại pipeline từ landmark trong file zip và khớp 89–100% nhãn đã xuất. Smoothing giảm nhấp nháy nhưng **không phải nguồn lỗi chính**: frame acc thay đổi trong khoảng từ +2,0 đến −8,8 điểm khi căn giữa. E06 Arm bị thiệt nhất (69,4 → 60,6). Phần sai chính đã có sẵn ở raw.

**Threshold 0,45 không lọc được lỗi.** 47% dự đoán tay sai của E01 vẫn có confidence ≥ 0,8 (E06: 40%).

## 4. Nguyên nhân gốc

### RC1. Dataset tạo shortcut và thiếu mẫu độc lập — Nghiêm trọng [Đã xác minh]

**Tấn bị buộc vào tay.** Do giới hạn 500 mẫu mỗi nhãn, phần tấn dư bị đổi thành `IDK`. Hậu quả là 41% clip không có nhãn tấn, và `AP_SEOGI` chỉ còn đi với một kỹ thuật tay.

Accuracy `AP_SEOGI` khi cắt đúng biên, 67 sự kiện:

| Tay đi kèm | n | E01 | E03 | E06 |
|---|---|---|---|---|
| MOMTONG_MAKKI | 14 | 50% | 86% | 86% |
| ARAE_MAKKI | 16 | 0% | 0% | 6% |
| MOMTONG_JIREUGI | 14 | 0% | 7% | 14% |
| OLGUL_MAKKI | 8 | 0% | 12% | 12% |

Thí nghiệm can thiệp, giữ nguyên chân và chỉ thay thân trên:

| Thay đổi | Số cặp | E01 | E03 | E06 |
|---|---|---|---|---|
| Tay khác → `MOMTONG_MAKKI` | 104 | 0 → 19% | 6 → 51% | 10 → 81% |
| `MOMTONG_MAKKI` → `ARAE_MAKKI` | 56 | 50 → 5% | 86 → 21% | 86 → 32% |

Các cặp dùng chung một số sự kiện nên không độc lập hoàn toàn, nhưng hướng tác động nhất quán ở cả ba model.

**Số lượng mẫu lớn chỉ là bề ngoài.** 12.200 clip bắt nguồn từ 11 video của 5 người.

| Lớp | Sự kiện thật có nhãn | Clip train |
|---|---|---|
| YOP_SEOGI, JUCHUM_SEOGI | 2 mỗi lớp | 500 mỗi lớp |
| DEUNGJUMEOK_AP_CHIGI, DWIT_KKOA_SEOGI | 3 mỗi lớp | 500 mỗi lớp |
| HANSONNAL_MAKKI, OLGUL_JIREUGI, YOP_CHAGI | 4 mỗi lớp | 500 mỗi lớp |
| 6 lớp tay và 2 lớp tấn (dưới đây) | **0** | 500 mỗi lớp |

Tám lớp không có sự kiện nào mang nhãn đó trong 11 video nguồn: `DUJUMEOK_JECHO_JIREUGI`, `KEODEUREO_MOMTONG_MAKKI`, `OLGUL_BAKKAT_CHIGI`, `PALKUP_DOLLYO_CHIGI`, `PALKUP_YOP_CHIGI`, `YOP_JIREUGI`, `AP_KKOA_SEOGI`, `HAKDARI_SEOGI`.

**[Giả thuyết]** Phần lớn các lớp này là khung xương ghép. Khoảng cách tới đoạn gần nhất trong video nguồn cho thấy một nửa cơ thể khớp còn nửa kia thì không: `HAKDARI_SEOGI` thân trên 0,04 nhưng chân 0,39; `YOP_JIREUGI` chân 0,06 nhưng thân trên 0,31. Lớp thật thường khoảng 0,06 ở cả hai. Riêng `KEODEUREO` khớp cả hai, nên có thể là đoạn `IDK` được gán nhãn lại. Dataset không có metadata nguồn gốc, cần người tạo dữ liệu xác nhận.

### RC2. Huấn luyện phân loại clip, khi chạy lại là phân đoạn luồng liên tục — Nghiêm trọng [Đã xác minh]

| | Huấn luyện | Inference |
|---|---|---|
| Đầu vào | Clip một động tác, 19–49 frame (TB 32,5) | 64 frame liên tục bất kỳ |
| Trục thời gian | **Kéo giãn** lên 64 | Không kéo giãn |
| Nội dung | 1 nhãn mỗi nhóm | 95% cửa sổ có trên 1 nhãn tay; 72% với tấn; 28% với đá |
| Nhãn dự đoán | Cả clip | Không xác định là frame nào |
| Chuyển tiếp | Không có mẫu | Có liên tục |

Hai hệ quả:

- Cùng một động tác xuất hiện chậm khoảng 2 lần so với tốc độ model thấy khi train chỉ do phép kéo giãn.
- `NONE` của tay chỉ được học từ đòn đá và tấn nghi lễ, không phải từ chuyển tiếp giữa hai kỹ thuật.

**Notebook đã phát hiện lỗi này nhưng không dùng để chọn model.** Streaming benchmark của chính nó cho mean F1 chỉ 0,20–0,33, trong khi mục chọn model xếp hạng theo Validation ≈ 1,0.

**Rút ngắn cửa sổ không đủ để sửa.** W=32 nâng F1@50 của kick từ 22 lên 57 (E01, 11 video), nhưng Arm gần như không đổi (22,8 → 22,4).

### RC3. Validation không độc lập — Nghiêm trọng [Đã xác minh]

- Cả 5 người và 11 video đều có mặt ở cả train lẫn test. Chia theo người hoặc video bị notebook báo không khả thi, rồi tự chuyển sang nhóm near-duplicate.
- Ngưỡng near-duplicate quá chặt (cosine 0,9995) nên các biến thể cùng gốc vẫn rơi vào hai tập.
- Lân cận gần nhất của clip validation trong train cách trung vị 0,037 chiều dài thân, và 97,6% thuộc cùng video.
- **Chỉ cần tra lân cận gần nhất đã đúng 95,5% tay, 100% tấn, 100% đá**, không cần model học gì.
- Vì mọi kiến trúc đều đạt khoảng 1,0, bảng so sánh E01–E08 không cho biết kiến trúc nào tốt hơn.

### RC4. Gán thời gian và độ trễ — Cao [Đã xác minh]

- Backend gán kết quả vào frame cuối cửa sổ (`session_pipeline.py`).
- Frontend khi `compensateDelay` dời lùi 31 + 7 = 38 frame, tức khoảng 1,3 giây (`timeline-reconciler.ts`). Upload dùng tương lai, realtime thì không: hai chế độ không cho cùng kết quả.
- Độ trễ nhận diện raw, tính từ lúc bắt đầu sự kiện: tay 23–26 frame (khoảng 0,8 giây), đá 18–22 frame, tấn 27–41 frame. Smoothing thường cộng thêm 1–6 frame.
- 14–33% sự kiện tay phát hiện được chỉ hiện ra **sau khi động tác đã kết thúc**; 1–4 trên 16 sự kiện bị bỏ lỡ hoàn toàn.
- Suy luận chỉ mất 1–16 ms. Độ trễ đến từ thiết kế cửa sổ, không phải từ tốc độ model.

### RC5. Lệch miền dữ liệu pose — Trung bình

- **[Đã xác minh]** Ba video quay từ trình duyệt rung hơn tám video xử lý bằng `gpu-pose-batch.py`: gia tốc landmark trung vị 0,011–0,022 so với 0,004–0,009. Pipeline GPU có bộ lọc One-Euro, trình duyệt thì không.
- **[Đã xác minh]** Benchmark của notebook: nhiễu nhẹ làm F1 của E01 và E03 giảm từ 1,0 xuống 0,54 và 0,41, còn E05 và E06 (không dùng velocity) vẫn 1,0. Velocity là kênh dễ vỡ.
- **[Giả thuyết]** Điều này góp phần làm video 1–2 kém. Cần trích lại cùng video bằng cả hai pipeline để đo riêng.

## 5. Tính nhất quán Training–Inference

| Hạng mục | Kết quả |
|---|---|
| Landmark, thứ tự, world coordinates | Khớp |
| Chuẩn hóa hông, thân; bone parent; mean/std | Khớp |
| Savitzky-Golay, nội suy khoảng trống | Khớp |
| Label mapping, ONNX | Khớp (lệch logit ≤ 2e-6) |
| Landmark GT và landmark lúc infer | Lệch trung vị 1,25 cm, không trễ frame |
| Độ dài và tỉ lệ thời gian | **Không khớp** (RC2) |
| Cách gán nhãn theo thời gian | **Không khớp** (RC4) |
| Cửa sổ tính theo số frame thay vì theo giây | **Rủi ro**: camera 15 FPS thì 64 frame thành 4,3 giây |
| Causal | Model nhìn hai chiều trong cửa sổ; chỉ cửa sổ là causal |

## 6. Danh sách vấn đề theo mức độ

| Mức | Vấn đề |
|---|---|
| Nghiêm trọng | RC1 shortcut tay–tấn; quá ít sự kiện thật; 8 lớp không có sự kiện thật |
| Nghiêm trọng | RC2 lệch bài toán clip và luồng liên tục |
| Nghiêm trọng | RC3 validation không độc lập, chọn model dựa trên số đó |
| Cao | RC4 realtime lệch thời gian; upload và realtime khác kết quả |
| Cao | Model không dự đoán trái/phải: file xuất luôn ghi `side = NONE`. Không thể chấm sai bên |
| Cao | `phase` trong file xuất chỉ là frame đầu/cuối của đoạn, không phải dự đoán |
| Cao | Notebook V5 còn lỗi (xem dưới) |
| Trung bình | File xuất thay `LOW_CONFIDENCE` bằng nhãn raw và kéo nhãn đầu về frame 0, che mất độ không chắc chắn |
| Trung bình | RC5 lệch pipeline pose; velocity dễ vỡ |
| Trung bình | GT video 8, 9, 10 có rất nhiều `IDK` ở tay (63%, 48%, 73%), chưa dùng để đánh giá tốt được |
| Thấp | Cửa sổ theo frame, không theo thời gian |

**Notebook V5 causal: đúng hướng nhưng chưa nên chạy.** Nó đã chuyển sang dự đoán từng frame và causal. Tuy nhiên nó vẫn dùng dataset clip hiện tại, nên giữ nguyên RC1. Clip dài nhất chỉ 49 frame, vì vậy vị trí 49–63 của cửa sổ không bao giờ có dữ liệu thật khi train, trong khi lúc chạy lại đọc đúng vị trí 63.

## 7. Thử nghiệm giải mã theo bài quyền

Người dùng biết trước mình đánh bài nào, nên thứ tự động tác là thông tin có sẵn. Tôi dùng output của E03 và E06 hiện có (W=32, căn giữa) cùng `poomsae_templates.csv`, rồi tìm cách chia đoạn khớp nhất bằng quy hoạch động. Trung bình trên Taegeuk 1 (video 1, 11) và Taegeuk 2 (video 2, 3), 7 lượt chạy:

| Nhóm | Cách giải mã | Frame acc | Edit | F1@10 | F1@50 |
|---|---|---|---|---|---|
| Arm | Tự do | 65,3 | 30,3 | 42,7 | 32,0 |
| Arm | Theo bài | **76,3** | **86,8** | **78,3** | **61,5** |
| Stance | Tự do | 41,6 | 21,4 | 20,3 | 8,7 |
| Stance | Theo bài | **78,3** | **93,6** | **90,6** | **73,4** |
| Kick | Tự do | 93,9 | 66,4 | 73,2 | 66,6 |
| Kick | Theo bài | 94,2 | 100 | 85,7 | 74,3 |

Giới hạn cần hiểu đúng:

- Bốn video này đều có trong tập train, và cách chạy này nhìn toàn bộ video (chế độ upload).
- Edit cao một phần vì thứ tự đã được cho trước. F1@50 phản ánh đúng hơn vì đo vị trí thời gian.
- **Căn theo bài không tự phát hiện võ sinh làm sai.** Nó trả lời "động tác thứ k nằm ở đâu". Việc đúng hay sai phải kiểm tra riêng bằng xác suất model và luật hình học.

### Lõi chấm điểm theo luật đã có sẵn

`src/features/support/tools/poomsae/core` đã có `scorePoomsae()` dùng chung cho upload và camera, kèm căn chỉnh theo bài. Đây là nền tốt cho phần chấm điểm, nhưng **chưa đủ để thay model nhận diện**. Chạy không cho biết bài, không dùng ảnh:

- Tấn đúng 9/18, 13/20, 9/25, 15/23 lần giữ tấn trên video 1, 2, 3, 11.
- Tay đúng 5/16, 6/11, 6/11, 7/16 sự kiện.
- Lỗi chính là `AP_SEOGI` → `NARANHI_SEOGI` (22 lần) và `AP_KUBI` → `AP_SEOGI` (12 lần).

Dù vậy tín hiệu hình học là có thật. Trên từng sự kiện ở pha giữ tấn, độ cao hông so với chiều dài chân tách `AP_SEOGI` và `AP_KUBI` với AUC 0,98. Với `AP_KUBI` và `DWIT_KUBI`, đặc trưng tốt nhất trong bốn đặc trưng đơn giản chỉ đạt 0,66, nên cần thêm hướng bàn chân và phân bố trọng tâm, hoặc dùng model.

## 8. Đánh giá kiến trúc

| Kiến trúc | Phù hợp với TaekLink |
|---|---|
| LSTM, Transformer phân loại clip (E01, E03) | Không, vì sai dạng bài toán. Backbone vẫn dùng lại được nếu đổi sang dự đoán từng frame |
| ST-GCN và Hybrid (E02, E04–E08) | Mã hóa không gian tốt: E06 đạt 94% tay khi cắt đúng. Chậm hơn khoảng 16 lần trên CPU |
| **Causal TCN nhiều đầu ra** | **Phù hợp nhất để bắt đầu**: nhỏ, streaming được, độ trễ kiểm soát được |
| GRU/LSTM một chiều có trạng thái | Phương án đối chứng rẻ, nên chạy song song |
| MS-TCN, ASFormer, DeST | Dành cho tinh chỉnh khi upload; bản gốc nhìn toàn video, không causal |
| Deep Learning kết hợp giải mã theo luật | **Nên dùng**, bằng chứng ở mục 7 |

Tài liệu liên quan:

- [MiniROAD (ICCV 2023)](https://openaccess.thecvf.com/content/ICCV2023/papers/An_MiniROAD_Minimal_RNN_Framework_for_Online_Action_Detection_ICCV_2023_paper.pdf): chỉ ra chính sự lệch train–inference là trở ngại của RNN cho nhận diện online, và RNN tối giản train đúng cách ngang hoặc hơn các phương pháp lớn.
- [DeST](https://arxiv.org/pdf/2312.05830): trên bộ khung xương LARa, MS-TCN đạt F1@50 39,6 và MS-GCN 43,6. Tác giả cho rằng mô hình hóa không gian khớp là cần thiết, nên giữ một lớp graph nhẹ là hợp lý.
- [ASFormer](https://arxiv.org/pdf/2110.08568): Transformer cho phân đoạn hành động.
- [Li và cộng sự](https://arxiv.org/pdf/1909.13155), [Souri và cộng sự](https://arxiv.org/pdf/1904.03116): giải mã Viterbi theo thứ tự hành động cho trước.
- [Luo và cộng sự, Sensors 2023](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10575175/): 16 động tác poomsae từ **40 chuyên gia**, so với 5 người hiện nay của TaekLink.

Tôi đọc các bài này qua kết quả tìm kiếm, chưa đọc toàn văn. Số liệu khác dataset nên không so trực tiếp với TaekLink.

## 9. So sánh phương án

Cột độ chính xác là **dự báo**, trừ chỗ ghi "đã đo".

| Phương án | Độ chính xác | Độ trễ | Chi phí train | Tài nguyên chạy | Tổng quát hóa | Độ phức tạp |
|---|---|---|---|---|---|---|
| A. Chỉnh smoothing, W=32, model cũ | Thấp; kick tăng, tấn không sửa được (đã đo) | Giảm ít | Không | Như cũ | Không đổi | Thấp |
| B. A + giải mã theo bài (upload) | Khá; F1@50 tấn 73, tay 62 (đã đo, video đã học) | Cả video | Không | Thêm không đáng kể | Bị giới hạn bởi model | Thấp–TB |
| **C. Dữ liệu liên tục + causal TCN từng frame + giải mã theo bài** | **Cao nhất trên chi phí** | Mục tiêu ≤ 0,35 giây | Thấp | CPU, dự kiến vài ms | Tốt nếu thêm người | Trung bình |
| D. C + lớp graph nhẹ | Có thể hơn C ở tấn | Như C | TB | TB | Có thể tốt hơn | TB |
| E. C + tinh chỉnh kiểu MS-TCN/ASFormer cho upload | Biên chuẩn hơn | Chỉ upload | TB | TB | Như C | Cao |
| F. Đổi sang model lớn, giữ dataset | Không giải quyết RC1–RC3 | Tùy | Cao | Cao | Kém | Cao |

**Chọn C.** Làm B trước vì nhanh và dùng lại được trong C. Chỉ nâng lên D nếu D thắng C trên người chưa từng thấy. Không làm F.

## 10. Kiến trúc Shared Core

```mermaid
flowchart LR
  V[Upload Video] --> P[Pose cùng một cấu hình]
  C[Camera] --> P
  P --> F["Lưới thời gian 30 Hz"]
  F --> X[Đặc trưng causal]
  X --> M["Causal TCN: tay, tấn, đá, bên, biên"]
  M --> D["Bộ giải mã theo bài, trễ cố định L"]
  D --> E[Sự kiện kỹ thuật]
  E --> S[Luật chấm điểm]
  D -. chỉ upload, ghi nhãn riêng .-> R[Tinh chỉnh offline]
```

Nguyên tắc:

1. **Một luồng xử lý.** Upload chỉ là phát lại frame nhanh hơn realtime. Cùng landmark phải cho cùng sự kiện, không phụ thuộc kích thước batch.
2. **Thời gian tính bằng mili giây.** Resample về 30 Hz trước khi vào model.
3. **Dự đoán có frame đích rõ ràng.** Output tại thời điểm `t` mô tả frame `t − L`. Bắt đầu với L = 6 frame (0,2 giây).
4. **Hai trạng thái sự kiện:** `provisional` để hiển thị ngay, `confirmed` để chấm điểm. Đã confirmed thì không sửa.
5. **Tách nhận diện khỏi chấm điểm.** Mỗi bước trả về cả "bài yêu cầu gì" và "model thấy gì". Hai giá trị khác nhau là ứng viên lỗi, không bị giải mã che đi.
6. **Đặc tả đặc trưng có phiên bản**, đi cùng file ONNX và có test đối chiếu train–backend.
7. **Giữ lại** `poomsae/core` cho chấm điểm; thay đầu vào phát hiện của nó bằng sự kiện từ bộ giải mã.

Hợp đồng sự kiện đề xuất:

```text
{ step, head, label, side, phase, start_ms, end_ms,
  confidence, expected_label, observed_label, status }
```

## 11. Roadmap và tiêu chí nghiệm thu

Mỗi giai đoạn chỉ qua khi đạt tiêu chí. Các ngưỡng là đề xuất và nên chốt lại sau baseline ở Giai đoạn 0.

**Giai đoạn 0 — Thước đo**
- Đưa bộ đánh giá phân đoạn (frame F1, Edit, F1@k, biên, độ trễ) vào repo, chạy trên cả 11 video.
- Hoàn thiện nhãn `IDK` của video 8–10; hai người gán độc lập ít nhất 2 video.
- *Đạt khi:* hai người gán thống nhất F1@50 ≥ 90; lệch biên trung vị ≤ 3 frame.

**Giai đoạn 1 — Cải thiện không cần train (phương án B)**
- Giải mã theo bài cho upload, cấu hình thời gian chung, ngừng che `LOW_CONFIDENCE`.
- *Đạt khi:* tái lập kết quả mục 7 (F1@50 tấn ≥ 70, tay ≥ 60 trên 4 video); upload và phát lại realtime khớp 100% ở chế độ causal.

**Giai đoạn 2 — Dataset V2**
- Cắt cửa sổ trực tiếp từ video liên tục, có chuyển tiếp thật và nhãn từng frame.
- Khôi phục nhãn tấn đã bị đổi thành `IDK`. Loại 8 lớp chưa có sự kiện thật cho tới khi quay bổ sung.
- Ghi nguồn gốc cho mọi mẫu tăng cường: `source_event_id`, `is_synthetic`.
- Quay thêm người, góc máy và trình độ, kể cả bài làm sai. Mốc đầu: ≥ 20 người, ≥ 30 sự kiện thật mỗi lớp từ ≥ 8 người.
- *Đạt khi:* không người, video hay sự kiện gốc nào nằm ở hai tập; mỗi tấn chính đi với ≥ 4 kỹ thuật tay nếu bài quyền cho phép.

**Giai đoạn 3 — Huấn luyện**
- Causal TCN và GRU làm đối chứng; sau đó thêm graph nhẹ. Ưu tiên joint và bone; velocity chỉ thêm nếu có lợi.
- Tăng cường: đổi tốc độ, xoay, rung, và ghép chéo thân trên với chân để phá shortcut.
- Đánh giá bằng leave-one-subject-out; chọn model theo F1@50 trên luồng liên tục.
- *Đạt khi, trên người chưa từng thấy:*

| Chỉ số | Arm | Stance | Kick |
|---|---|---|---|
| F1@50 tự do | ≥ 65 | ≥ 70 | ≥ 80 |
| F1@50 khi biết bài | ≥ 80 | ≥ 85 | ≥ 90 |
| Lệch biên trung vị | ≤ 5 frame | ≤ 6 frame | ≤ 4 frame |

- *Kiểm tra shortcut:* lặp lại thí nghiệm hoán đổi thân trên; accuracy tấn đổi ≤ 5 điểm.

**Giai đoạn 4 — Tích hợp Shared Core**
- *Đạt khi:* độ trễ từ lúc đủ bằng chứng tới sự kiện confirmed p95 ≤ 350 ms; xử lý mỗi frame p95 ≤ 33 ms; kết quả không đổi khi camera chạy 15, 24 hoặc 30 FPS (F1@50 lệch ≤ 3 điểm).

**Giai đoạn 5 — Thử với huấn luyện viên**
- *Đạt khi:* phát hiện ≥ 90% động tác sai cố ý với tỉ lệ báo nhầm ≤ 5%; điểm tương quan với trọng tài ≥ 0,8.

## 12. Còn chưa biết

- Hiệu năng trên người mới: **chưa đo được** với model hiện tại vì cả 5 người đều có trong train.
- Mức đóng góp riêng của việc lệch pipeline pose.
- Nguồn gốc chính xác của 8 lớp nghi là ghép.
- Độ chính xác của phương án C: chỉ biết sau khi huấn luyện.
- Độ trễ của giải mã theo bài khi chạy trực tuyến: mục 7 mới chạy trên toàn video.
- Chưa chạy thử WebSocket với camera thật. Phần realtime ở trên là phát lại đúng logic backend từ landmark đã lưu.
