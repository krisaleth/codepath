import { lessonInputSchema } from '../../modules/instructor/course.schema.js';
import type { LessonInput } from '../../modules/instructor/course.schema.js';
import { demoId } from './activity.js';

type Quiz = Extract<LessonInput, { type: 'QUIZ' }>;

function question(prompt: string, choices: string[], correct: number[], explanation: string): Quiz['questions'][number] {
  return {
    prompt, mode: correct.length === 1 ? 'SINGLE' : 'MULTIPLE',
    choices: choices.map((text, index) => ({ text, isCorrect: correct.includes(index) })),
    explanation,
  };
}

export const practiceQuizzes = [
  { courseKey: 'python-basics', title: 'Ôn tập Python · Kiểu dữ liệu và điều kiện', questions: [
    question('Kiểu dữ liệu của giá trị 3.5 là gì?', ['int', 'float', 'str', 'bool'], [1],
      'Số viết có phần thập phân như 3.5 có kiểu float. Kiểu int dùng cho số nguyên.'),
    question('Biểu thức int("7") + 2 cho kết quả nào?', ['"72"', '"9"', '9', 'Lỗi kiểu dữ liệu'], [2],
      'int("7") chuyển chuỗi thành số nguyên 7, nên phép cộng với 2 cho kết quả 9.'),
    question('Với x = 6, những biểu thức nào có giá trị True?', ['x > 6', 'x % 2 == 0', 'x == 6', 'x < 0'], [1, 2],
      '6 chia hết cho 2 nên x % 2 bằng 0, đồng thời x bằng 6. Hai bất đẳng thức còn lại đều sai.'),
    question('Trong một khối if/elif/else, khi điều kiện if đúng thì đoạn nào được chạy?',
      ['Khối if', 'Khối elif đầu tiên', 'Khối else', 'Cả if và else'], [0],
      'Python chạy nhánh đầu tiên có điều kiện đúng. Khi if đúng, các nhánh elif và else bị bỏ qua.'),
  ] },
  { courseKey: 'javascript-basics', title: 'Ôn tập JavaScript · Biến, hàm và đầu ra', questions: [
    question('Từ khóa nào khai báo một biến có thể được gán lại trong cùng phạm vi?', ['let', 'const', 'return', 'function'], [0],
      'let cho phép gán lại biến. const giữ nguyên liên kết của tên biến với giá trị đã gán.'),
    question('Biểu thức Number("12") + 3 trả về giá trị nào?', ['"123"', '"15"', '15', 'NaN'], [2],
      'Number("12") chuyển chuỗi thành số 12. Hai toán hạng là số nên + thực hiện phép cộng.'),
    question('Những biểu thức nào có giá trị true?', ['3 === "3"', '3 === 3', 'typeof "3" === "string"', 'Number("3") === "3"'], [1, 2],
      '=== so sánh cả giá trị và kiểu. typeof trả về "string" cho chuỗi, và Number("3") cho số 3.'),
    question('Hàm function double(n) { return n * 2; } trả về gì khi gọi double(5)?',
      ['5', 'undefined', '"10"', '10'], [3], 'return trả về tích n * 2. Với n bằng 5, kết quả là số 10.'),
  ] },
  { courseKey: 'cpp-basics', title: 'Ôn tập C++17 · Nhập xuất và số nguyên', questions: [
    question('Câu lệnh nào đọc một số nguyên từ đầu vào chuẩn vào biến n?',
      ['std::cin >> n;', 'std::cout << n;', 'std::cin << n;', 'return n;'], [0],
      'Toán tử >> trích một giá trị từ luồng std::cin vào biến n. std::cout dùng để ghi đầu ra.'),
    question('Khi hai toán hạng đều là int, biểu thức 7 / 2 có giá trị nào?', ['3.5', '4', '3', '1'], [2],
      'Phép chia giữa hai số nguyên cho thương nguyên. Phần lẻ bị bỏ đi, nên kết quả là 3.'),
    question('Những biểu thức nào trả về giá trị 1 khi dùng các số nguyên sau?',
      ['7 % 2', '7 / 2', '9 % 4', '8 % 4'], [0, 2],
      'Toán tử % trả về số dư. 7 chia 2 và 9 chia 4 đều dư 1, còn 8 chia 4 không dư.'),
    question('Nếu int a = 4; int b = 9; thì std::cout << (a > b ? a : b); in ra gì?',
      ['4', '9', '13', 'false'], [1],
      'Điều kiện a > b sai, nên toán tử ba ngôi lấy giá trị b, tức 9.'),
  ] },
] satisfies { courseKey: string; title: string; questions: Quiz['questions'] }[];

export function practiceQuiz(spec: typeof practiceQuizzes[number], sectionId: string) {
  const id = demoId(`${spec.courseKey}/practice-quiz/v1`);
  const lesson: Quiz = { type: 'QUIZ', title: spec.title, isPreview: true, passingScore: 75, questions: spec.questions };
  lessonInputSchema.parse(lesson);
  return {
    id, lesson, document: { ...lesson, sectionId },
    summary: { id, title: lesson.title, isPreview: lesson.isPreview, type: lesson.type, reviewIssues: [] as string[] },
  };
}
