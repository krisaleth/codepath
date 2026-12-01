# UC-06 — Ghi danh và hủy ghi danh khóa học

## Sơ đồ use case chi tiết

```mermaid
flowchart LR
    HV["Người học"]

    subgraph System["CodePath"]
        UC1(["Ghi danh khóa học"])
        UC2(["Hủy ghi danh khóa học"])
        UC3(["Đăng nhập"])
        UC4(["Kiểm tra điều kiện ghi danh"])
        UC5(["Kiểm tra trạng thái ghi danh"])
    end

    HV --- UC1
    HV --- UC2

    UC1 -.->|include| UC4
    UC2 -.->|include| UC5
    UC1 -.->|include| UC3
    UC2 -.->|include| UC3
```

## Bảng đặc tả mở rộng

| Mục | Nội dung |
|---|---|
| **Tác nhân** | Người học (hoặc Giảng viên với khóa của người khác) |
| **Mô tả** | Người học ghi danh vào khóa học ĐÃ_CÔNG_BỐ; tiến độ được khôi phục nếu từng ghi danh. Hủy ghi danh xóa bản ghi ghi danh nhưng giữ tiến độ/bài nộp. |
| **Tiền điều kiện** | Đã đăng nhập; khóa học ở trạng thái ĐÃ_CÔNG_BỐ (khi ghi danh). |
| **Hậu điều kiện** | **Ghi danh**: tồn tại đúng 1 bản ghi `(userId, courseId)`; tiến độ = 0% (mới) hoặc khôi phục giá trị cũ. **Hủy**: bản ghi ghi danh bị xóa mềm, tiến độ & bài nộp giữ nguyên (§3.5). |
| **Luồng chính (ghi danh)** | 1. Người dùng nhấn "Ghi danh" ở trang chi tiết khóa học.<br>2. Hệ thống kiểm tra: course.status == `PUBLISHED` ∧ userId ≠ course.instructorId.<br>3. Hệ thống tạo bản ghi ghi danh (không bị ảnh hưởng khi lặp lại: chỉ mục duy nhất trên `(userId, courseId)`).<br>4. Hệ thống khởi tạo tiến độ từng mục học = 0% (hoặc khôi phục).<br>5. Chuyển người dùng đến trang học khóa học. |
| **Luồng hủy ghi danh** | H1. Người học chọn "Hủy ghi danh".<br>H2. Hệ thống xác nhận; nếu course.status == `ARCHIVED` → cảnh báo không ghi danh lại được.<br>H3. Hệ thống xóa mềm bản ghi ghi danh (trạng thái = `WITHDRAWN`); tiến độ & bài nộp **không** bị xóa. |
| **Luồng thay thế / ngoại lệ** | 2a. Khóa học không `PUBLISHED` → 400, không ghi danh.<br>2b. Người dùng là chủ khóa học → 403.<br>3a. Đã ghi danh (kể cả điều kiện đua) → chỉ mục duy nhất chặn trùng; trả bản ghi ghi danh hiện có, `restored: true`.<br>H2a. Đang có lần làm bài đánh giá `IN_PROGRESS` → chưa quyết định (xem yêu cầu §10). |
| **Quan hệ bao gồm** | **UC-06a** Tạo bản ghi ghi danh (không bị ảnh hưởng khi lặp lại, chỉ mục duy nhất)<br>**UC-06b** Khởi tạo/Khôi phục tiến độ mục học<br>**UC-06c** Xóa mềm bản ghi ghi danh (Đã rút) |
| **Quan hệ mở rộng** | **UC-05** ←mở rộng— UC-06 (từ trang chi tiết khóa học) |
| **Ràng buộc NFR** | NFR-08 (độ trễ < 500ms), NFR-13 (khóa không bị ảnh hưởng khi lặp lại), AC-09, AC-10, AC-14 |
| **Quy tắc nghiệp vụ** | BR-01 (mỗi user-course chỉ 1 bản ghi ghi danh), BR-04 (chỉ ĐÃ_CÔNG_BỐ mới ghi danh), BR-06 (hủy giữ tiến độ) |
| **Trạng thái bản ghi ghi danh** | `ACTIVE` → `WITHDRAWN` (hủy) → không thể quay lại `ACTIVE` nếu khóa học `ARCHIVED` |
