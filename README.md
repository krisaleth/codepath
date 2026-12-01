# CodePath

[![Docs](https://github.com/krisaleth/codepath/actions/workflows/docs.yml/badge.svg)](https://github.com/krisaleth/codepath/actions/workflows/docs.yml)

Nền tảng học lập trình trực tuyến tích hợp môi trường thực hành và đánh giá: người học viết và chạy mã ngay trên trình duyệt, nộp bài để được chấm tự động, và làm các bài đánh giá có giới hạn thời gian. Giảng viên tạo nội dung và theo dõi kết quả, quản trị viên kiểm duyệt khóa học.

Đề tài đồ án tốt nghiệp: *Phát triển nền tảng học lập trình trực tuyến tích hợp môi trường thực hành và đánh giá CodePath*.

## Trạng thái

| Hạng mục | Tình trạng |
|---|---|
| Phân tích, mô hình dữ liệu và đặc tả API | Có tài liệu thiết kế và OpenAPI tại `/api/docs` |
| Luồng học tập và chấm bài | Có bản demo Docker Compose với Python 3, JavaScript và C++17 |
| Bài đánh giá và theo dõi | Có làm bài có thời hạn, chấm tự động, chấm lại và thống kê theo khóa |
| Kiểm thử và bàn giao | Xem [kế hoạch kiểm thử](docs/test-plan.md) và [báo cáo đồ án](docs/report.md) |

## Phạm vi MVP

- Bốn vai trò: khách, người học, giảng viên, quản trị viên.
- Khóa học theo chương và mục học (văn bản, video, bài tập code, trắc nghiệm), có quy trình gửi duyệt và kiểm duyệt.
- Soạn code, chạy thử và nộp bài trên trình duyệt với Python 3, JavaScript và C++17.
- Chấm bài tự động bất đồng bộ bằng test case công khai và ẩn, chạy trong môi trường cô lập.
- Bài đánh giá có giới hạn thời gian, tự nộp khi hết giờ; theo dõi tiến độ và thống kê.

Phạm vi đầy đủ và các nội dung nằm ngoài phạm vi: xem [docs/requirements.md](docs/requirements.md).

## Công nghệ

| Tầng | Công nghệ |
|---|---|
| Frontend | React, TypeScript, Vite, Monaco Editor (nhân của VS Code) |
| Backend | Node.js, Express, TypeScript, Zod |
| Dữ liệu | Cloud Firestore (Firebase), Firebase Admin SDK |
| Hàng đợi chấm bài | Redis, BullMQ |
| Môi trường chạy mã | Docker sandbox với Python 3, Node.js và GCC C++17 ([ADR-0001](docs/adr/0001-sandbox-judge0-hay-docker.md)) |
| Đóng gói | Docker Compose, Firebase Emulator Suite |

## Cấu trúc repo

```text
.
├── apps/
│   ├── api/
│   ├── web/
│   ├── sandbox-runner/
│   ├── tools/           Công cụ kiểm tra tài liệu và tạo backlog
│   └── firestore.rules
├── docs/                Tài liệu phân tích, thiết kế, ADR và backlog
└── .github/             CI, mẫu issue và pull request
```

## Chạy và kiểm thử cục bộ

Chạy từ thư mục gốc. Để build và test trên máy, dùng Node.js 24 LTS và pnpm 10.34.9. Docker Compose dùng cấu hình phát triển và chỉ công bố các cổng trên loopback.

```sh
docker compose --env-file .env.example up --build --wait
pnpm build
pnpm test
```

Web chạy tại `http://localhost:5173`. Bộ test API mặc định kết nối Firestore Emulator tại `127.0.0.1:8080` và tạo project thử nghiệm riêng mỗi lần chạy. Có thể đặt `FIRESTORE_EMULATOR_HOST` sang cổng loopback khác nếu dùng emulator riêng.

Khi chạy với Cloud Firestore thật, đặt `JWT_ACCESS_SECRET` bằng khóa ngẫu nhiên riêng, kể cả khi dùng `NODE_ENV=development`. Với `compose.firestore.yml`, lưu khóa trong file cục bộ `.env.firestore`. Có thể tạo khóa bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

Đăng ký và quên mật khẩu dùng chung SMTP để gửi OTP. Đặt `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` và `SMTP_FROM` trong file môi trường truyền cho Docker Compose (ví dụ `.env.firestore`). Dùng `SMTP_SECURE=true` cho TLS trực tiếp trên cổng 465 hoặc `SMTP_SECURE=false` cho STARTTLS trên cổng 587. Trong môi trường phát triển, có thể nạp các biến SMTP riêng bằng `docker compose --env-file .env up --build --wait`.

Để đặt lại mật khẩu, mở **Quên mật khẩu?** ở trang đăng nhập và nhập mã nhận được từ email của tài khoản. Sau khi đặt mật khẩu mới, hệ thống thu hồi các phiên cũ và yêu cầu đăng nhập lại.

Mọi vai trò có thể tải ảnh JPG, PNG hoặc WebP tối đa 5 MiB trong **Hồ sơ của tôi**. Ảnh tải lên được lưu trên R2 riêng tư. Hồ sơ hiển thị hình ẩn danh khi người dùng chưa đặt ảnh hoặc đã xóa ảnh.

Tài khoản `INSTRUCTOR` có thể mở bảng điều khiển **Giảng viên** để xem tổng số khóa, mục học, lượt đăng ký và các khóa cần theo dõi. Tìm hoặc lọc theo trạng thái để mở đề cương, bài đánh giá và thống kê của từng khóa. Giáo trình hỗ trợ văn bản Markdown, video, trắc nghiệm và bài tập code. Việc gửi duyệt khóa có bài code cần kết quả kiểm tra lời giải tham chiếu từ sandbox thực thi.

Trong mục **Văn bản**, giảng viên có thể định dạng trực tiếp, chèn bảng, liên kết, ảnh và khối mã hoặc nhập Word `.docx`, Markdown `.md` và `.markdown`. Nội dung nhập được thêm vào bài đang soạn. Ảnh JPG, PNG và WebP tải từ máy hoặc nhập từ Word được lưu trong Cloudflare R2 và dùng cùng quyền truy cập với bài học.

Trong mục **Video**, giảng viên tải tệp MP4 hoặc WebM tối đa 200 MiB khi lưu. Tệp gốc nằm trong bucket R2 riêng tư. FFmpeg tạo bản HLS tối đa 720p trong nền. Sau khi API kiểm tra quyền xem, Video.js tải từng đoạn trực tiếp từ R2 qua URL ký sẵn. Trong lúc chờ mã hóa, trình duyệt phát tệp gốc qua HTTP Range. [URL ký sẵn của R2](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)

Học viên cuộn đến cuối bài văn bản rồi chọn **Tôi đã đọc xong**. Trình phát bài học chặn tua xuôi và ngược, khôi phục vị trí đã lưu và tự hoàn thành bài khi ghi nhận đã xem ít nhất 90% video. [Tài liệu về các đoạn đã phát](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/played)

Tài khoản `ADMIN` mở **Quản trị** để kiểm duyệt khóa học, quản lý người dùng, quản lý danh mục và ngôn ngữ, hoặc xem thống kê. Script `node dist/scripts/seed-admin.js` chạy trong container API để tạo tài khoản quản trị viên đầu tiên. Script nhận JSON gồm `email` và `password` qua stdin. Lưu thông tin khởi tạo trong thư mục cục bộ `secrets/` đã được Git bỏ qua và có thể đổi mật khẩu từ **Hồ sơ của tôi** sau khi đăng nhập.

Mở **Khóa học** để tìm, lọc và xem thử nội dung đã xuất bản. Trang khóa học hiển thị mục lục theo chương và nút **Đăng ký khóa học**. Mỗi mục mở một trang học riêng, có nút **Về mục lục** và liên kết đến mục trước hoặc tiếp theo. Xem tiến độ trong **Đang học**. Tiến độ được khôi phục khi đăng ký lại khóa đang xuất bản.

Trang **Đang học** tổng hợp tiến độ, bài lập trình đã giải và điểm đánh giá. Nút **Tiếp tục học** mở trực tiếp bài chưa hoàn thành đầu tiên của khóa. Trình phát video bài học điều chỉnh theo chiều cao màn hình để giữ điều khiển phát và liên kết chuyển bài trong tầm nhìn.

### Bộ chạy mã cục bộ

Để bật bộ chạy với Docker Desktop ở chế độ Linux containers, chạy từ thư mục gốc. Lệnh tạo khóa dùng một lần cho mỗi máy hoặc môi trường phát triển.

```sh
node -e "require('node:fs').mkdirSync('secrets',{recursive:true});require('node:fs').writeFileSync('secrets/sandbox.env','SANDBOX_TOKEN='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
docker compose --env-file .env.example -f docker-compose.yml -f compose.sandbox.yml build sandbox-image
docker compose --env-file .env.example -f docker-compose.yml -f compose.sandbox.yml up -d --build --wait web
```

Với Cloud Firestore thật, dùng hai lệnh Compose với `--env-file .env.firestore` và thêm `-f compose.firestore.yml` trước `-f compose.sandbox.yml`. Giữ các tham số này khi khởi động lại để duy trì tùy chọn bộ chạy.

- Trong **Quản trị → Danh mục và ngôn ngữ → Thêm ngôn ngữ**, chọn bộ chạy, nhập mã và tên hiển thị. Python 3, JavaScript và C++17 có sẵn. Admin có thể đăng ký thêm C11, C++20, Ruby hoặc Lua 5.4 ngay trên giao diện. Khi tắt một ngôn ngữ, giảng viên vẫn có thể giữ ngôn ngữ đó trong các bài đang dùng.
- Trong **Giảng viên**, tạo **Bài tập code**, chọn ngôn ngữ, nhập lời giải tham chiếu cho từng ngôn ngữ và thêm ít nhất một test case ẩn. Bấm **Kiểm tra lời giải** trước khi lưu. Thay đổi lời giải, test case hoặc giới hạn chạy sẽ yêu cầu kiểm tra lại trước khi gửi duyệt.
- Bài lập trình hiển thị đề bài và lịch sử ở bên trái, Monaco và khu vực kiểm thử ở bên phải. Trên màn hình nhỏ, các vùng xếp theo chiều dọc. Monaco tự lưu nháp theo bài và ngôn ngữ. Chọn ví dụ hoặc tự nhập dữ liệu rồi bấm **Chạy thử** để xem đầu ra, lỗi, thời gian và RAM đỉnh khi Linux cung cấp bộ đếm.
- Bấm **Nộp bài** để chấm tất cả test case bằng Redis và BullMQ. Điểm là tổng trọng số các test đạt. Lịch sử trong từng bài tập hiển thị mã đã nộp, điểm và kết quả từng test. Chi tiết đầu vào và đầu ra chỉ hiển thị với test công khai. Khi một lần nộp đạt tất cả test, mục học được tính hoàn thành và điểm cao nhất được giữ qua các lần nộp.

Gateway mặc định xử lý hai lượt đồng thời trên mạng Docker nội bộ. Mỗi lượt dùng container riêng và giới hạn thời gian thực, RAM, tiến trình và đầu ra. Mức RAM đỉnh đo toàn bộ container nên bao gồm cả quá trình biên dịch nếu có. Mức RAM tối thiểu của từng bộ chạy hiển thị trên trang Quản trị. Bộ kiểm tra lời giải có ngân sách chờ 45 giây cho toàn bộ kiểm tra.

Khi bổ sung một bộ chạy ngoài danh sách, cập nhật cấu hình trong `apps/sandbox-runner/src/types.ts`, cài runtime trong `infra/python-sandbox/Dockerfile` và khai báo cách biên dịch, chạy trong `infra/python-sandbox/entry.py`. Dựng lại ảnh sandbox, gateway và API trước khi admin đăng ký ngôn ngữ dùng bộ chạy đó.

Tham khảo [cách chạy kiểm thử với gateway, Redis và Firestore Emulator](docs/test-plan.md). Worker trong dịch vụ API tự khởi động khi có Redis và gateway. Các biến trong `.env.example` cấu hình song song, giới hạn lượt nộp, thời gian chờ và số lần thử đưa lại vào hàng đợi.

### Judge0 tự host

Thêm `compose.judge0.yml` để chạy Judge0 CE 1.13.1 trên Docker Linux với cgroups v2. Dùng các bước trên để chuẩn bị khóa và image của gateway. Tạo riêng tệp `secrets/judge0.env` một lần bằng lệnh sau rồi khởi động stack.

```sh
node -e "const fs=require('node:fs'), crypto=require('node:crypto'); const keys=['JUDGE0_TOKEN','JUDGE0_POSTGRES_PASSWORD','JUDGE0_REDIS_PASSWORD']; fs.mkdirSync('secrets',{recursive:true}); fs.writeFileSync('secrets/judge0.env',keys.map(k=>k+'='+crypto.randomBytes(32).toString('hex')).join('\n')+'\n',{flag:'wx'})"
docker compose --env-file .env.example --env-file secrets/judge0.env -f docker-compose.yml -f compose.sandbox.yml -f compose.judge0.yml up -d --build --wait web
```

Với Cloud Firestore, thay `.env.example` bằng `.env.firestore` và thêm `-f compose.firestore.yml` trước `-f compose.sandbox.yml`. Dùng cùng các cờ Compose khi dựng lại dịch vụ. Judge0, PostgreSQL và Redis của Judge0 chỉ nhận kết nối trong mạng Docker riêng.

Trong **Quản trị → Danh mục và ngôn ngữ**, danh sách **Thêm ngôn ngữ** lấy các phiên bản xử lý mã nguồn từ Judge0 đang chạy. Chọn phiên bản để điền sẵn mã và tên hiển thị. Gateway định tuyến theo bộ chạy của từng ngôn ngữ đã đăng ký. Cấu hình này dành cho phát triển cục bộ. Khi triển khai production, đặt worker Judge0 trên máy Linux riêng cùng gateway, dùng kết nối HTTPS riêng từ API và bật `JUDGE0_ENABLED=true` ở phía API.

### Dữ liệu demo và bài đánh giá

Sau khi khởi động bằng `.env.example` cùng `compose.sandbox.yml`, chạy lệnh sau để tạo dữ liệu demo trong Firestore Emulator.

```sh
docker compose --env-file .env.example -f docker-compose.yml -f compose.sandbox.yml exec -T api node dist/scripts/seed-demo.js
```

Lệnh xác minh lời giải trên sandbox trước khi tạo 6 tài khoản, 4 khóa, 5 bài code và một bài đánh giá. Lần tạo đầu tiên in tài khoản và mật khẩu demo ngẫu nhiên. Có thể truyền mật khẩu qua `CODEPATH_DEMO_PASSWORD` khi chạy lệnh. Trong khóa mẫu, mở **Bài đánh giá** để làm trắc nghiệm và code có đếm giờ. Giảng viên mở **Thống kê khóa học** để xem học viên, điểm và điều phối chấm lại. Quản trị viên chấm lại qua **Bài nộp lỗi hệ thống**.

Đặc tả API được phục vụ dưới dạng JSON tại [http://localhost:5173/api/docs](http://localhost:5173/api/docs).

### Thêm bộ dữ liệu mẫu vào đồ án

Bộ dữ liệu thêm 21 khóa học, 48 học viên, 6 giảng viên và lịch sử học tập vào Firestore mà API đang dùng. Mở [danh mục khóa học](http://localhost:5173/courses) để xem các khóa đã xuất bản. Các khóa chờ duyệt, bản nháp, bị từ chối và lưu trữ xuất hiện trong trang quản trị tương ứng. Dùng tài khoản quản trị viên hiện có để kiểm tra quy trình duyệt và chấm lại.

Chạy từ thư mục gốc sau khi khởi động CodePath với sandbox theo hướng dẫn trên. Script xác minh lời giải mẫu trên sandbox và giữ lại các bản ghi đã tạo khi chạy lại. Tùy chọn `--preview` in số lượng dự kiến trước khi ghi.

```powershell
node apps/tools/setup-sample-login.cjs
docker compose --env-file .env.example -f docker-compose.yml -f compose.sandbox.yml build api
Get-Content -Raw secrets/sample-login.json | docker compose --env-file .env.example -f docker-compose.yml -f compose.sandbox.yml run --rm --no-deps -T api node dist/scripts/seed-sample-data.js --project codepath-local
```

Với Cloud Firestore, dùng `--env-file .env.firestore` và thêm `-f compose.firestore.yml` trước `-f compose.sandbox.yml` trong cả hai lệnh Docker Compose. Ở lệnh seed, dùng `--project` kèm mã Firebase đang cấu hình và thêm `--allow-cloud`.

Mở `secrets/sample-login.json` để lấy hai tài khoản mẫu đăng nhập tại [http://localhost:5173/login](http://localhost:5173/login).

Triển khai production cần một máy Linux riêng cho bộ chạy, quyền truy cập Docker giới hạn ở gateway, kết nối HTTPS riêng giữa API và gateway, cùng khóa `SANDBOX_TOKEN` riêng. Trên máy web, dùng `docker-compose.yml`, `compose.firestore.yml` và `compose.production.yml` theo thứ tự này. Đặt `CODEPATH_PUBLIC_ORIGIN` thành origin HTTPS và `CODEPATH_REMOTE_SANDBOX_URL` thành địa chỉ HTTPS riêng của gateway. Đặt TLS reverse proxy trước cổng web loopback. Dùng `compose.sandbox.yml` khi phát triển cục bộ.

Giảng viên tạo mục trắc nghiệm với tùy chọn **Chỉ dùng trong bài đánh giá** để đưa câu hỏi vào đề. Câu hỏi ngân hàng chỉ hiện trong đề cương của giảng viên và trong lần làm bài đánh giá. Nếu một bài đánh giá cũ dùng câu hỏi luyện tập, chức năng nộp bài luyện tập liên quan mở lại sau khi đề đó đóng.

Khi triển khai production, chạy API sau reverse proxy HTTPS với `NODE_ENV=production`, đặt `FIREBASE_PROJECT_ID` và cấp thông tin xác thực Firebase qua Application Default Credentials. Cấp `JWT_ACCESS_SECRET` ngẫu nhiên từ kho bí mật, đặt `CORS_ORIGIN` thành origin HTTPS của web và chỉ đặt `TRUSTED_PROXY` khi biết địa chỉ IP trực tiếp của proxy. Proxy phải ghi đè `X-Forwarded-For` tại điểm nhận yêu cầu công khai. Nếu môi trường đã từng dùng khóa mặc định, thay khóa trước khi mở lại lưu lượng.

## Cloudflare R2

Tạo một bucket riêng tư và tạo khóa S3 có quyền **Object Read & Write** giới hạn vào bucket đó. Lấy **S3 API endpoint** theo bucket trong trang quản lý R2. [Tài liệu thiết lập R2 qua S3](https://developers.cloudflare.com/r2/get-started/s3/)

Điền bốn giá trị sau vào `secrets/r2.env`. Docker Compose chỉ nạp file này vào container API. Thư mục `secrets/` được loại khỏi Git và Docker build context.

```dotenv
R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
R2_BUCKET=codepath-assets
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
```

Khởi tạo lại API và kiểm tra kết nối khi chạy với Cloud Firestore.

```sh
docker compose --env-file .env.firestore -f docker-compose.yml -f compose.firestore.yml up -d --build --wait api
docker compose --env-file .env.firestore -f docker-compose.yml -f compose.firestore.yml exec -T api node dist/scripts/check-r2.js
```

Thêm `--write` vào lệnh kiểm tra để tải lên, đọc lại và xóa một tệp thử trong tiền tố `codepath-healthcheck/`. Khi cả hai dòng khóa để trống, API vẫn khởi động với R2 tắt.

## Video HLS trên R2

Trong cài đặt CORS của bucket R2, cho phép origin của web gửi `GET`, `HEAD` và header `Range`. Thêm origin HTTPS khi triển khai công khai. Các bài học dùng bucket riêng tư và API cấp URL ký sẵn sau khi kiểm tra quyền xem. [Cấu hình CORS của R2](https://developers.cloudflare.com/r2/buckets/cors/)

```json
[
  {
    "AllowedOrigins": ["http://localhost:5173", "http://127.0.0.1:5173"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range"],
    "ExposeHeaders": ["Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

Docker cài FFmpeg trong container API. Video mới vào hàng đợi khi tải lên. Hai lệnh cuối lần lượt kiểm kê và đưa video có sẵn vào hàng đợi của stack Cloud Firestore. Với video đã có HLS, worker chỉ đọc playlist để bổ sung thời lượng. Tiến độ được tính từ thời lượng trên máy chủ và thời gian đã trôi qua trong phiên.

```sh
docker compose --env-file .env.firestore -f docker-compose.yml -f compose.firestore.yml -f compose.sandbox.yml up -d --build --no-deps --wait api web
docker compose --env-file .env.firestore -f docker-compose.yml -f compose.firestore.yml -f compose.sandbox.yml exec -T api node dist/scripts/encode-lesson-videos.js
docker compose --env-file .env.firestore -f docker-compose.yml -f compose.firestore.yml -f compose.sandbox.yml exec -T api node dist/scripts/encode-lesson-videos.js --apply
```

Mỗi video HLS lưu một playlist và các phân đoạn fMP4 khoảng 6 giây trên R2 Standard. Trình duyệt đọc các phân đoạn trực tiếp từ R2. API cấp URL tệp gốc nếu CORS của bucket chưa cho phép origin của trình duyệt. Tiến độ gắn với mã video hiện có. R2 Standard miễn phí trong hạn mức tài khoản. Phần mã hóa dùng CPU và ổ đĩa tạm trên máy chạy Docker. [FFmpeg HLS](https://ffmpeg.org/ffmpeg-formats.html#hls-2) · [Giá R2](https://developers.cloudflare.com/r2/pricing/)

## Tài liệu

Đọc theo thứ tự trong [docs/README.md](docs/README.md). Nguồn chuẩn là [docs/requirements.md](docs/requirements.md).

## Kiểm tra tài liệu

Chạy từ thư mục gốc, cần Python 3:

```bash
python apps/tools/check_docs.py --strict     # truy vết FR, BR, AC, UC; phiên bản; liên kết
python apps/tools/generate_backlog.py --check
```

Kiểm tra sơ đồ Mermaid cần `npm install -g @mermaid-js/mermaid-cli`, rồi chạy `python apps/tools/check_mermaid.py`. CI chạy cả ba kiểm tra này cho mỗi pull request đụng đến tài liệu.

## Lộ trình

| Milestone | Nội dung |
|---|---|
| M0 | Chốt quyết định, mô hình dữ liệu Firestore, đặc tả API, kế hoạch kiểm thử |
| M1 | Lát cắt dọc chấm bài: nộp bài, hàng đợi, sandbox, verdict |
| M2 | Tài khoản, khóa học, học tập, kiểm duyệt |
| M3 | QUIZ, bài đánh giá, chấm lại, quản trị |
| M4 | Kiểm thử, dữ liệu mẫu, đóng gói, báo cáo |

Chi tiết từng mục: [docs/backlog.md](docs/backlog.md).

## Quy ước làm việc

- Nhánh `main` luôn đạt kiểm tra tài liệu. Làm việc trên nhánh `feat/...`, `fix/...`, `docs/...` rồi gộp bằng pull request.
- Commit theo dạng `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- Đổi hành vi hệ thống thì sửa tài liệu trước, ghi vào [docs/CHANGELOG.md](docs/CHANGELOG.md).
- Không commit file `.env` thật hay file báo cáo `.docx`.

## Giấy phép

Chưa xác định.
