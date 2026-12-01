# UC-09 — Nộp bài và xem kết quả chấm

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
    ProgressSvc[["Progress Service"]]:::actorSecondary
    Queue[["Submission Queue"]]:::actorSecondary
    Realtime[["Realtime (WebSocket)"]]:::actorSecondary

    %% Main UC
    UC09["UC-09<br/>Nộp bài & Xem kết quả"]:::ucMain

    %% Sub UCs (included)
    UC09a["UC-09a<br/>Validate & Create<br/>submission QUEUED"]:::ucSub
    UC09b["UC-09b<br/>Poll/WebSocket<br/>chờ kết quả"]:::ucSub
    UC09c["UC-09c<br/>Display verdict,<br/>score, test results"]:::ucSub

    %% Included UCs (system)
    UC25["UC-25<br/>Chấm bài tự động"]:::ucExtend
    UC27["UC-27<br/>Chạy mã trong Sandbox"]:::ucExtend

    %% Relationships
    Learner --> UC09
    JudgeWorker -.->|"<<include>>"| UC09
    UC09 -.->|"<<include>>"| UC09a
    UC09 -.->|"<<include>>"| UC09b
    UC09 -.->|"<<include>>"| UC09c
    UC09 -.->|"<<include>>"| UC25
    UC25 -.->|"<<include>>"| UC27
    UC09a --> Queue
    UC09b --> Realtime
    UC09c -.->|"<<extend>>\n(khi ACCEPTED)"| UC12[("UC-12<br/>Xem tiến độ")]
    UC09c --> ProgressSvc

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
| **Tác nhân** | Người học; hệ thống chấm bài (phụ — Judge Worker) |
| **Mô tả** | Người học nộp bài tập code. Hệ thống tạo submission `QUEUED`, chấm tự động qua hàng đợi (UC-25), trả verdict/điểm realtime. Nếu `ACCEPTED` → tự đánh dấu mục hoàn thành. |
| **Tiền điều kiện** | Đã ghi danh; bài tập thuộc khóa `PUBLISHED`/`ARCHIVED` mà người học đã ghi danh. |
| **Hậu điều kiện** | Có bản ghi submission với verdict cuối, điểm, kết quả từng test. Tiến độ cập nhật nếu `ACCEPTED`. |
| **Luồng chính** | 1. Người học nhấn "Nộp bài".<br>2. Validate: quyền, ngôn ngữ, kích thước, rate limit.<br>3. Tạo submission `QUEUED`, push hàng đợi, phản hồi ngay (201).<br>4. UI polling/WebSocket hiển thị trạng thái chờ.<br>5. Judge Worker (UC-25) chạy từng test case trong sandbox (UC-27).<br>6. Tính điểm theo trọng số, xác định verdict theo §3.3.<br>7. Lưu kết quả, push realtime. Test công khai: kèm input/output; test ẩn: chỉ pass/fail.<br>8. Nếu `ACCEPTED` → tự đánh dấu mục hoàn thành. |
| **Luồng thay thế / ngoại lệ** | 2a. Rate limit → 429.<br>2b. Mã không hợp lệ → 400.<br>5a. Compile error → `COMPILE_ERROR`, điểm 0.<br>5b. Test thất bại → verdict theo §3.3: `PARTIAL` / `WRONG_ANSWER` / lỗi đầu tiên (RTE/TLE/MLE/OLE); điểm = tổng trọng số test đạt.<br>5c. Lỗi hạ tầng Judge → `INTERNAL_ERROR`, **không** tính vào lần nộp, có thể chấm lại (UC-19, UC-26).<br>\*. Client gửi kèm điểm/verdict → bỏ qua (BR-08). |
| **Quan hệ include** | **UC-09a** Validate & Create submission QUEUED<br>**UC-09b** Poll/WebSocket chờ kết quả<br>**UC-09c** Display verdict, score, test results<br>**UC-25** Chấm bài tự động<br>**UC-27** Chạy mã trong Sandbox |
| **Quan hệ extend** | **UC-12** ←extend— UC-09 (khi ACCEPTED, cập nhật tiến độ) |
| **Ràng buộc NFR** | NFR-07 (isolation), NFR-10 (latency), NFR-11 (queue reliability), AC-15 – AC-24, AC-44 |
| **Quy tắc nghiệp vụ** | BR-08 (server-side grading), BR-09 (test ẩn không lộ), BR-11 (retry/idempotent), BR-12 (re-grade), BR-14 (rate limit) |
| **Verdict priority (§3.3)** | `COMPILE_ERROR` > `RUNTIME_ERROR` > `TIME_LIMIT_EXCEEDED` > `MEMORY_LIMIT_EXCEEDED` > `OUTPUT_LIMIT_EXCEEDED` > `WRONG_ANSWER` > `PARTIAL` > `ACCEPTED` |
