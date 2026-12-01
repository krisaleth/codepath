# Kế hoạch kiểm thử CodePath

Kiểm thử tích hợp tạo project Firestore Emulator riêng cho mỗi tiến trình. Kiểm thử hàng đợi dùng Redis riêng trên loopback và gateway Docker chạy cục bộ. Dữ liệu kiểm thử được xóa sau khi chạy.

| Phạm vi | Kiểm thử |
|---|---|
| Xác thực, OTP, JWT và phân quyền | Tài khoản hoạt động, đổi và thu hồi phiên, giới hạn tần suất, role guards và quyền đọc dữ liệu. |
| Soạn, duyệt và học khóa | Tạo giáo trình, điều kiện gửi duyệt, lưu trữ, ghi danh, quyền xem bài, điểm trắc nghiệm và tiến độ. |
| Sandbox và chấm code | stdin, stdout, đối chiếu đầu ra, lỗi biên dịch/chạy, vượt thời gian, đầu ra và RAM. Thử ba ngôn ngữ bằng Docker Linux. |
| Bài đánh giá | Lượt thi duy nhất, nháp bền vững, xáo trộn, tự nộp, quyền xem, chấm hỗn hợp và cách ly điểm thi khỏi bài luyện tập. |
| Phục hồi và chấm lại | Bài chờ được đưa lại vào Redis, bài đang chấm hết hạn chuyển lỗi, lớp kiểm tra phiên và nhật ký chấm lại. |
| Mục tiêu hiệu năng | Đo độ trễ nhận bài, p95 và thời gian hoàn tất của 20 yêu cầu nộp bài đồng thời đã ghi danh trước. |

## Chạy bộ kiểm thử

```sh
docker compose --env-file .env.example up -d --wait firebase-emulator
pnpm build
pnpm test
```

Để chạy tích hợp bộ chấm, tạo image sandbox theo README và khởi động gateway trên loopback với `SANDBOX_TOKEN` ngẫu nhiên. Dùng cùng token cho tiến trình test. Có thể khởi động Redis thử nghiệm bằng lệnh sau.

```sh
docker run --rm -d --name codepath-test-redis -p 127.0.0.1:16379:6379 redis:7-alpine
node apps/sandbox-runner/dist/gateway.js
```

Trong tiến trình test đặt `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `SANDBOX_URL=http://127.0.0.1:8789`, `SANDBOX_TEST_GATEWAY=true` và `CODEPATH_TEST_REDIS_URL=redis://127.0.0.1:16379`. Đặt `CODEPATH_LOAD_TEST=true` để bật 20 lượt nộp đồng thời. Từ `apps/api`, chạy lệnh sau.

```sh
pnpm exec tsx --test --test-concurrency=1 tests/learning.integration.test.ts tests/mvp.integration.test.ts
```

Đặt `SANDBOX_INTEGRATION_TEST=true` khi chạy `pnpm --filter @codepath/sandbox-runner test` để kiểm tra trực tiếp mọi bộ chạy trong container Docker và phân loại giới hạn tài nguyên.

Các phép đo hiệu năng phụ thuộc Docker, cấu hình Redis, số worker, độ trễ Firestore và số test của bài. Giữ cùng môi trường và fixture khi so sánh giữa các lần chạy. [Yêu cầu NFR-09 và NFR-10](requirements.md)
