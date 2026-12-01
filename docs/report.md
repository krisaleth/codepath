# Báo cáo đồ án CodePath

CodePath là nền tảng học lập trình trực tuyến cho phép giảng viên tổ chức giáo trình, quản trị viên duyệt nội dung và học viên thực hành trên trình duyệt. Bản demo Docker Compose bao gồm chấm bài Python 3, JavaScript và C++17 cùng một bài đánh giá có giới hạn thời gian. [Hướng dẫn chạy](../README.md)

## Kiến trúc

React, TypeScript và Monaco cung cấp môi trường soạn bài và viết mã. API Express kiểm tra dữ liệu bằng Zod và cấp quyền theo vai trò. Cloud Firestore lưu dữ liệu nghiệp vụ, Cloudflare R2 lưu media riêng tư. Redis và BullMQ chuyển bài tới worker, sau đó worker gọi gateway Docker nội bộ. [Mô hình Firestore](data-model.md)

Mỗi lần chạy dùng một container riêng, quyền người dùng thường, filesystem chỉ đọc ngoài thư mục tạm, mạng tắt và giới hạn tài nguyên. Gateway trả stdout, stderr, thời gian thực thi và mức sử dụng bộ nhớ đỉnh của container khi có bộ đếm cgroup. [Quyết định về sandbox](adr/0001-sandbox-judge0-hay-docker.md)

## Kết quả chức năng

| Vai trò | Luồng trình diễn |
|---|---|
| Khách | Tìm, lọc, xem trước bài được cấp quyền và đăng ký qua OTP. |
| Học viên | Ghi danh, học nội dung, làm trắc nghiệm, chỉnh mã, chạy thử, nộp bài, xem lịch sử và tiến độ. |
| Giảng viên | Soạn khóa học, kiểm tra lời giải, gửi duyệt, tạo bài đánh giá, xem thống kê và chấm lại bài lỗi trong khóa. |
| Quản trị viên | Quản lý tài khoản, danh mục, ngôn ngữ, kiểm duyệt khóa và chấm lại bài nộp lỗi. |

Bài đánh giá sử dụng bản sao nội dung, hạn nộp theo đồng hồ máy chủ, nháp theo từng mục và số lượt giới hạn. Trắc nghiệm chấm ngay khi nộp. Bài code được chấm trong hàng đợi và cập nhật điểm kỳ đánh giá. Các test ẩn và lời giải tham chiếu được giữ ở máy chủ.

## Kiểm thử và chạy demo

Bộ tích hợp dùng Firestore Emulator, Redis riêng và sandbox Docker. Các kịch bản bao gồm xác thực, kiểm duyệt, ghi danh, chạy ba ngôn ngữ, nộp bài, chấm lại và tự nộp kỳ đánh giá. Các lệnh chạy lại và mục tiêu đo hiệu năng nằm trong kế hoạch kiểm thử. [Kế hoạch kiểm thử](test-plan.md)

Bộ kiểm thử ghi nhận 54 ca API và 9 ca runner đạt. Chromium xác minh đăng nhập demo, nháp JavaScript qua tải lại trang, chạy thử có số đo RAM, nộp bài, lưu nháp bài thi, giới hạn hiển thị đáp án và thống kê giảng viên.

| Kịch bản trên Docker Desktop với hai lượt chạy song song | Kết quả |
|---|---|
| 20 lượt nộp Python đồng thời, hai test mỗi bài | 20/20 `ACCEPTED`. Phản hồi nhận bài chậm nhất 201 ms. Độ trễ nhận kết quả p95 17,05 giây, cao nhất 17,37 giây. |
| Một lượt nộp Python với 10 test, giới hạn 1 giây mỗi test | API nhận bài trong 69 ms. Kết quả `ACCEPTED` sau 8,37 giây. |

Số đo phản ánh môi trường demo và bao gồm thời gian chờ hàng đợi. Kịch bản chạy riêng đạt mục tiêu 10 giây cho bài nhỏ. Khi nhận 20 lượt cùng lúc, các bài cuối đợi tuần tự theo số chỗ chạy đã cấu hình.

Script seed tạo 6 tài khoản theo ba vai trò, 4 khóa ở các trạng thái khác nhau, 5 bài code có test mẫu và test ẩn, cùng một bài đánh giá trắc nghiệm và code. API công bố đặc tả OpenAPI tại `/api/docs`. [Nguồn đặc tả](../apps/api/src/openapi.ts)

## Phạm vi triển khai

Bản bàn giao chạy cục bộ với Firestore Emulator hoặc Cloud Firestore theo cấu hình. Khi cung cấp sandbox cho người dùng qua mạng, gateway cần chạy trên máy riêng, dùng kết nối riêng tới API và quản lý bí mật theo môi trường triển khai. [Hướng dẫn cài đặt](../README.md)
