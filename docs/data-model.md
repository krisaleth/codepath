# Mô hình dữ liệu Firestore của CodePath

API và worker truy cập cơ sở dữ liệu bằng Firebase Admin SDK. Security Rules từ chối truy cập trực tiếp của máy khách. API kiểm tra vai trò và phạm vi khóa học trước khi trả dữ liệu. [Security Rules](../apps/firestore.rules)

| Collection hoặc đường dẫn | Khóa tài liệu | Dữ liệu chính |
|---|---|---|
| `users` | UUID người dùng | Vai trò, hồ sơ, mã ảnh đại diện, băm mật khẩu, trạng thái hoạt động và phiên. |
| `emails` | Email chuẩn hóa | Ánh xạ email duy nhất tới người dùng. |
| `registration_otps`, `password_reset_otps`, `refresh_tokens` | ID thử thách hoặc khóa phiên | Trạng thái, mã băm, hạn dùng, số lần nhập hoặc thông tin thu hồi. |
| `categories`, `settings/languages` | ID danh mục hoặc `languages` | Tên danh mục, trạng thái sử dụng và cấu hình hỗ trợ ngôn ngữ. |
| `courses` | UUID khóa học | Chủ sở hữu, trạng thái duyệt, đề cương sắp thứ tự và bộ đếm ghi danh. |
| `courses/{id}/lessons` | UUID mục học | Văn bản, video, bài code hoặc câu hỏi trắc nghiệm. Test ẩn và lời giải nằm trong tài liệu riêng tư phía máy chủ. |
| `courses/{id}/reference_checks` | Băm cấu hình chấm | Ghi nhận bộ test và lời giải đã qua kiểm tra trước khi gửi duyệt. |
| `courses/{id}/lesson_videos` | UUID tệp | Tên tệp và thông tin tra cứu đối tượng R2. |
| `enrollments`, `course_progress` | `{userId}_{courseId}` | Bản ghi ghi danh và kết quả theo mục học. Tiến độ tồn tại sau khi hủy ghi danh. |
| `quiz_attempts` | `{userId}_{attemptId}` | Bản sửa nội dung, câu trả lời và kết quả để hỗ trợ nộp lại cùng yêu cầu. |
| `submissions` | `{userId}_{submissionId}` hoặc `assessment_{attemptId}_{itemId}` | Mã nguồn, ngôn ngữ, trạng thái, verdict, điểm, thời hạn phục hồi và phiên chấm. `historyKey` chỉ có ở bài luyện tập. |
| `submissions/{id}/grading_snapshot/tests` | `tests` | Bản sao test và giới hạn dùng cho lần chấm. |
| `submissions/{id}/grading_runs` | Phiên chấm cũ | Kết quả trước khi chấm lại và người yêu cầu chấm lại. |
| `courses/{id}/assessments` | UUID bài đánh giá | Lịch, thời lượng, điểm, chế độ hiển thị đáp án và bản sao câu hỏi hoặc bài code. |
| `assessment_attempt_state` | `{userId}_{assessmentId}` | Số lượt đã dùng, lượt đang hoạt động, lượt gần nhất và điểm cao nhất. |
| `assessment_attempts` | UUID lượt làm | Hạn nộp, thứ tự câu và đáp án, trạng thái, kết quả, thời điểm nộp và số lần rời tab. |
| `assessment_attempts/{id}/answers` | UUID mục | Một câu trả lời nháp gồm lựa chọn trắc nghiệm hoặc ngôn ngữ và mã nguồn. |

Bản ghi nộp code và snapshot được tạo trong một transaction. Worker nhận Redis job gồm ID bản ghi và phiên chấm. Worker chỉ ghi kết quả khi phiên còn hợp lệ, rồi cập nhật điểm cao nhất và trạng thái hoàn thành trong cùng transaction. Bài code của một kỳ đánh giá đi vào kết quả lượt thi theo `attemptId` và `itemId`.

Lịch sử bài nộp và lượt thi dùng `historyKey` theo người dùng và tài nguyên để phân trang. Scheduler tra cứu `recoverAt` và `autoSubmitAt` để chỉ đọc bản ghi đến hạn. File chỉ mục khai báo truy vấn lọc người dùng theo vai trò, trạng thái và ngày tạo. [Chỉ mục Firestore](../firestore.indexes.json)
