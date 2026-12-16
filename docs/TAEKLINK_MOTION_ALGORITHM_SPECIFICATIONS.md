# Đặc tả chấm vận động thử nghiệm 5.0.1

Các ngưỡng dưới đây dùng để kiểm tra giả thuyết trên video pilot. HLV chưa phê duyệt chúng. Người dùng chọn bài và góc trước khi chấm. Hệ thống nhận diện chu kỳ trong bài đã chọn, chưa tự phân loại bài bất kỳ hoặc đánh giá an toàn sức khỏe.

## Interface và quy ước

- Gọi `createEngine(defaults(exercise, view))` cho mỗi dòng thời gian độc lập. Đưa `Frame` qua `push` với thời gian hình tính bằng ms. Mỗi `Sample.events` chỉ có sự kiện mới. Frame trùng hoặc cũ trả trạng thái gần nhất, không phát lại sự kiện. Tạo engine mới khi tua và chạy lại dữ liệu từ đầu đến vị trí cần xem.
- `finish()` đóng các lần còn dang dở có đủ biên độ thành unscorable. Gọi lại không cộng lần. Tách đếm sự kiện khỏi phản hồi đạt mốc tức thời. Tổng attempted bằng tổng valid, invalid và unscorable. Cử động rất nhỏ không vào mẫu số.
- Trái và phải theo người tập (23/25/27 trái, 24/26/28 phải). Chỉ lật ảnh ở lớp hiển thị. Khi hai cổ chân có vẻ đổi chỗ đột ngột, tạm ngừng đánh giá. Phép kiểm tra này không phát hiện được mọi hoán đổi kéo dài khi chi bị che.
- Đưa x về cùng đơn vị với y bằng tỷ lệ chiều rộng/chiều cao trước khi tính góc và khoảng cách. Một đơn vị là khoảng cách giữa trung điểm vai và trung điểm hông. Độ cao dương hướng lên. Mốc phủ trên ảnh bằng y tham chiếu trừ target nhân chiều dài thân. Chọn chiều dài thân vì bề rộng vai/hông co mạnh khi xoay ngang, chiều dài chân biểu kiến giảm khi đá về camera. Dùng bề rộng vai để cảnh báo sai góc rõ rệt. Góc gối và hông là góc ảnh 2D. World landmarks được giữ để nghiên cứu, chưa dùng làm chuẩn 3D.
- EMA dùng trọng số mẫu trước bằng smoothing mũ (khoảng cách thời gian / 33,33 ms). Giảm lọc cho động tác nhanh để tránh mất đỉnh. Median có thể xóa đỉnh một khung hình. One Euro hoặc lọc theo vận tốc cần so sánh thêm trên bộ giữ lại.

## Quy tắc chung

Chỉ nhận một người, đủ hai vai, hông, gối và cổ chân trong ảnh. Kiểm tra kích thước thân, độ tin cậy thấp nhất và hướng vai. Bỏ qua thời gian chưa thấy tư thế chuẩn bị. Mất tín hiệu khi đang tập khiến lần đó không thể đạt. Ngắt quá 145 ms khi chạy hoặc 230 ms ở bài khác khiến lần bắc qua khoảng mất dấu bị loại khỏi chấm đạt. Giữ mốc nền tối đa 300 ms. Quá thời hạn này sẽ đóng lần đang theo dõi và yêu cầu trở về tư thế chuẩn bị.

Theo dõi riêng từng bên. Chỉ kích hoạt sau khi đã ở dưới reset. Khi qua start theo chiều lên, mở lần tập, theo dõi đỉnh cao nhất và vận tốc lên lớn nhất. Đạt mốc chỉ thay đổi hướng dẫn. Giảm quá 0,08 đơn vị từ đỉnh chuyển hướng dẫn sang hạ chân. Chỉ khi về reset mới xét đạt. Yêu cầu tối thiểu hai mẫu phía trên reset và đủ chênh lệch từ nền đến đỉnh. Một mẫu duy nhất có thể là nhiễu. Chỉ ghi là unscorable nếu mẫu đó cách lúc kết thúc ít nhất 65 ms, có biên độ ít nhất 1,5 lần mức tối thiểu và chênh lệch hai cổ chân ít nhất 0,25. Giữ quá lâu dẫn đến unscorable và đợi về nền trước khi mở lần mới. Điều chỉnh sao cho reset < start < target, minMs < maxMs.

| Bài | EMA | reset | start | target | Biên độ | Thời gian ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rút gối | 0,38 | −0,63 | −0,45 | 0 | 0,36 | 200–5000 |
| Chạy | 0,14 | −0,60 | −0,48 | −0,08 | 0,28 | 90–950 |
| Đá vẩy | 0,17 | −0,63 | −0,48 | 0 | 0,33 | 100–1500 |
| Hất chân | 0,23 | −1,22 | −0,87 | 1 | 0,85 | 170–3000 |

## Theo bài

- Rút gối đo gối so với giữa hai hông. Kiểm tra cả chênh lệch cổ chân tối thiểu 0,25 để tránh ghi nhận tư thế gập người.
- Chạy dùng đỉnh từng chân, lọc nhẹ và thời gian ngắn. Mỗi lần nâng một bên là một lần. Với hai đỉnh liên tiếp trong cửa sổ maxMs, cadence bằng 60000 chia khoảng cách đỉnh theo ms, alternating bằng 1 nếu đổi chân. Không thêm lần ảo khi thiếu một bên.
- Đá vẩy đo cổ chân so với gối trụ. Clip ngang cho thấy chân vẩy về trước thấp rồi cao dần. Khi quay ngang, yêu cầu góc gối tại đỉnh tối thiểu 110° để phân biệt co chân với duỗi chân. Quay chính diện khó thấy độ duỗi do phối cảnh, cần kiểm tra thủ công.
- Hất chân đo cổ chân so với giữa hai hông. Mốc 0 ngang hông, 0,65 gần ngực, 1 gần vai, 1,35 gần đầu là các giá trị xấp xỉ. Chỉ chọn trong tầm thoải mái. Khi chọn góc ngang, góc gối tại đỉnh tối thiểu 130°. Clip đổi góc dùng mixed, không áp ngưỡng góc gối cố định.
- Hai bài dùng cổ chân kiểm tra thêm độ nghiêng thân trên ảnh tối đa 50°. Chân trụ chưa rõ khi cổ chân trụ cách đường hông dưới 0,7 đơn vị theo chiều dọc. Các phép đo tư thế phụ thuộc góc quay, chưa đo được lực hay độ ổn định thực.

HLV cần xác nhận mốc tính theo cổ chân hay mũi chân, điều kiện duỗi gối và nghiêng thân, cách tính bước chạy liên tiếp cùng bên, dung sai theo lứa tuổi và từng góc quay. Trước khi sử dụng chính thức cần đánh dấu cả lần thấp, dừng giữa chừng và mất dấu, phân tách người tập giữa tập hiệu chỉnh và tập kiểm định.

Với hất chân, chỉ theo dõi một lần tại mỗi thời điểm và chờ hai mẫu trở về trước khi cho phép mở lần mới. Trên clip đổi góc, tại 10,53 và 13,57 giây, hiện tượng đổi nhãn chân hoặc mất dấu thoáng qua từng tách một động tác thành hai. Sau sửa, hai đoạn này vẫn cần người xem chấm lại.

## Hất chân 5.0.2

Cho phép bỏ qua tối đa hai mẫu liên tiếp thiếu tin cậy nếu khoảng cách giữa hai mẫu rõ không quá 230 ms. Không nội suy đỉnh. Vẫn cần quan sát đạt mốc, thấy chân trụ và hạ chân. Khi có che khuất và thiếu bằng chứng đạt, trả về chưa đo được. Đổi nhãn chân, nhiều người và mất dấu dài vẫn chặn chấm. Các bài khác giữ 5.0.1.
