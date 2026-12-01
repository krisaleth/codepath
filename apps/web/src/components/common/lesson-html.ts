import DOMPurify from 'dompurify';

export const lessonFontSizes = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((size) => `${size}px`);
export const lessonImagePath = /^\/api\/v1\/courses\/[\da-f-]{36}\/lesson-images\/[\da-f]{64}$/i;

export function lessonHtml(value: string) {
  const fragment = DOMPurify.sanitize(value, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'span',
      'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'style', 'start', 'colspan', 'rowspan'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  for (const element of fragment.querySelectorAll<HTMLElement>('[style]')) {
    const size = element.style.fontSize;
    element.removeAttribute('style');
    if (element.tagName === 'SPAN' && lessonFontSizes.includes(size)) element.style.fontSize = size;
  }
  for (const image of fragment.querySelectorAll('img')) {
    const src = image.getAttribute('src') ?? '';
    if (!lessonImagePath.test(src) && !/^https?:\/\//i.test(src)) image.remove();
  }
  for (const link of fragment.querySelectorAll('a[href]')) {
    if (link.getAttribute('href')?.startsWith('//')) link.removeAttribute('href');
  }
  const template = document.createElement('template');
  template.content.append(fragment);
  return template.innerHTML;
}
