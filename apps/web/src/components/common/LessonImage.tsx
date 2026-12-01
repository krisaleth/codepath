import { useEffect, useState } from 'react';
import { apiFetchBlob } from '../../api/client';
import { lessonImagePath } from './lesson-html';
import { Skeleton } from './Skeleton';

function StoredImage({ src, alt, lessonId }: { src: string; alt: string; lessonId?: string }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const endpoint = src.slice('/api/v1'.length) + (lessonId ? `?lessonId=${encodeURIComponent(lessonId)}` : '');
    void apiFetchBlob(endpoint, controller.signal).then((image) => {
      if (!controller.signal.aborted) {
        objectUrl = URL.createObjectURL(image);
        setUrl(objectUrl);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, lessonId]);

  if (failed) return <span className="text-sm text-gray-600">Không tải được ảnh{alt ? ` · ${alt}` : ''}.</span>;
  return url ? <img src={url} alt={alt} /> : <span role="status">
    <span className="sr-only">Đang tải ảnh</span>
    <Skeleton className="my-3 aspect-video w-full max-w-lg rounded-lg" />
  </span>;
}

export function LessonImage({ src, alt = '', lessonId }: { src: string; alt?: string; lessonId?: string }) {
  if (lessonImagePath.test(src)) return <StoredImage key={`${src}/${lessonId}`} src={src} alt={alt} lessonId={lessonId} />;
  return /^https?:\/\//i.test(src) ? <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" /> : null;
}
