import type { BuiltinLanguageId } from '../../modules/catalog/catalog.config.js';
import type { CourseStatus } from '../../modules/instructor/course.service.js';
import type { CodingLesson } from '../../modules/instructor/reference-proof.js';
import type { LessonInput } from '../../modules/instructor/course.schema.js';

type Quiz = Extract<LessonInput, { type: 'QUIZ' }>;
type Exercise = { title: string; problem: string; hint: string; args: string[]; outputs: [string, string][];
  expressions: Record<BuiltinLanguageId, string> };

const exercises = {
  total: { title: 'Tính tổng đơn hàng', problem: 'Hai mặt hàng có giá lần lượt là `a` và `b`. In tổng giá chưa có phụ phí.',
    hint: 'Đọc cả hai giá trên cùng một dòng rồi cộng.', args: ['a', 'b'], outputs: [['120 85', '205'], ['0 45', '45'], ['999 1', '1000']],
    expressions: { python3: 'a + b', javascript: 'a + b', cpp17: 'a + b' } },
  larger: { title: 'Chọn mức cao hơn', problem: 'Cho hai số nguyên `a` và `b`. In số lớn hơn. Hai giá trị có thể bằng nhau hoặc âm.',
    hint: 'Thêm test khi hai số bằng nhau.', args: ['a', 'b'], outputs: [['4 9', '9'], ['-8 -2', '-2'], ['7 7', '7']],
    expressions: { python3: 'max(a, b)', javascript: 'Math.max(a, b)', cpp17: 'std::max(a, b)' } },
  range: { title: 'Cộng từ 1 đến n', problem: 'Đọc `a` trong đoạn [0, 1.000.000]. In tổng các số nguyên từ 1 tới `a`.',
    hint: 'Ghép số đầu và cuối để tìm công thức tính tổng.', args: ['a'], outputs: [['5', '15'], ['0', '0'], ['1000000', '500000500000']],
    expressions: { python3: 'a * (a + 1) // 2', javascript: 'a * (a + 1) / 2', cpp17: 'a * (a + 1) / 2' } },
  elapsed: { title: 'Đổi dữ liệu thời lượng', problem: 'Đọc số giờ `a` và số phút `b`. In thời lượng tính theo phút.',
    hint: 'Mỗi giờ có 60 phút.', args: ['a', 'b'], outputs: [['1 25', '85'], ['0 7', '7'], ['23 59', '1439']],
    expressions: { python3: 'a * 60 + b', javascript: 'a * 60 + b', cpp17: 'a * 60 + b' } },
  ticket: { title: 'Kiểm tra điều kiện tham gia', problem: 'Đọc tuổi `a` và điểm kiểm tra `b`. In `YES` khi tuổi từ 16 và điểm từ 70, các trường hợp còn lại in `NO`.',
    hint: 'Kiểm tra riêng mốc 16 và 70.', args: ['a', 'b'], outputs: [['16 70', 'YES'], ['15 95', 'NO'], ['22 69', 'NO']],
    expressions: { python3: '"YES" if a >= 16 and b >= 70 else "NO"', javascript: 'a >= 16 && b >= 70 ? "YES" : "NO"',
      cpp17: 'a >= 16 && b >= 70 ? "YES" : "NO"' } },
  median: { title: 'Giá trị ở giữa', problem: 'Đọc ba số nguyên `a b c`. In giá trị đứng giữa sau khi sắp xếp tăng dần.',
    hint: 'Có thể sắp xếp ba phần tử rồi lấy phần tử thứ hai.', args: ['a', 'b', 'c'], outputs: [['9 3 7', '7'], ['6 6 4', '6'], ['-5 -2 -7', '-5']],
    expressions: { python3: 'sorted([a, b, c])[1]', javascript: '[a, b, c].sort((x, y) => x - y)[1]', cpp17: 'a + b + c - std::min({a,b,c}) - std::max({a,b,c})' } },
  span: { title: 'Biên độ của ba giá trị', problem: 'Đọc ba số nguyên `a b c`. In hiệu giữa giá trị lớn nhất và nhỏ nhất.',
    hint: 'Biên độ bằng 0 khi ba giá trị giống nhau.', args: ['a', 'b', 'c'], outputs: [['1 11 6', '10'], ['8 8 8', '0'], ['-12 -4 -9', '8']],
    expressions: { python3: 'max(a,b,c) - min(a,b,c)', javascript: 'Math.max(a,b,c) - Math.min(a,b,c)', cpp17: 'std::max({a,b,c}) - std::min({a,b,c})' } },
  remainder: { title: 'Chia theo kích cỡ lô', problem: 'Có `a` sản phẩm và mỗi lô chứa `b` sản phẩm. Với `a ≥ 0` và `b > 0`, in số sản phẩm còn dư.',
    hint: 'Dùng phép chia lấy dư.', args: ['a', 'b'], outputs: [['17 5', '2'], ['0 4', '0'], ['30 10', '0']],
    expressions: { python3: 'a % b', javascript: 'a % b', cpp17: 'a % b' } },
  digits: { title: 'Tổng chữ số trong mã đơn', problem: 'Cho một số nguyên `a` có trị tuyệt đối tối đa 1.000.000.000. In tổng các chữ số của trị tuyệt đối.',
    hint: 'Bỏ qua dấu âm. Kiểm tra trường hợp số chứa chữ số 0.', args: ['a'], outputs: [['2026', '10'], ['-805', '13'], ['0', '0']],
    expressions: { python3: 'sum(map(int, str(abs(a))))', javascript: '[...String(Math.abs(a))].reduce((sum, x) => sum + Number(x), 0)',
      cpp17: '[](long long n){long long answer=0; for(n=std::llabs(n);n;n/=10) answer+=n%10; return answer;}(a)' } },
  boxes: { title: 'Tính số hộp vận chuyển', problem: 'Có `a` sản phẩm và mỗi hộp đựng được tối đa `b` sản phẩm. Với `a ≥ 0`, `b > 0`, in số hộp tối thiểu.',
    hint: 'Khi còn sản phẩm dư, cần thêm một hộp.', args: ['a', 'b'], outputs: [['23 5', '5'], ['0 6', '0'], ['32 8', '4']],
    expressions: { python3: '(a + b - 1) // b', javascript: 'Math.ceil(a / b)', cpp17: '(a + b - 1) / b' } },
  overlap: { title: 'Số vị trí còn trống', problem: 'Kho có sức chứa `a` và đang sử dụng `b` vị trí. In số chỗ còn trống, hoặc 0 khi quá tải.',
    hint: 'Kết quả không thể âm.', args: ['a', 'b'], outputs: [['40 26', '14'], ['10 10', '0'], ['8 11', '0']],
    expressions: { python3: 'max(0, a - b)', javascript: 'Math.max(0, a - b)', cpp17: 'std::max(0LL, a - b)' } },
  average: { title: 'Điểm trung bình làm tròn xuống', problem: 'Đọc ba điểm nguyên không âm `a b c`. In trung bình cộng làm tròn xuống.',
    hint: 'Cộng các điểm trước khi chia cho 3.', args: ['a', 'b', 'c'], outputs: [['81 69 76', '75'], ['99 100 98', '99'], ['0 0 2', '0']],
    expressions: { python3: '(a + b + c) // 3', javascript: 'Math.floor((a + b + c) / 3)', cpp17: '(a + b + c) / 3' } },
  distance: { title: 'Khoảng cách theo từng trục', problem: 'Đọc chênh lệch tọa độ `a` theo trục ngang và `b` theo trục dọc. In tổng trị tuyệt đối của hai chênh lệch.',
    hint: 'Lấy trị tuyệt đối riêng cho từng trục.', args: ['a', 'b'], outputs: [['3 -4', '7'], ['-8 -2', '10'], ['0 0', '0']],
    expressions: { python3: 'abs(a) + abs(b)', javascript: 'Math.abs(a) + Math.abs(b)', cpp17: 'std::llabs(a) + std::llabs(b)' } },
} satisfies Record<string, Exercise>;

type Topic = keyof typeof exercises;
type CourseSpec = { key: string; title: string; category: string; difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  languages: BuiltinLanguageId[]; topics: [Topic, Topic]; summary: string; focus: string; status?: CourseStatus };

export const demoCategories = {
  python: 'Python', 'web-development': 'Phát triển Web', 'cpp-programming': 'C++',
  algorithms: 'Cấu trúc dữ liệu và giải thuật', 'data-analysis': 'Phân tích dữ liệu',
  'software-engineering': 'Kỹ thuật phần mềm', 'career-prep': 'Luyện phỏng vấn',
};

export const demoCourses: CourseSpec[] = [
  { key: 'python-basics', title: 'Python từ con số 0', category: 'python', difficulty: 'BEGINNER', languages: ['python3'], topics: ['total', 'ticket'],
    summary: 'Đọc dữ liệu, xử lý biến, rẽ nhánh và viết chương trình Python đầu tiên.', focus: 'Kiểu dữ liệu và điều kiện' },
  { key: 'javascript-basics', title: 'JavaScript hiện đại cho người mới', category: 'web-development', difficulty: 'BEGINNER', languages: ['javascript'], topics: ['total', 'elapsed'],
    summary: 'Làm quen với const, hàm, số và dữ liệu đầu vào bằng Node.js.', focus: 'Biến, phép tính và đầu ra' },
  { key: 'cpp-basics', title: 'Lập trình C++17 căn bản', category: 'cpp-programming', difficulty: 'BEGINNER', languages: ['cpp17'], topics: ['larger', 'remainder'],
    summary: 'Thực hành std::cin, std::cout và kiểu số nguyên trên GCC.', focus: 'Luồng nhập xuất và số nguyên' },
  { key: 'algorithms-intro', title: 'Tư duy giải thuật qua bài toán nhỏ', category: 'algorithms', difficulty: 'BEGINNER', languages: ['python3', 'javascript', 'cpp17'], topics: ['range', 'span'],
    summary: 'Phân tích đề, tìm quy luật và đối chiếu lời giải trên ba ngôn ngữ.', focus: 'Từ ví dụ đến công thức' },
  { key: 'python-loops', title: 'Vòng lặp và bài toán số trong Python', category: 'python', difficulty: 'INTERMEDIATE', languages: ['python3'], topics: ['digits', 'range'],
    summary: 'Dùng vòng lặp, biểu thức bộ sinh và các trường hợp biên với số nguyên.', focus: 'Duyệt dữ liệu và tích lũy' },
  { key: 'javascript-arrays', title: 'Mảng và hàm xử lý dữ liệu JavaScript', category: 'web-development', difficulty: 'INTERMEDIATE', languages: ['javascript'], topics: ['median', 'average'],
    summary: 'Sắp xếp mảng số, biến đổi dữ liệu và kiểm chứng đầu ra.', focus: 'Sắp xếp và tổng hợp mảng' },
  { key: 'cpp-stl', title: 'Thư viện chuẩn C++ cho bài toán dữ liệu', category: 'cpp-programming', difficulty: 'INTERMEDIATE', languages: ['cpp17'], topics: ['median', 'span'],
    summary: 'Áp dụng thuật toán của thư viện chuẩn để xử lý tập giá trị nhỏ.', focus: 'Thuật toán sắp xếp và cực trị' },
  { key: 'data-reporting', title: 'Tổng hợp và kiểm tra dữ liệu báo cáo', category: 'data-analysis', difficulty: 'INTERMEDIATE', languages: ['python3', 'javascript'], topics: ['average', 'span'],
    summary: 'Dùng điểm số và tập quan sát nhỏ để kiểm tra phép tổng hợp trước khi đưa vào dashboard.', focus: 'Chỉ số trung bình và độ phân tán' },
  { key: 'interview-intro', title: 'Luyện phỏng vấn lập trình tuần đầu', category: 'career-prep', difficulty: 'BEGINNER', languages: ['python3', 'javascript', 'cpp17'], topics: ['larger', 'boxes'],
    summary: 'Tập trình bày cách nghĩ, chọn case biên và chạy thử trước khi nộp.', focus: 'Giải thích chiến lược và case biên' },
  { key: 'test-design', title: 'Thiết kế test case cho bài tập lập trình', category: 'software-engineering', difficulty: 'INTERMEDIATE', languages: ['python3', 'javascript'], topics: ['ticket', 'overlap'],
    summary: 'Tách yêu cầu thành dữ liệu vào, kết quả mong đợi và các mốc kiểm thử.', focus: 'Phân lớp đầu vào và giá trị biên' },
  { key: 'warehouse', title: 'Giải bài toán đơn hàng và kho vận', category: 'software-engineering', difficulty: 'INTERMEDIATE', languages: ['python3', 'javascript'], topics: ['boxes', 'remainder'],
    summary: 'Mô hình hóa sức chứa, số kiện và số lượng dư bằng phép toán nguyên.', focus: 'Mô hình hóa ràng buộc nghiệp vụ' },
  { key: 'algorithms-scale', title: 'Tối ưu thuật toán số nguyên', category: 'algorithms', difficulty: 'ADVANCED', languages: ['python3', 'cpp17'], topics: ['range', 'digits'],
    summary: 'So sánh đếm tuần tự với công thức trực tiếp và kiểm tra giới hạn kiểu số.', focus: 'Độ phức tạp và giới hạn đầu vào' },
  { key: 'cpp-coordinates', title: 'Tọa độ và phép đo trong C++', category: 'cpp-programming', difficulty: 'INTERMEDIATE', languages: ['cpp17'], topics: ['distance', 'span'],
    summary: 'Mô hình hóa độ lệch tọa độ, giá trị âm và giới hạn của kiểu số nguyên.', focus: 'Khoảng cách và trị tuyệt đối' },
  { key: 'web-validation', title: 'Kiểm tra dữ liệu biểu mẫu bằng JavaScript', category: 'web-development', difficulty: 'INTERMEDIATE', languages: ['javascript'], topics: ['ticket', 'overlap'],
    summary: 'Tách quy tắc kiểm tra khỏi giao diện và viết ví dụ có thể lặp lại bằng Node.js.', focus: 'Điều kiện nhập liệu và quy tắc nghiệp vụ' },
  { key: 'data-cleaning', title: 'Kiểm tra chất lượng dữ liệu đầu vào', category: 'data-analysis', difficulty: 'ADVANCED', languages: ['python3'], topics: ['digits', 'median'],
    summary: 'Dò dữ liệu sai định dạng và dùng thống kê mô tả để đối chiếu kết quả.', focus: 'Đầu vào ngoại lệ và thống kê bền vững' },
  { key: 'interview-mixed', title: 'Mock interview đa ngôn ngữ', category: 'career-prep', difficulty: 'ADVANCED', languages: ['python3', 'javascript', 'cpp17'], topics: ['distance', 'median'],
    summary: 'Giải cùng một bài bằng các môi trường thực thi khác nhau và giải thích những lựa chọn triển khai.', focus: 'So sánh cách triển khai và độ rõ ràng' },
  { key: 'review-js', title: 'Bản thảo chuyên đề JavaScript cho bài thi', category: 'web-development', difficulty: 'INTERMEDIATE', languages: ['javascript'], topics: ['range', 'boxes'],
    summary: 'Chuyên đề duyệt thử cho đội ngũ kiểm duyệt nội dung.', focus: 'Bài tập luyện tốc độ', status: 'PENDING_REVIEW' },
  { key: 'review-data', title: 'Thực hành số liệu vận hành', category: 'data-analysis', difficulty: 'BEGINNER', languages: ['python3'], topics: ['total', 'overlap'],
    summary: 'Bản gửi duyệt về tổng hợp số liệu kho và đơn hàng.', focus: 'Đọc yêu cầu từ bảng dữ liệu', status: 'PENDING_REVIEW' },
  { key: 'draft-cpp', title: 'Nhập xuất C++ cho đội tuyển', category: 'cpp-programming', difficulty: 'ADVANCED', languages: ['cpp17'], topics: ['elapsed', 'distance'],
    summary: 'Bản nháp đang soạn để chuẩn bị cho lớp thực hành.', focus: 'Tổ chức luồng nhập xuất', status: 'DRAFT' },
  { key: 'rejected-testing', title: 'Chuyên đề kiểm tra dữ liệu chưa xuất bản', category: 'software-engineering', difficulty: 'BEGINNER', languages: ['python3'], topics: ['ticket', 'larger'],
    summary: 'Bản cần bổ sung hướng dẫn trình bày lời giải trước khi gửi duyệt lại.', focus: 'Viết lời giải có thể kiểm chứng', status: 'REJECTED' },
  { key: 'archive-python', title: 'Python thực hành đợt mùa hè', category: 'python', difficulty: 'BEGINNER', languages: ['python3'], topics: ['elapsed', 'average'],
    summary: 'Khóa đã kết thúc đăng ký, nội dung còn mở cho học viên đã ghi danh.', focus: 'Ôn tập biến và số học', status: 'ARCHIVED' },
];

function program(language: BuiltinLanguageId, { args, expressions }: Exercise) {
  if (language === 'python3') return `${args.join(', ')}${args.length === 1 ? ',' : ''} = map(int, input().split())\nprint(${expressions[language]})`;
  if (language === 'javascript') return `const [${args.join(', ')}] = require('node:fs').readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(${expressions[language]});`;
  return `#include <algorithm>\n#include <cstdlib>\n#include <iostream>\nint main() {\n    long long ${args.join(', ')};\n    std::cin >> ${args.join(' >> ')};\n    std::cout << (${expressions[language]}) << '\\n';\n}`;
}

export function codingLesson(key: Topic, languages: BuiltinLanguageId[], isPreview: boolean): CodingLesson {
  const exercise = exercises[key];
  return {
    type: 'CODING', title: exercise.title, isPreview,
    problem: `${exercise.problem}\n\n**Đầu vào** · ${exercise.args.length} số nguyên trên một dòng.\n\n**Đầu ra** · Một dòng kết quả.`,
    hint: exercise.hint, timeLimitMs: 1800, memoryLimitMb: 256,
    languages: languages.map((language) => ({ language, referenceSolution: program(language, exercise), starterCode: {
      python3: '# Viết lời giải tại đây\n', javascript: '// Viết lời giải tại đây\n',
      cpp17: '#include <iostream>\n\nint main() {\n    // Viết lời giải tại đây\n}\n',
    }[language] })),
    testCases: exercise.outputs.map(([input, expectedOutput], index) => ({ input, expectedOutput, isHidden: index > 0, weight: index === 0 ? 1 : 2 })),
  };
}

export function courseCurriculum(spec: CourseSpec): { title: string; lessons: LessonInput[] }[] {
  const first = codingLesson(spec.topics[0], spec.languages, true);
  const second = codingLesson(spec.topics[1], spec.languages, false);
  const [input, expected] = exercises[spec.topics[0]].outputs[0];
  const [nextInput, nextExpected] = exercises[spec.topics[1]].outputs[0];
  const quiz: Quiz = { type: 'QUIZ', title: 'Kiểm tra nhanh · ' + spec.focus, isPreview: false, passingScore: 60, questions: [
    { prompt: `Ở bài ${first.title}, đầu vào ${input} cho kết quả nào?`, mode: 'SINGLE',
      choices: [{ text: expected, isCorrect: true }, { text: expected === 'YES' ? 'NO' : expected === 'NO' ? 'YES' : String(Number(expected) + 1), isCorrect: false },
        { text: 'Không có đầu ra', isCorrect: false }], explanation: `Áp dụng quy tắc của đề, đầu ra của ví dụ là ${expected}.` },
    { prompt: 'Những kiểm tra nào cần làm trước khi nộp bài?', mode: 'MULTIPLE',
      choices: [{ text: 'Thử ví dụ công khai', isCorrect: true }, { text: 'Kiểm tra trường hợp biên của đầu vào', isCorrect: true },
        { text: 'In thêm lời nhắc nhập dữ liệu', isCorrect: false }], explanation: 'Bộ chấm kiểm tra đầu ra theo đúng định dạng đề yêu cầu.' },
  ] };
  const overview: LessonInput = { type: 'TEXT', title: spec.focus, markdown: '', isPreview: true,
    html: `<h2>Mục tiêu</h2><p>${spec.summary}</p><ul><li>Đọc đề và xác định đầu vào, đầu ra.</li><li>Kiểm tra một ví dụ bằng tay trước khi viết mã.</li></ul><h2>Ví dụ đầu tiên</h2><table><tbody><tr><th>Đầu vào</th><th>Kết quả</th></tr><tr><td>${input}</td><td>${expected}</td></tr></tbody></table>` };
  const discussion: LessonInput = { type: 'TEXT', title: 'Phân tích ' + second.title.toLowerCase(), isPreview: false,
    markdown: [
      '## Đọc yêu cầu', exercises[spec.topics[1]].problem, second.hint,
      '| Đầu vào | Kết quả |\n| --- | --- |\n| `' + nextInput + '` | `' + nextExpected + '` |',
      'Trước khi nộp, thử thêm một trường hợp tại biên của đề và đối chiếu với kết quả tính tay.',
    ].join('\n\n') };
  return [
    { title: 'Nền tảng và ví dụ', lessons: [overview, first] },
    { title: 'Thực hành và củng cố', lessons: [discussion, second, quiz] },
  ];
}
