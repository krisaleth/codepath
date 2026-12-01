import { ArrowRight, BookOpen, ChartNoAxesColumnIncreasing, Code2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './HomePage.css';

const languages = [
  { id: 'python3', name: 'Python', icon: 'python.svg', description: 'Viết chương trình đầu tiên và làm quen với xử lý dữ liệu.' },
  { id: 'javascript', name: 'JavaScript', icon: 'javascript.svg', description: 'Làm quen với hàm, mảng và lập trình cho ứng dụng web.' },
  { id: 'cpp17', name: 'C++', icon: 'cpp.svg', description: 'Luyện giải thuật và làm việc với cấu trúc dữ liệu.' },
];

const learningSteps = [
  { icon: BookOpen, title: 'Chọn khóa học', description: 'Tìm khóa theo ngôn ngữ và độ khó phù hợp với bạn.' },
  { icon: Code2, title: 'Thực hành qua từng bài', description: 'Đọc bài học và áp dụng kiến thức vào bài tập lập trình.' },
  { icon: ChartNoAxesColumnIncreasing, title: 'Theo dõi tiến độ', description: 'Xem mục đã hoàn thành, kết quả bài tập và điểm đánh giá.' },
];

export function HomePage() {
  const { user } = useAuth();
  const canContinueLearning = user && user.role !== 'ADMIN';

  return (
    <div className="home-page">
      <div className="home-container">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-art" aria-hidden="true">
            <span /><span /><span /><span /><span />
          </div>
          <div className="home-intro">
            {user && <p className="home-greeting">Xin chào, {user.displayName}!</p>}
            <h1 id="home-title">Bắt đầu học <span>lập trình.</span></h1>
            <p className="home-lead">Chọn ngôn ngữ bạn muốn học, luyện tập qua từng bài và theo dõi tiến độ của mình.</p>
            <div className="home-actions">
              {canContinueLearning && <Link to="/learning" className="home-button">Tiếp tục học <ArrowRight size={18} aria-hidden="true" /></Link>}
              <Link to="/courses" className={`home-button${canContinueLearning ? ' home-button-secondary' : ''}`}>
                Khám phá khóa học <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="home-courses" aria-labelledby="home-courses-title">
          <h2 id="home-courses-title">Chọn ngôn ngữ</h2>
          <ul className="home-language-list">
            {languages.map(({ id, name, icon, description }) => (
              <li key={id}>
                <Link to={`/courses?language=${id}`} className={`home-language-card home-language-${id}`} aria-labelledby={`home-language-title-${id}`}>
                  <span className="home-language-icon">
                    <img src={`${import.meta.env.BASE_URL}language-icons/${icon}`} alt="" width="32" height="32" />
                  </span>
                  <div className="home-language-content">
                    <h3 id={`home-language-title-${id}`}>{name}</h3>
                    <p>{description}</p>
                  </div>
                  <ArrowRight size={20} className="home-language-arrow" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-learning" aria-labelledby="home-learning-title">
          <h2 id="home-learning-title">Cách học trên CodePath</h2>
          <ol className="home-steps" role="list">
            {learningSteps.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className="home-step-icon"><Icon size={20} aria-hidden="true" /></span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
