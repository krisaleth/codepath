import parse, { domToReact, Element } from 'html-react-parser';
import type { DOMNode, HTMLReactParserOptions } from 'html-react-parser';
import { LessonImage } from './LessonImage';
import { lessonHtml } from './lesson-html';
import { MarkdownContent } from './MarkdownContent';

export function TextLessonContent({ html, markdown, lessonId }: { html?: string; markdown: string; lessonId?: string }) {
  if (!html) return <MarkdownContent value={markdown} />;
  const options: HTMLReactParserOptions = {
    replace(node) {
      if (node instanceof Element && node.name === 'img') {
        return <LessonImage src={node.attribs.src} alt={node.attribs.alt} lessonId={lessonId} />;
      }
      if (node instanceof Element && node.name === 'table') {
        return <div className="lesson-table-scroll"><table>{domToReact(node.children as DOMNode[], options)}</table></div>;
      }
    },
  };
  return <div className="lesson-prose">{parse(lessonHtml(html), options)}</div>;
}
