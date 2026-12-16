# Motion Lab 5.0 · Báo cáo pilot ngày 16/12/2026

**Chưa xác nhận độ chính xác.** Đây là dữ liệu hiệu chỉnh. Cả bảy video đều đã được xem qua các khung mẫu và dùng khi phát triển. Chưa có phần kiểm định độc lập, nhãn đủ tin cậy hoặc quy chuẩn HLV. Không dùng kết quả để xếp loại học viên.

## Kiểm kê

Mỗi video có một người tập nhìn thấy trong phòng, nền cửa gỗ, ánh sáng trong nhà khá đều, quần tối màu. Không xác định danh tính hay tuổi. Trong đoạn tập chính thường thấy toàn thân, khi đi vào hoặc lại gần máy ở đầu và cuối clip thường mất bàn chân hoặc đầu. Toàn bộ nguồn dọc 720 × 1280, tốc độ danh nghĩa 30 fps. Dùng PTS của từng hình từ ffprobe. Không nội suy khung thiếu. Số kỳ vọng tổng / đạt / chưa đạt của cả bảy clip đều chưa xác nhận. Cột ước lượng chỉ chép ý từ tên tệp.

| ID | Tên gốc | Giây | Hình | Ước lượng | Quan sát và đoạn cần rà soát |
|---|---|---:|---:|---|---|
|1|chạy rút gối quay chính diện khoảng 18 lần.mp4|11,567|347|~18|Nhanh, hai gối luân phiên hướng vào máy. Kiểm tra hai đỉnh thấp 3,70 và 4,27 s, đoạn nhanh 4,93–5,23 s.|
|2|chạy rút gối quay ngang khoảng 14 lần.mp4|9,967|299|~14|Nhanh, hai chân chồng hình từ 3,03–7,37 s. Kiểm tra chân xa và sai lệch trái/phải.|
|3|đá vẩy chân qua gối_ hướng quay chính diện.mp4|9,400|282|—|Vẩy liên tục về trước, bàn chân bị rút ngắn do phối cảnh. Xem lại 3,83 và 6,27 s cùng khoảng trống 4,63–5,43 s.|
|4|đá vẩy chân qua gối_khoảng 6 đến 7 lần đạt_3 đến 4 lần không đạt_hướng quay ngang.mp4|10,500|315|6–7 đạt, 3–4 chưa đạt|Nhanh, vẩy thấp rồi tăng dần, cổ chân nhòe. Xem kỹ 3,27–4,60 s và mốc gối trụ.|
|5|hất chân qua đầu_ vài lần chính diện_vài lần hướng ngang.mp4|23,300|694|—|Từng lần cách nhau xa, chân lên rất nhanh, đổi hướng khoảng 9–10 s. Bàn chân cắt qua thân và tiến sát mép trên. Xem 10,53 và 13,57 s.|
|6|rút gối từng chân cao_quay chính diện.mp4|14,133|424|—|Chậm, dễ thấy hai chân, cẳng chân nằm sau gối. Xem đỉnh 5,67 s và tư thế chuẩn bị dài.|
|7|rút gối từng chân cao_quay ngang.mp4|16,400|491|—|Nhịp đều, hai cổ chân và quần tối chồng lên nhau khi hạ. Rà lại 2,97–10,03 s cùng ba lần cuối.|

## Phương pháp và kết quả

Windows, Intel Core i3-14100, Chrome headless 158.0.8127.109, Pose Landmarker Lite float16 v1, Tasks Vision 1.4.0 CPU/WASM, hai pose tối đa. Mỗi video có graph mới. Tua decoder dừng vào giữa từng khoảng PTS cho lượt đầy đủ. Lượt 1× lấy khung trình duyệt trình bày qua requestVideoFrameCallback. Hai lượt có thời gian chạy chồng nhau, tải máy khác nhau. Phát lại landmark qua cùng engine 5.0.1 sau hiệu chỉnh, không chạy đếm dựa theo tên tệp. Đây là thử nghiệm đầu vào video, không đo camera vật lý. Một lần nâng một chân là một lần, kể cả bài chạy.

T / Đ / C / K lần lượt là tổng lần thử, đạt, chưa đạt và không đủ dữ liệu. Trái/phải gồm cả lần chưa chấm được. Mất dấu là số mẫu không qua cổng kiểm tra, kể cả lúc chuẩn bị hoặc rời khung. Không đồng nghĩa với số lần bị bỏ sót.

|ID|Đủ hình T/Đ/C/K|Trái/phải|Mất dấu|1× T/Đ/C/K|Hình xử lý 1×|Mất dấu 1×|FPS 1×|
|---|---|---|---|---|---:|---:|---:|
|1|19/17/2/0|9/10|76/347|17/8/5/4|125|26|10,6|
|2|14/5/0/9|7/7|144/299|14/1/0/13|117|55|11,6|
|3|9/2/3/4|4/5|92/282|7/3/2/2|126|36|13,2|
|4|11/8/1/2|5/6|114/315|11/9/2/0|131|46|12,4|
|5|8/3/0/5|4/4|126/694|8/5/0/3|273|44|11,7|
|6|9/8/0/1|4/5|76/424|9/9/0/0|153|25|10,7|
|7|15/4/0/11|7/8|152/491|6/1/0/5|106|41|6,4|
|**Tổng**|**85/47/6/32**|**40/45**|**780/2852**|**72/36/9/27**|**1031**|**273**|**10,71**|

|ID|Tải graph ms|Quét đủ hình s|Inference TB / p95 ms|Heap JS sau quét MB|Inference 1× TB ms|
|---|---:|---:|---|---:|---:|
|1|156|27,3|54,5 / 73,4|15,5|71,2|
|2|213|26,0|59,7 / 82,2|15,5|62,3|
|3|224|27,9|69,4 / 91,3|15,4|55,6|
|4|462|29,8|63,8 / 87,6|15,3|60,4|
|5|1883|67,0|68,0 / 92,4|18,7|63,6|
|6|459|41,0|66,6 / 90,6|16,5|70,9|
|7|430|49,3|71,9 / 103,1|17,0|81,6|

Tổng quét 268,22 s chưa tính khởi tạo, trung bình 65,60 ms mỗi inference. Ở 1× mất 1.821 cơ hội lấy mẫu, kể cả khung trình duyệt bỏ qua, trung bình 65,95 ms mỗi inference. Heap là ảnh chụp performance.memory lúc kết thúc lượt quét, chưa bao gồm toàn bộ bộ nhớ WASM, video hoặc đỉnh bộ nhớ. Chưa kiểm thử chạy liên tục dài hạn. Inference đồng bộ có thể chặn tương tác trong nhiều chu kỳ màn hình. Dashboard quét trước rồi tra kết quả theo PTS để tốc độ phát lại không đổi số đếm.

## Sai số cần điều tra

Ghép hai lượt theo cùng chân và đỉnh cách tối đa 250 ms cho 71 cặp, 14 lần chỉ ở lượt đủ hình, 1 chỉ ở lượt 1× và 22 cặp khác phân loại. Riêng ID 7 có 10 lần chỉ ở lượt đầy đủ và 1 lần chỉ ở lượt 1×. ID 2 cùng tổng nhưng 6 cặp khác phân loại. Hai dự đoán không thay thế nhãn người duyệt, nên các chênh lệch này chưa phải FP hoặc FN.

- ID 1 cao hơn nhãn thô khoảng một lần. Cần xem lần đầu và cuối để phân biệt bước chuẩn bị.
- ID 4 có 8 đạt so với ước lượng 6–7. Có thể mốc cổ chân cao hơn gối trụ chưa đủ chặt hoặc HLV đo theo phần khác của chân. Hai lần thiếu tin cậy không được quy thành lỗi kỹ thuật.
- ID 5 từng phát sinh hai đỉnh phụ khi đổi nhãn chân. Đã khóa một lần hất tại một thời điểm và đợi hai quan sát hạ chân. Cần rà lại chuyển động liên tiếp thật để tránh gộp nhầm.
- ID 2 và 7 có nhiều lần thiếu dữ liệu dù phát hiện được người. Nên thử góc hơi chếch, đối chiếu với camera thứ hai, rồi đánh giá phương án theo dõi chân bị che. Không hạ ngưỡng chỉ để khớp tên file.

[Chi tiết từng lần, ngưỡng và thời gian](motion-pilot.json) · [Nhãn gợi ý, tất cả chưa xác nhận](motion-annotations.json)

Sau khi rà toàn bộ mỗi video, dashboard tối đa hóa số cặp một–một rồi tối thiểu hóa sai lệch đỉnh. TP là số cặp, FP là dự đoán thừa và FN là nhãn thiếu dự đoán. Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN). Mẫu số bằng 0 hiển thị —. Sai số đếm có dấu bằng số dự đoán trừ số đã duyệt. Ma trận ba lớp chỉ trên cặp ghép, hàng là nhãn thật, cột là dự đoán. Chấp nhận nhầm là chưa đạt → đạt, từ chối nhầm là đạt → chưa đạt. Hiện mọi chỉ số đối chiếu người duyệt đều chưa có.

## Đo lại riêng ID 5 với 5.0.2

Bảng trên và JSON lưu mốc 5.0.1. Phát lại cùng landmark đã ghi ở góc mixed, lượt đủ hình chuyển từ 8/3/0/5 sang 8/6/0/2, lượt 1× từ 8/5/0/3 sang 8/6/0/2. Hai lần thiếu dữ liệu ở mỗi chế độ không trùng nhau. Đây là số dự đoán sau hiệu chỉnh, chưa phải kết quả kiểm định trên camera thật.
