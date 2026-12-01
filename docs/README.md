# Tài liệu CodePath

1. [Yêu cầu](requirements.md) và [use case](use-case.md) mô tả phạm vi và tiêu chí chấp nhận.
2. [Mô hình Firestore](data-model.md), [sơ đồ trạng thái](state-diagrams.md) và [sơ đồ tuần tự](sequence-diagram.md) mô tả cách lưu dữ liệu và xử lý các luồng.
3. [Quyết định về sandbox](adr/0001-sandbox-judge0-hay-docker.md) giải thích lựa chọn Docker.
4. [Kế hoạch kiểm thử](test-plan.md) hướng dẫn tái hiện kết quả và đo tải.
5. [Báo cáo đồ án](report.md) tổng hợp mục tiêu, kết quả và môi trường demo.

Đặc tả OpenAPI nằm tại `/api/docs` khi ứng dụng đang chạy. [Mã nguồn đặc tả](../apps/api/src/openapi.ts)
