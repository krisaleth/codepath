import { z } from 'zod';
import { languageIdSchema, registerLanguageSchema } from './modules/catalog/catalog.config.js';
import { loginSchema, passwordChangeSchema, passwordResetRequestSchema, passwordResetSchema, profileSchema,
  registerSchema, verifyRegistrationSchema } from './modules/auth/auth.schema.js';
import { submissionInput } from './modules/grading/submissions.js';
import { assessmentInputSchema, extendAssessmentSchema } from './modules/instructor/assessment.schema.js';
import { courseInputSchema, lessonInputSchema, orderInputSchema, sectionInputSchema } from './modules/instructor/course.schema.js';
import { answerInput } from './modules/learning/assessment-attempts.js';
import { codeRunInput } from './modules/learning/code-run.service.js';
import { videoProgressInput } from './modules/learning/video-progress.js';

type JSONSchema = Record<string, unknown>;
type Options = { body?: z.ZodType; status?: number; security?: 'public' | 'optional' | 'refresh';
  query?: Record<string, JSONSchema>; header?: string; upload?: string[]; response?: string; responseData?: string; example?: unknown };
const paths: Record<string, Record<string, unknown>> = {};
const string = { type: 'string' };
const integer = { type: 'integer', minimum: 1 };
const cursor = { after: string };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const envelope = (data: JSONSchema) => ({ type: 'object', required: ['data'], properties: { data } });

function operation(method: string, route: string, summary: string, options: Options = {}) {
  const { body, status = 200, security, query = {}, header, upload, response = 'application/json', responseData, example } = options;
  const path = `/api/v1${route}`;
  const parameters = [
    ...[...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: string })),
    ...Object.entries(query).map(([name, schema]) => ({ name, in: 'query', schema })),
    ...(header ? [{ name: header, in: 'header', required: true, schema: string }] : []),
  ];
  const request = body ? { 'application/json': { schema: z.toJSONSchema(body, { io: 'input', unrepresentable: 'any' }) } }
    : upload ? Object.fromEntries(upload.map((media) => [media, { schema: { type: 'string', format: 'binary' } }])) : undefined;
  const credentials = security === 'public' ? [] : security === 'optional' ? [{}, { bearerAuth: [] }]
    : security === 'refresh' ? [{ refreshCookie: [] }] : [{ bearerAuth: [] }];
  (paths[path] ??= {})[method] = {
    tags: [route.split('/')[1]], summary, security: credentials,
    ...(parameters.length ? { parameters } : {}), ...(request ? { requestBody: { required: true, content: request } } : {}),
    responses: {
      [status]: status === 307 ? { description: 'Chuyển hướng tạm thời', headers: { Location: { schema: { type: 'string', format: 'uri' } } } }
        : { description: status === 202 ? 'Đã nhận vào hàng đợi' : 'Thành công', ...(status === 204 ? {} : {
        content: { [response]: response === 'application/json' ? { schema: responseData ? envelope(ref(responseData)) : ref('Data'),
          ...(example ? { example: { data: example } } : {}) } : { schema: { type: 'string', format: 'binary' } } },
      }) },
      default: { description: 'Lỗi xác thực, quyền truy cập, dữ liệu, xung đột hoặc giới hạn tần suất',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    },
  };
}

const publicAccess = { security: 'public' } as const;
const optionalAccess = { security: 'optional' } as const;
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const auth = '/auth';
operation('post', `${auth}/register`, 'Gửi OTP đăng ký', { ...publicAccess, body: registerSchema, status: 202 });
operation('post', `${auth}/register/verify`, 'Xác thực OTP và tạo tài khoản', { ...publicAccess, body: verifyRegistrationSchema, status: 201 });
operation('post', `${auth}/login`, 'Đăng nhập và cấp phiên', { ...publicAccess, body: loginSchema });
operation('post', `${auth}/refresh`, 'Đổi refresh token và cấp access token', { security: 'refresh' });
operation('post', `${auth}/logout`, 'Thu hồi phiên', { security: 'refresh' });
operation('post', `${auth}/password/reset/request`, 'Yêu cầu OTP đặt lại mật khẩu', { ...publicAccess, body: passwordResetRequestSchema, status: 202 });
operation('post', `${auth}/password/reset`, 'Đặt lại mật khẩu bằng OTP', { ...publicAccess, body: passwordResetSchema, status: 204 });
operation('get', `${auth}/me`, 'Xem hồ sơ');
operation('patch', `${auth}/me`, 'Sửa hồ sơ', { body: profileSchema });
operation('get', `${auth}/me/avatar`, 'Đọc ảnh đại diện', { response: 'image/webp' });
operation('put', `${auth}/me/avatar`, 'Tải ảnh đại diện', { upload: imageTypes });
operation('delete', `${auth}/me/avatar`, 'Xóa ảnh đại diện');
operation('post', `${auth}/me/password`, 'Đổi mật khẩu', { body: passwordChangeSchema, status: 204 });

const catalog = '/courses';
const course = `${catalog}/{courseId}`;
operation('get', catalog, 'Khám phá khóa học', { ...optionalAccess,
  query: { q: string, categoryId: string, difficulty: string, language: string, sort: string, page: integer } });
operation('get', `${catalog}/filters`, 'Danh mục và ngôn ngữ', optionalAccess);
operation('get', course, 'Thông tin khóa học', optionalAccess);
operation('get', `${course}/lessons/{lessonId}`, 'Nội dung bài học được cấp quyền', optionalAccess);
operation('get', `${course}/lesson-images/{assetId}`, 'Đọc ảnh bài học', { ...optionalAccess, query: { lessonId: string }, response: 'image/webp' });
operation('get', `${course}/lesson-videos/{assetId}/playback`, 'Lấy URL HLS hoặc tệp gốc trên R2 theo quyền truy cập bài học', { ...optionalAccess, query: { lessonId: string, format: string } });
operation('get', `${course}/lesson-videos/{assetId}/stream`, 'Đổi vé phát cũ thành URL R2 ký sẵn', {
  ...publicAccess, query: { ticket: string }, status: 307,
});

const learning = `/learning${course}`;
const lesson = `${learning}/lessons/{lessonId}`;
operation('get', '/learning/courses', 'Khóa đang học, tiến độ và điểm bài đánh giá');
operation('put', `${learning}/enrollment`, 'Đăng ký khóa học');
operation('delete', `${learning}/enrollment`, 'Hủy đăng ký khóa học');
operation('put', `${lesson}/completion`, 'Xác nhận đã đọc văn bản hoặc đã xem video liên kết');
operation('put', `${lesson}/video-progress`, 'Lưu các đoạn đã xem và hoàn thành video khi đạt 90%', { body: videoProgressInput });
operation('post', `${lesson}/quiz-attempts`, 'Nộp trắc nghiệm bài học', { body: z.object({
  attemptId: z.uuid(), revision: z.string(), answers: z.array(z.array(z.number().int().nonnegative())),
}) });
operation('post', `${lesson}/run`, 'Chạy thử mã', { body: codeRunInput, responseData: 'Execution', example: {
  resultType: 'OK', stdout: '8\n', stderr: '', executionTimeMs: 48, memoryUsedKb: 14080, passed: true,
} });
operation('get', `${lesson}/submissions`, 'Lịch sử bài nộp', { query: { ...cursor, limit: { ...integer, maximum: 50 } } });
operation('post', `${lesson}/submissions`, 'Nộp bài code', { body: submissionInput, status: 202, responseData: 'Submission' });
operation('get', `${lesson}/submissions/{submissionId}`, 'Mã đã nộp, kết quả từng test và tiến độ', { responseData: 'SubmissionDetail' });
const assessments = `${learning}/assessments`;
const attempt = `${assessments}/{assessmentId}/attempts/{attemptId}`;
operation('get', assessments, 'Bài đánh giá của khóa đã đăng ký');
operation('get', `${assessments}/{assessmentId}/attempts`, 'Lịch sử các lần làm của học viên', { query: cursor });
operation('post', `${assessments}/{assessmentId}/start`, 'Bắt đầu hoặc tiếp tục một lượt thi', { responseData: 'AssessmentAttempt' });
operation('get', attempt, 'Lượt thi, đồng hồ máy chủ, nháp và kết quả theo quyền hiển thị', { responseData: 'AssessmentAttempt' });
operation('put', `${attempt}/answers/{itemId}`, 'Lưu nháp một câu', { body: answerInput });
operation('post', `${attempt}/submit`, 'Nộp lượt thi và chấm theo bản sao đề', { responseData: 'AssessmentAttempt' });
operation('post', `${attempt}/tab-leave`, 'Ghi nhận rời tab trong thời gian làm bài');

const teacher = `/instructor${course}`;
operation('get', '/instructor/categories', 'Danh mục của giảng viên');
operation('get', '/instructor/languages', 'Ngôn ngữ cho bài học');
operation('get', '/instructor/courses', 'Khóa học của giảng viên');
operation('post', '/instructor/courses', 'Tạo khóa học', { body: courseInputSchema, status: 201 });
operation('get', teacher, 'Soạn khóa học');
operation('put', teacher, 'Sửa thông tin khóa học', { body: courseInputSchema });
operation('delete', teacher, 'Xóa khóa nháp đủ điều kiện', { status: 204 });
operation('get', `${teacher}/insights`, 'Thống kê khóa học theo quyền sở hữu');
operation('get', `${teacher}/learners`, 'Học viên đã đăng ký', { query: cursor });
operation('get', `${teacher}/submissions`, 'Bài nộp trong khóa', { query: cursor });
operation('post', `${teacher}/submissions/{submissionId}/rejudge`, 'Chấm lại bài lỗi trong khóa', { status: 202 });
operation('post', `${teacher}/submit`, 'Gửi khóa học để duyệt');
operation('post', `${teacher}/reference-check`, 'Kiểm tra tất cả lời giải và test case', { body: lessonInputSchema });
operation('post', `${teacher}/lesson-images`, 'Tải ảnh lên R2', { upload: imageTypes, status: 201 });
operation('post', `${teacher}/lesson-videos`, 'Tải video lên R2 và đưa vào hàng đợi mã hóa HLS', { upload: ['video/mp4', 'video/webm'], header: 'X-Video-Name', status: 201 });
const section = `${teacher}/sections/{sectionId}`;
operation('post', `${teacher}/sections`, 'Tạo chương', { body: sectionInputSchema.extend({ firstLesson: lessonInputSchema.optional() }), status: 201 });
operation('put', `${teacher}/sections/order`, 'Sắp xếp chương', { body: orderInputSchema });
operation('put', section, 'Sửa chương', { body: sectionInputSchema });
operation('delete', section, 'Xóa chương');
operation('get', `${teacher}/lessons/{lessonId}`, 'Đọc nội dung để sửa');
operation('post', `${section}/lessons`, 'Tạo mục học', { body: lessonInputSchema, status: 201 });
operation('put', `${section}/lessons/order`, 'Sắp xếp mục học', { body: orderInputSchema });
operation('put', `${section}/lessons/{lessonId}`, 'Sửa mục học', { body: lessonInputSchema });
operation('delete', `${section}/lessons/{lessonId}`, 'Xóa mục học');
operation('get', `${teacher}/assessments`, 'Bài đánh giá đã soạn');
operation('get', `${teacher}/assessments/sources`, 'Câu hỏi và bài tập có thể sao chép');
operation('get', `${teacher}/assessments/{assessmentId}`, 'Cấu hình bài đánh giá');
operation('post', `${teacher}/assessments`, 'Tạo bài đánh giá', { body: assessmentInputSchema, status: 201 });
operation('put', `${teacher}/assessments/{assessmentId}`, 'Sửa bài đánh giá chưa có lần làm', { body: assessmentInputSchema });
operation('patch', `${teacher}/assessments/{assessmentId}/closing-date`, 'Gia hạn ngày đóng', { body: extendAssessmentSchema });

const admin = '/admin';
operation('get', `${admin}/stats`, 'Thống kê hệ thống');
operation('get', `${admin}/submissions/internal-errors`, 'Bài nộp lỗi hệ thống', { query: cursor });
operation('post', `${admin}/submissions/{submissionId}/rejudge`, 'Chấm lại bài nộp lỗi', { status: 202 });
operation('get', `${admin}/users`, 'Tìm và lọc người dùng', { query: { ...cursor, role: string, active: { type: 'boolean' }, q: string } });
operation('patch', `${admin}/users/{userId}/status`, 'Thay đổi trạng thái tài khoản', { body: z.object({ isActive: z.boolean() }) });
operation('get', `${admin}/courses`, 'Danh sách khóa theo trạng thái', { query: { ...cursor, status: string } });
operation('get', `${admin}/courses/{courseId}`, 'Chi tiết khóa học kiểm duyệt');
operation('get', `${admin}/courses/{courseId}/lessons/{lessonId}`, 'Xem mục học để kiểm duyệt');
operation('post', `${admin}/courses/{courseId}/review`, 'Duyệt hoặc từ chối khóa học', { body: z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVE'), submittedAt: z.iso.datetime() }),
  z.object({ decision: z.literal('REJECT'), submittedAt: z.iso.datetime(), reason: z.string().min(10).max(1000) }),
]) });
operation('post', `${admin}/courses/{courseId}/archive`, 'Lưu trữ khóa đã xuất bản');
operation('get', `${admin}/categories`, 'Danh mục');
operation('post', `${admin}/categories`, 'Tạo danh mục', { body: z.object({ name: z.string().min(1).max(100) }), status: 201 });
operation('put', `${admin}/categories/{categoryId}`, 'Đổi tên danh mục', { body: z.object({ name: z.string().min(1).max(100) }) });
operation('delete', `${admin}/categories/{categoryId}`, 'Xóa danh mục chưa sử dụng', { status: 204 });
operation('get', `${admin}/languages`, 'Cấu hình giới hạn ngôn ngữ');
operation('post', `${admin}/languages`, 'Đăng ký ngôn ngữ lập trình', {
  body: registerLanguageSchema, status: 201,
});
operation('patch', `${admin}/languages/{languageId}`, 'Bật hoặc tắt ngôn ngữ', { body: z.object({ enabled: z.boolean() }) });

export const openapi = {
  openapi: '3.1.0', info: { title: 'CodePath REST API', version: '1.0.0' }, paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      refreshCookie: { type: 'apiKey', in: 'cookie', name: 'refreshToken' },
    },
    schemas: {
      Data: envelope({}),
      Execution: { type: 'object', required: ['resultType', 'stdout', 'stderr', 'executionTimeMs', 'memoryUsedKb'], properties: {
        resultType: { enum: ['OK', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED'] },
        stdout: string, stderr: string, executionTimeMs: { type: 'integer', minimum: 0 },
        memoryUsedKb: { type: ['integer', 'null'], minimum: 0 }, compileMessage: string, passed: { type: 'boolean' },
      } },
      Submission: { type: 'object', required: ['id', 'language', 'status', 'verdict', 'score', 'maxScore', 'createdAt'], properties: {
        id: { ...string, format: 'uuid' }, language: { ...string, pattern: '^[a-z][a-z0-9-]{0,31}$' },
        status: { enum: ['QUEUED', 'RUNNING', 'COMPLETED'] }, verdict: { enum: [null, 'ACCEPTED', 'PARTIAL', 'WRONG_ANSWER',
          'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INTERNAL_ERROR'] },
        score: { type: ['number', 'null'], minimum: 0 }, maxScore: { type: 'number', minimum: 0 },
        createdAt: { ...string, format: 'date-time' }, finishedAt: { type: ['string', 'null'], format: 'date-time' },
      } },
      SubmissionDetail: { allOf: [ref('Submission'), { type: 'object', required: ['code'], properties: {
        code: string, gradingDurationMs: { type: ['integer', 'null'] }, tests: { type: 'array', items: {
          oneOf: [
            { type: 'object', required: ['number', 'passed', 'isHidden'], additionalProperties: false,
              properties: { number: integer, passed: { type: 'boolean' }, isHidden: { const: true } } },
            { type: 'object', required: ['number', 'passed', 'isHidden', 'input', 'expectedOutput', 'stdout', 'stderr'],
              properties: { number: integer, passed: { type: 'boolean' }, isHidden: { const: false }, input: string,
                expectedOutput: string, stdout: string, stderr: string, outputTruncated: { type: 'boolean' } } },
          ],
        } }, progress: { type: ['object', 'null'] },
      } }] },
      AssessmentAttempt: { type: 'object', required: ['attemptId', 'assessmentId', 'status', 'serverNow', 'dueAt', 'items', 'answers'], properties: {
        attemptId: { ...string, format: 'uuid' }, assessmentId: { ...string, format: 'uuid' },
        status: { enum: ['IN_PROGRESS', 'SUBMITTED', 'GRADED'] }, number: integer,
        serverNow: { type: 'integer', description: 'Thời gian máy chủ tính theo mili giây Unix' },
        dueAt: { type: 'integer', description: 'Hạn nộp tính theo mili giây Unix' },
        items: { type: 'array', items: { type: 'object' } }, answers: { type: 'object' }, score: { type: ['number', 'null'] },
        waitingForRejudge: { type: 'boolean' },
      } },
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'object', required: ['code', 'message'],
        properties: { code: string, message: string, details: { type: 'array', items: {} } } } } },
    },
  },
};
