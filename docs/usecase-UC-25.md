# UC-25 — Chấm bài tự động

## Sơ đồ use case chi tiết

```mermaid
flowchart LR
    %% Styles
    classDef actorPrimary fill:#1e3a5f,stroke:#64b5f6,stroke-width:2px,color:#e3f2fd
    classDef actorSecondary fill:#3e2723,stroke:#ffb74d,stroke-width:2.2px,stroke-dasharray: 5 5,color:#fff3e0
    classDef ucMain fill:#2d2d2d,stroke:#ffb74d,stroke-width:2px,color:#eceff1
    classDef ucSub fill:#1b3a2f,stroke:#81c784,stroke-width:1.5px,color:#c8e6c9
    classDef ucExtend fill:#3a1a3a,stroke:#f06292,stroke-width:1.5px,stroke-dasharray: 5 5,color:#f8bbd0
    classDef includeLine stroke:#64b5f6,stroke-width:1.5px,stroke-dasharray: 5 5
    classDef extendLine stroke:#ffb74d,stroke-width:1.5px,stroke-dasharray: 5 5

    %% Actors
    JudgeWorker((Judge Worker<br/>auto-scaling pool)):::actorSecondary
    Scheduler((Scheduler)):::actorSecondary
    Sandbox[["Sandbox Runner"]]:::actorSecondary
    Queue[["Submission Queue"]]:::actorSecondary
    ProgressSvc[["Progress Service"]]:::actorSecondary
    Realtime[["Realtime (WebSocket)"]]:::actorSecondary
    Database[["Submission DB"]]:::actorSecondary

    %% Main UC
    UC25["UC-25<br/>Chấm bài tự động"]:::ucMain

    %% Sub UCs (included)
    UC25a["UC-25a<br/>Dequeue (lease 5min)<br/>& mark RUNNING"]:::ucSub
    UC25b["UC-25b<br/>Compile code<br/>in sandbox"]:::ucSub
    UC25c["UC-25c<br/>Run test cases<br/>parallel (UC-27)"]:::ucSub
    UC25d["UC-25d<br/>Calculate score<br/>& verdict (§3.3)"]:::ucSub
    UC25e["UC-25e<br/>Transactional commit<br/>& push realtime"]:::ucSub

    %% Included UCs (system)
    UC27["UC-27<br/>Chạy mã trong Sandbox"]:::ucExtend
    UC26["UC-26<br/>Tự nộp & Phục hồi<br/>bài kẹt"]:::ucExtend
    UC19["UC-19<br/>Chấm lại bài nộp"]:::ucExtend

    %% Relationships
    JudgeWorker --> UC25
    Scheduler -.->|"<<include>>"| UC25
    UC25 -.->|"<<include>>"| UC25a
    UC25 -.->|"<<include>>"| UC25b
    UC25 -.->|"<<include>>"| UC25c
    UC25 -.->|"<<include>>"| UC25d
    UC25 -.->|"<<include>>"| UC25e
    UC25c -.->|"<<include>>"| UC27
    UC25 -.->|"<<extend>>\n(khi re-grade)"| UC19
    UC25 -.->|"<<extend>>\n(nhánh tự nộp)"| UC26
    UC25a --> Queue
    UC25a --> Database
    UC25b --> Sandbox
    UC25c --> Sandbox
    UC25e --> Database
    UC25e --> ProgressSvc
    UC25e --> Realtime

    %% Legend
    subgraph LEGEND["Chú thích"]
        direction TB
        LegActor["Tác nhân chính"]
        LegSys["Tác nhân hệ thống"]
        LegMain["Use case chính"]
        LegSub["Use case con (include)"]
        LegExt["Use case mở rộng (extend)"]
        LegAssoc["Truy cập"]
        LegInc["Include"]
        LegExtLine["Extend"]
    end
    class LegActor actorPrimary
    class LegSys actorSecondary
    class LegMain ucMain
    class LegSub ucSub
    class LegExt ucExtend
    class LegAssoc assocLine
    class LegInc includeLine
    class LegExtLine extendLine
    style LEGEND fill:none,stroke:none
```

## Bảng đặc tả mở rộng

| Mục | Nội dung |
|---|---|
| **Tác nhân** | Hệ thống chấm bài (Judge Worker — auto-scaling pool) |
| **Mô tả** | Worker liên tục dequeue submission `QUEUED`, chuyển `RUNNING`, chạy từng test case trong sandbox mới (UC-27), so sánh output, tính điểm, xác định verdict, lưu transactional, push realtime. Xử lý retry, idempotency, race condition với UC-26. |
| **Tiền điều kiện** | Có submission `QUEUED` trong hàng đợi. |
| **Hậu điều kiện** | Submission có verdict cuối, điểm, kết quả từng test. Nếu `ACCEPTED` → tiến độ mục = 100%. |
| **Luồng chính** | 1. Worker dequeue job (lease 5 phút).<br>2. Đọc submission & test cases.<br>3. Cập nhật status = `RUNNING`.<br>4. **Biên dịch**: nếu fail → `COMPILE_ERROR`, score=0, kết thúc.<br>5. **Chạy test case** (song song, mỗi test sandbox mới qua UC-27).<br>6. So sánh output (trim, exact match), ghi testResult.<br>7. Tính điểm = Σ(weight_i × passed_i) / Σ(weight_i) × maxScore.<br>8. Xác định verdict theo priority §3.3.<br>9. Kiểm tra submission vẫn `RUNNING` (tránh race UC-26).<br>10. Transaction: cập nhật submission `GRADED`, ghi verdict/score/gradedAt.<br>11. Nếu `ACCEPTED` → Progress Service đánh dấu mục hoàn thành.<br>12. Push realtime qua WebSocket. |
| **Luồng thay thế / ngoại lệ** | 4a. Compile error → `COMPILE_ERROR`, điểm 0, không chạy test.<br>5a. Sandbox lỗi hạ tầng → retry (max 3 lần, backoff); vẫn fail → `INTERNAL_ERROR`.<br>9a. Submission đã không còn `RUNNING` (UC-26 chuyển `INTERNAL_ERROR` hoặc user đã chấm lại) → **bỏ qua kết quả đến muộn** (§3.3), ack job.<br>\*. Retry job → idempotent (submissionId + testCaseId unique), không tạo bản ghi trùng. |
| **Quan hệ include** | **UC-25a** Dequeue (lease 5min) & mark RUNNING<br>**UC-25b** Compile code in sandbox<br>**UC-25c** Run test cases parallel (qua UC-27)<br>**UC-25d** Calculate score & verdict (§3.3)<br>**UC-25e** Transactional commit & push realtime<br>**UC-27** Chạy mã trong Sandbox |
| **Quan hệ extend** | **UC-19** ←extend— UC-25 (khi chấm lại bài nộp INTERNAL_ERROR)<br>**UC-26** ←extend— UC-25 (nhánh tự nộp bài đánh giá qua Scheduler) |
| **Ràng buộc NFR** | NFR-07 (isolation), NFR-10 (throughput), NFR-11 (reliability), AC-44 |
| **Quy tắc nghiệp vụ** | BR-08 (server-side grading), BR-10 (resource limits), BR-11 (retry/idempotent), BR-12 (re-grade) |
| **Verdict priority (§3.3)** | `COMPILE_ERROR` > `RUNTIME_ERROR` > `TIME_LIMIT_EXCEEDED` > `MEMORY_LIMIT_EXCEEDED` > `OUTPUT_LIMIT_EXCEEDED` > `WRONG_ANSWER` > `PARTIAL` > `ACCEPTED` |
| **Race condition handling** | Lease-based dequeue; status check before commit; UC-26 stale result discarded (§3.3) |
