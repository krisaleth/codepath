# UC-08 — Chạy thử code

## Sơ đồ use case chi tiết

```mermaid
flowchart LR
    %% Styles
    classDef actorPrimary fill:#1e3a5f,stroke:#64b5f6,stroke-width:2px,color:#e3f2fd
    classDef actorSecondary fill:#3e2723,stroke:#ffb74d,stroke-width:2.2px,stroke-dasharray: 5 5,color:#fff3e0
    classDef ucMain fill:#2d2d2d,stroke:#64b5f6,stroke-width:2px,color:#eceff1
    classDef ucSub fill:#1b3a2f,stroke:#81c784,stroke-width:1.5px,color:#c8e6c9
    classDef ucExtend fill:#3a1a3a,stroke:#f06292,stroke-width:1.5px,stroke-dasharray: 5 5,color:#f8bbd0
    classDef includeLine stroke:#64b5f6,stroke-width:1.5px,stroke-dasharray: 5 5
    classDef extendLine stroke:#ffb74d,stroke-width:1.5px,stroke-dasharray: 5 5

    %% Actors
    Learner((Người học)):::actorPrimary
    JudgeWorker((Judge Worker)):::actorSecondary
    Sandbox[["Sandbox Runner"]]:::actorSecondary
    Queue[["Execution Queue"]]:::actorSecondary

    %% Main UC
    UC08["UC-08<br/>Chạy thử code"]:::ucMain

    %% Sub UCs (included)
    UC08a["UC-08a<br/>Validate request<br/>(size, lang, rate limit)"]:::ucSub
    UC08b["UC-08b<br/>Enqueue execution job"]:::ucSub
    UC08c["UC-08c<br/>Execute in sandbox<br/>(UC-27)"]:::ucSub
    UC08d["UC-08d<br/>Format & return result"]:::ucSub

    %% Extended UC
    UC27["UC-27<br/>Chạy mã trong Sandbox"]:::ucExtend
    UC07["UC-07<br/>Học nội dung"]:::ucExtend

    %% Relationships
    Learner --> UC08
    JudgeWorker -.->|"<<include>>"| UC08
    UC08 -.->|"<<include>>"| UC08a
    UC08 -.->|"<<include>>"| UC08b
    UC08 -.->|"<<include>>"| UC08c
    UC08 -.->|"<<include>>"| UC08d
    UC08 -.->|"<<include>>"| UC27
    UC08 -.->|"<<extend>>\n(từ trang học)"| UC07
    UC08b --> Queue
    UC08c --> Sandbox

    %% Legend
    subgraph LEGEND["Chú thích"]
        direction TB
        LegActor["Tác nhân chính"]
        LegSys["Tác nhân hệ thống"]
        LegMain["Use case chính"]
        LegSub["Use case con (include)"]
        LegExt["Use case mở rộng (extend)"]
        LegInc["Include"]
        LegExtLine["Extend"]
    end
    class LegActor actorPrimary
    class LegSys actorSecondary
    class LegMain ucMain
    class LegSub ucSub
    class LegExt ucExtend
    class LegInc includeLine
    class LegExtLine extendLine
    style LEGEND fill:none,stroke:none
```

## Bảng đặc tả mở rộng

| Mục | Nội dung |
|---|---|
| **Tác nhân** | Người học (đã đăng nhập); hệ thống chấm bài (phụ — Judge Worker) |
| **Mô tả** | Người học chạy thử mã trên bài tập CODING. Dùng **cùng sandbox** với chấm bài (UC-27). **Không** tạo bài nộp, không ảnh hưởng điểm/tiến độ. |
| **Tiền điều kiện** | Đã đăng nhập; đã ghi danh khóa học chứa bài tập, HOẶC bài tập ở mục xem thử (Khách phải đăng nhập mới được chạy thử). |
| **Hậu điều kiện** | Hiển thị kết quả chạy (stdout, stderr, thời gian ms, bộ nhớ MB, verdict). Không ghi nhận submission. |
| **Luồng chính** | 1. Người học mở bài tập, chọn ngôn ngữ, viết code (nháp tự lưu).<br>2. Nhấn "Chạy thử", chọn test mẫu hoặc nhập input tùy chọn.<br>3. Hệ thống validate: độ dài ≤ 64 KB, ngôn ngữ được bật, rate limit (BR-13, BR-14).<br>4. Đưa job vào hàng đợi, Judge Worker thực thi trong sandbox (UC-27).<br>5. Trả kết quả realtime qua WebSocket/polling. |
| **Luồng thay thế / ngoại lệ** | 3a. Mã > 64 KB hoặc ngôn ngữ tắt → 400 (BR-13).<br>3b. Vượt rate limit → 429 (BR-14).<br>4a. Lỗi biên dịch → hiển thị stderr (compile error).<br>4b. TLE / MLE / OLE / Runtime Error → hiển thị loại lỗi tương ứng.<br>4c. Sandbox không khả dụng → "Hệ thống bận, thử lại sau" (không crash UI). |
| **Quan hệ include** | **UC-08a** Validate request (size, lang, rate limit)<br>**UC-08b** Enqueue execution job<br>**UC-08c** Execute in sandbox (UC-27)<br>**UC-08d** Format & return result<br>**UC-27** Chạy mã trong Sandbox |
| **Quan hệ extend** | **UC-07** ←extend— UC-08 (từ trang học mục CODING) |
| **Ràng buộc NFR** | NFR-07 (sandbox isolation), NFR-10 (thời gian chờ < 30s), NFR-11 (queue throughput), AC-12, AC-13, AC-17, AC-18 |
| **Quy tắc nghiệp vụ** | BR-05 (quyền truy cập), BR-10 (giới hạn tài nguyên sandbox), BR-13 (kích thước mã), BR-14 (rate limit) |
| **Khác biệt với UC-09** | Không tạo submission, không chấm test case ẩn, không cập nhật điểm/tiến độ, rate limit nhẹ hơn |
