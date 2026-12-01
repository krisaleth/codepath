import sanitizeHtml from 'sanitize-html';

export function sanitizeLessonHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'span',
      'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href'], img: ['src', 'alt', 'title'], span: ['style'], ol: ['start'],
      th: ['colspan', 'rowspan'], td: ['colspan', 'rowspan'] },
    allowedStyles: { span: { 'font-size': [/^(?:12|14|16|18|20|24|28|32|36|48)px$/] } },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
  });
}

export function hasLessonHtml(html: string) {
  return /<img\b[^>]*\bsrc="[^"]+"/.test(html) || /\S/.test(html.replace(/<[^>]*>|&nbsp;/g, ''));
}
