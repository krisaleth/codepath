import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function MarkdownContent({ value }: { value: string }) {
  return <div className="lesson-prose">
    <Markdown skipHtml remarkPlugins={[remarkGfm]} components={{ img: ({ src, alt }) =>
      <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" />, table: ({ children }) =>
      <div className="lesson-table-scroll"><table>{children}</table></div> }}>{value}</Markdown>
  </div>;
}
