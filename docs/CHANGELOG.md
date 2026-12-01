# Lịch sử thay đổi CodePath

## Chưa phát hành

- Thêm luồng quên mật khẩu qua OTP gửi email. Sau khi đặt mật khẩu mới, các phiên cũ hết hiệu lực và người dùng đăng nhập lại.
- Thêm trình soạn bài văn bản trực quan, nhập Word và Markdown, cùng ảnh lưu trong bucket R2 riêng tư.
- Thêm tải tệp MP4 và WebM vào bài học Video, lưu trên R2 và phát theo quyền truy cập bài học.
- Mã hóa video bài học bằng FFmpeg, phát HLS từ R2 riêng tư qua URL ký sẵn và dùng tệp gốc trong lúc chờ mã hóa.
- Tách mục lục khóa học và nội dung mục học thành hai trang, hướng dẫn nhập tên khóa học trong ô tìm kiếm và đổi nhãn đăng ký khóa học.
- Bố trí bài lập trình thành hai vùng dành cho đề bài, lịch sử nộp, trình soạn mã và kiểm thử.
- Thu gọn video bài học theo màn hình và làm lại trang Đang học với tiến độ, điểm đánh giá và lối vào bài tiếp theo.
- Thiết kế lại danh sách khóa học với bộ lọc ngôn ngữ dạng nút, biểu tượng theo thông tin khóa học và xóa bộ lọc nhanh.
- Làm lại trang Giảng viên thành dashboard với số liệu khóa học, trạng thái duyệt và lối vào soạn bài, đánh giá, thống kê.
- Hiển thị tên bài học và tên học viên trong danh sách bài nộp của giảng viên.
- Đồng bộ thanh điều hướng chính trên trang chủ và các trang bên trong, với mục đang mở và liên kết theo vai trò.
- Hiển thị khung xương khi tải dữ liệu, trình soạn thảo và nội dung đa phương tiện.
- Thay ô liên kết ảnh đại diện bằng tải ảnh lên R2 và dùng hình ẩn danh khi người dùng chưa có ảnh.
- Thêm chạy thử Python 3 với Monaco cho học viên đã ghi danh, dùng ví dụ công khai hoặc đầu vào tự nhập.
- Thêm kiểm tra lời giải Python 3 bằng Docker cho giảng viên. Lời giải phải đạt mọi test case trước khi lưu bài tập để gửi duyệt.
- Thêm nộp bài Python 3 qua Redis và BullMQ, lịch sử bài nộp, điểm theo trọng số và tự mở kết quả khi chấm xong.
- Lưu điểm code cao nhất và đánh dấu hoàn thành khi đạt toàn bộ test. Hệ thống tự phục hồi bài chờ hoặc đang chấm bị kẹt theo thời hạn cấu hình.
- Mở rộng chạy thử, kiểm tra lời giải và nộp bài cho JavaScript và C++17. Monaco có nháp theo ngôn ngữ và nút khôi phục mã khởi tạo.
- Hoàn thiện bài đánh giá có giới hạn thời gian, lưu nháp, nộp tự động và chấm câu lập trình qua hàng đợi.
- Thêm chấm lại có nhật ký thao tác và thống kê theo khóa học cho giảng viên.
- Thêm dữ liệu demo, OpenAPI tại `/api/docs`, mô hình Firestore và kế hoạch kiểm thử.
