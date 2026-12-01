# Sơ đồ Use Case - Codepath

```mermaid
flowchart LR
    KH["👤 Khách"]
    TV["👤 Người dùng đã đăng nhập"]
    NH["👤 Người học"]
    GV["👤 Giảng viên"]
    QTV["👤 Quản trị viên"]

    NH -->|kế thừa| TV
    QTV -->|kế thừa| TV

    subgraph Codepath
        direction TB

        subgraph Chung["Chung"]
            C2([Đăng nhập])
            C3([Đăng ký])
            C4([Duyệt và tìm khoá học])
            C5([Xem chi tiết khoá học])
        end

        subgraph TaiKhoan["Tài khoản"]
            C1([Quản lý hồ sơ])
            C6([Đăng xuất])
        end

        subgraph HocTap["Học tập"]
            H1([Học nội dung])
            H2([Xem lịch sử bài nộp])
            H3([Làm QUIZ, bài đánh giá])
            H4([Nộp bài và xem kết quả])
            H5([Xem tiến độ])
            H6([Làm bài code và chạy thử code])
            H7([Ghi danh])
        end

        subgraph GiangDay["Giảng dạy"]
            G1([Quản lý khoá học])
            G5([Quản lý chương và mục học])
            G2([Tạo và cấu hình bài đánh giá])
            G8([Tạo QUIZ, soạn câu hỏi])
            G4([Tạo bài tập code và test case])
            G3([Chấm bài nộp])
            G6([Xem thống kê và bài tập])
            G7([Gửi khoá học để QTV duyệt])
        end

        subgraph QuanLy["Quản lý"]
            Q1([Duyệt hoặc từ chối khoá học])
            Q2([Quản lý người dùng])
            Q3([Gỡ khoá học xuống])
            Q4([Xem thống kê hệ thống])
            Q5([Quản lí danh mục và ngôn ngữ])
        end
    end

    KH --> Chung
    TV --> Chung
    TV --> TaiKhoan
    NH --> HocTap
    GV --> Chung
    GV --> TaiKhoan
    GV --> GiangDay
    QTV --> QuanLy
```