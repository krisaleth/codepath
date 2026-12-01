# UC-15 — Tạo bài tập code và quản lý test case

## Sơ đồ use case chi tiết

```mermaid
flowchart LR
    %% Styles
    classDef actorPrimary fill:#1e3a5f,stroke:#64b5f6,stroke-width:2px,color:#e3f2fd
    classDef actorSecondary fill:#3e2723,stroke:#ffb74d,stroke-width:2px,stroke-dasharray: 5 5,color:#fff3e0
    classDef ucMain fill:#2d2d2d,stroke:#f06292,stroke-width:2px,color:#eceff1
    classDef ucSub fill:#1b3a2f,stroke:#81c784,stroke-width:1.5px,color:#c8e6c9
    classDef ucExtend fill:#3a1a3a,stroke:#ffb74d,stroke-width:1.5px,stroke-dasharray: 5 5,color:#f8bbd0
    classDef includeLine stroke:#64b5f6,stroke-width:1.5px,stroke-dasharray: 5 5
    classDef extendLine stroke:#ffb74d,stroke-width:1.5px,stroke-dasharray: 5 5

    %% Actors
    Instructor((Giảng viên)):::actorPrimary
    JudgeWorker((Judge Worker)):::actorSecondary
    Sandbox[["Sandbox Runner"]]:::actorSecondary

    %% Main UC
    UC15["UC-15<br/>Tạo bài tập code<br/>& Test case"]:::ucMain

    %% Sub UCs (included)
    UC15a["UC-15a<br/>Nhập đề bài, ngôn ngữ,<br/>limits, starter code"]:::ucSub
    UC15b["UC-15b<br/>Quản lý test case<br/>(input, output, weight, visibility)"]:::ucSub
    UC15c["UC-15c<br/>Nhập reference solution<br/>từng ngôn ngữ"]:::ucSub
    UC15d["UC-15d<br/>Validate & Run<br/>reference solution"]:::ucSub
    UC15e["UC-15e<br/>Save exercise<br/>(draft or published)"]:::ucSub

    %% Included UCs (system)
    UC27["UC-27<br/>Chạy mã trong Sandbox"]:::ucExtend
    UC28["UC-28<br/>Kiểm tra điều kiện duyệt"]:::ucExtend

    %% Relationships
    Instructor --> UC15
    JudgeWorker -.->|"<<include>>"| UC15
    UC15 -.->|"<<include>>"| UC15a
    UC15 -.->|"<<include>>"| UC15b
    UC15 -.->|"<<include>>"| UC15c
    UC15 -.->|"<<include>>"| UC15d
    UC15 -.->|"<<include>>"| UC15e
    UC15d -.->|"<<include>>"| UC27
    UC15e -.->|"<<extend>>\n(khi gửi duyệt)"| UC28
    UC15b --> Sandbox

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
| **Tác nhân** | Giảng viên; hệ thống chấm bài (phụ — Judge Worker để validate reference solution) |
| **Mô tả** | Giảng viên tạo/sửa bài tập code: đề bài, ngôn ngữ cho phép, limits, starter code, test case (input/output, trọng số, công khai/ẩn), **reference solution** cho từng ngôn ngữ. Hệ thống **bắt buộc chạy reference solution qua toàn bộ test case** trước khi cho lưu (đảm bảo bài tập chấm được). |
| **Tiền điều kiện** | Giảng viên đăng nhập, sở hữu khóa học; khóa ở `DRAFT`, `REJECTED` hoặc `PUBLISHED` (theo §3.2). |
| **Hậu điều kiện** | Bài tập lưu kèm test case & reference solution đã kiểm chứng. Khóa `PUBLISHED`: chỉ lưu nếu vẫn có test ẩn & ref solution pass. |
| **Luồng chính** | 1. Thêm mục học loại CODING, nhập đề bài (Markdown), ngôn ngữ, limits, starter code, gợi ý.<br>2. Thêm test case: input, expectedOutput, weight, isPublic (ẩn/công khai).<br>3. Nhập reference solution từng ngôn ngữ → nhấn "Kiểm tra".<br>4. Hệ thống chạy reference solution qua **tất cả** test case trong sandbox (UC-27).<br>5. Hiển thị kết quả từng test (pass/fail).<br>6. Nếu tất cả pass → cho lưu. Nếu fail → hiển thị test lỗi; `DRAFT`/`REJECTED`: lưu ở dạng nháp nhưng **không đủ điều kiện gửi duyệt**. |
| **Luồng thay thế / ngoại lệ** | 2a. Limits > max hệ thống (10s, 512MB) → từ chối.<br>5a. Ref solution fail: `DRAFT`/`REJECTED` lưu nháp OK; `PUBLISHED` **không cho lưu**.<br>6a. Sửa test case/đề bài khi đã có submission → cảnh báo, submission cũ giữ nguyên kết quả (§3.2).<br>6b. Khóa `PUBLISHED`: không cho lưu nếu thiếu test ẩn HOẶC ref solution không còn pass (§3.2).<br>\*a. Khóa người khác → 403.<br>\*b. Khóa `PENDING_REVIEW` hoặc `ARCHIVED` → không cho sửa. |
| **Quan hệ include** | **UC-15a** Nhập đề bài, ngôn ngữ, limits, starter code<br>**UC-15b** Quản lý test case (input, output, trọng số, công khai/ẩn)<br>**UC-15c** Nhập reference solution từng ngôn ngữ<br>**UC-15d** Validate & Run reference solution (qua UC-27)<br>**UC-15e** Save exercise (draft or published)<br>**UC-27** Chạy mã trong Sandbox |
| **Quan hệ extend** | **UC-28** ←extend— UC-15 (khi gửi duyệt khóa học, kiểm tra điều kiện bài code) |
| **Ràng buộc NFR** | NFR-07 (sandbox), NFR-08 (validation latency), AC-04, AC-05, AC-06, AC-43 |
| **Quy tắc nghiệp vụ** | BR-02 (sở hữu khóa), BR-09 (test ẩn không lộ), BR-10 (ref solution phải pass) |
| **Điều kiện gửi duyệt (§3.2)** | Mỗi bài CODING phải có: ≥ 1 test case ẩn, reference solution pass toàn bộ test case hiện tại |
