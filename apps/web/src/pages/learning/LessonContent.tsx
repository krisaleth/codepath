import { TextLessonContent } from '../../components/common/TextLessonContent';
import { LessonVideo } from '../../components/common/LessonVideo';
import { CodingProblem } from './CodingProblem';
import { CodingWorkspace } from './CodingWorkspace';
import { QuizWorkspace } from './QuizWorkspace';
import { WatchedLessonVideo } from './WatchedLessonVideo';
import type { LearningLesson, LearningProgress } from './learning-api';

export function LessonContent({ lesson, courseId, canLearn, completed, fitVideo, bestScore, bestCodingScore, onProgress, reload }: {
  lesson: LearningLesson; courseId: string; canLearn: boolean; completed?: boolean; bestScore?: number; bestCodingScore?: number;
  fitVideo?: boolean; onProgress: (progress: LearningProgress) => void; reload: () => void;
}) {
  if (lesson.type === 'TEXT') return <TextLessonContent html={lesson.html} markdown={lesson.markdown} lessonId={lesson.id} />;
  if (lesson.type === 'VIDEO') return canLearn && lesson.videoAsset
    ? <WatchedLessonVideo key={`${lesson.id}/${lesson.revision}`} lesson={lesson} courseId={courseId} completed={completed} fitContainer={fitVideo} onProgress={onProgress} />
    : <LessonVideo courseId={courseId} lessonId={lesson.id} videoAsset={lesson.videoAsset} videoUrl={lesson.videoUrl} lockSeeking fitContainer={fitVideo} />;
  if (lesson.type === 'QUIZ') return <QuizWorkspace key={`${lesson.id}/${lesson.revision}`} lesson={lesson} canLearn={canLearn}
    bestScore={bestScore} courseId={courseId} onProgress={onProgress} reload={reload} />;
  return canLearn && lesson.languages.length > 0
    ? <CodingWorkspace key={`${lesson.id}/${lesson.revision}`} courseId={courseId} lesson={lesson}
        reload={reload} bestScore={bestCodingScore} onProgress={onProgress} />
    : <CodingProblem lesson={lesson} showStarterCode />;
}
