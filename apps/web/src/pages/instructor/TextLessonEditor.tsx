import { useRef, useState } from 'react';
import { TextEditorSkeleton } from '../../components/common/Skeleton';
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import type { NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { FontSize, TextStyle } from '@tiptap/extension-text-style';
import { marked } from 'marked';
import { apiErrorMessage, apiFetch } from '../../api/client';
import { LessonImage } from '../../components/common/LessonImage';
import { lessonFontSizes, lessonHtml } from '../../components/common/lesson-html';
import { inputClass, secondaryButton } from './course-fields';

const supportedImages = ['image/png', 'image/jpeg', 'image/webp'];
const maxImageBytes = 5 * 1024 * 1024;
const maxDocumentBytes = 10 * 1024 * 1024;
const toolbarButton = 'rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 aria-pressed:bg-brand-100 disabled:opacity-50';

function ImageView({ node }: NodeViewProps) {
  return <NodeViewWrapper as="figure" contentEditable={false} data-drag-handle>
    <LessonImage src={node.attrs.src} alt={node.attrs.alt} />
  </NodeViewWrapper>;
}

const PrivateImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

function markdownHtml(value: string) {
  return lessonHtml(marked.parse(value, { async: false, gfm: true }));
}

async function uploadImage(courseId: string, image: Blob) {
  if (!supportedImages.includes(image.type) || image.size > maxImageBytes) {
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MiB.');
  }
  const { data } = await apiFetch<{ data: { src: string } }>(`/instructor/courses/${courseId}/lesson-images`, {
    method: 'POST', body: image, headers: { 'Content-Type': image.type },
  });
  return data.src;
}

type EditorPanel = 'image' | 'link' | 'markdown';

export default function TextLessonEditor({ courseId, html, markdown, onChange, onWorkingChange }: {
  courseId: string; html?: string; markdown: string;
  onChange: (html: string) => void; onWorkingChange: (working: boolean) => void;
}) {
  const [initial] = useState(() => html === undefined ? markdownHtml(markdown) : lessonHtml(html));
  const imageInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<EditorPanel>();
  const [entry, setEntry] = useState('');
  const [alt, setAlt] = useState('');

  const editor = useEditor({
    extensions: [StarterKit, TextStyle, FontSize, TableKit.configure({ table: { renderWrapper: true } }), PrivateImage],
    content: initial,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 'lesson-prose min-h-64 px-4 py-3 focus:outline-none', role: 'textbox',
        'aria-label': 'Nội dung bài học', 'aria-multiline': 'true' },
      transformPastedHTML: lessonHtml,
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });
  if (!editor) return <TextEditorSkeleton />;

  function openPanel(next: EditorPanel) {
    setPanel(panel === next ? undefined : next);
    setEntry('');
    setAlt('');
    setError('');
  }

  function insertImage(src: string, alt: string) {
    if (!editor) return;
    editor.chain().focus().insertContentAt(editor.state.selection.to, { type: 'image', attrs: { src, alt } }).run();
  }

  async function loadFile(file: File, image: boolean) {
    if (!editor) return;
    setWorking(true);
    onWorkingChange(true);
    setMessage('');
    setError('');
    try {
      if (image) {
        const src = await uploadImage(courseId, file);
        insertImage(src, file.name);
        setMessage('Đã chèn ảnh.');
        return;
      }

      let content: string;
      let skipped = 0;
      if (/\.docx$/i.test(file.name)) {
        if (file.size > maxDocumentBytes) throw new Error('Tệp Word tối đa 10 MiB.');
        const mammoth = await import('mammoth');
        let imageCount = 0;
        const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
          styleMap: ['u => u', 'p[style-name="Title"] => h1:fresh', 'p[style-name="Subtitle"] => h2:fresh'],
          convertImage: mammoth.images.imgElement(async (embedded) => {
            if (++imageCount > 20 || !supportedImages.includes(embedded.contentType)) {
              skipped++;
              return { src: '' };
            }
            try {
              const buffer = await embedded.readAsArrayBuffer();
              return { src: await uploadImage(courseId, new Blob([buffer], { type: embedded.contentType })) };
            } catch {
              skipped++;
              return { src: '' };
            }
          }),
        });
        content = lessonHtml(result.value);
      } else if (/\.(md|markdown)$/i.test(file.name)) {
        if (file.size > 192 * 1024) throw new Error('Tệp Markdown tối đa 192 KiB.');
        content = markdownHtml(await file.text());
      } else {
        throw new Error('Chọn tệp Word .docx hoặc Markdown .md, .markdown.');
      }

      if (!content) throw new Error('Tệp chưa có nội dung có thể nhập.');
      if (editor.isEmpty) editor.chain().focus().setContent(content).run();
      else editor.chain().focus('end').insertContent(content).run();
      setMessage(skipped ? `Đã nhập nội dung. Có ${skipped} ảnh chưa chèn được.` : 'Đã nhập nội dung từ tệp.');
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setWorking(false);
      onWorkingChange(false);
    }
  }

  function applyPanel() {
    if (!editor || !panel) return;
    const value = entry.trim();
    if (!value) return;
    if (panel === 'markdown') {
      editor.chain().focus().insertContent(markdownHtml(value)).run();
    } else {
      if (!/^https?:\/\/[^\s]+$/i.test(value)) {
        setError('Nhập địa chỉ bắt đầu bằng https:// hoặc http://.');
        return;
      }
      if (panel === 'image') insertImage(value, alt.trim());
      else if (editor.state.selection.empty && !editor.isActive('link')) {
        editor.chain().focus().insertContent({ type: 'text', text: value, marks: [{ type: 'link', attrs: { href: value } }] }).run();
      } else editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run();
    }
    setPanel(undefined);
    setError('');
  }

  function tool(label: string, run: () => unknown, active?: boolean) {
    return <button type="button" className={toolbarButton} aria-pressed={active} onClick={run}>{label}</button>;
  }

  const heading = [1, 2, 3, 4, 5, 6].find((level) => editor.isActive('heading', { level })) ?? 0;
  const inTable = editor.isActive('table');
  return <div className="space-y-2">
    <span className="block text-sm font-medium text-gray-700">Nội dung bài học</span>
    <div className="overflow-hidden rounded-xl border border-gray-300 bg-white focus-within:border-brand-500">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 p-2" aria-label="Định dạng bài học" role="group">
        <select aria-label="Kiểu đoạn" className={toolbarButton} value={heading} onChange={(event) => {
          const level = Number(event.target.value) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
          if (level) editor.chain().focus().setHeading({ level }).run();
          else editor.chain().focus().setParagraph().run();
        }}>
          <option value={0}>Văn bản</option>
          {[1, 2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>Tiêu đề {level}</option>)}
        </select>
        <select aria-label="Cỡ chữ" className={toolbarButton} value={editor.getAttributes('textStyle').fontSize ?? ''}
          onChange={(event) => {
            const size = event.target.value;
            const action = editor.chain().focus();
            if (size) action.setFontSize(size).run();
            else action.unsetFontSize().run();
          }}>
          <option value="">Cỡ chữ</option>
          {lessonFontSizes.map((size) => <option key={size} value={size}>{size.replace('px', '')}</option>)}
        </select>
        {tool('Đậm', () => editor.chain().focus().toggleBold().run(), editor.isActive('bold'))}
        {tool('Nghiêng', () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic'))}
        {tool('Gạch chân', () => editor.chain().focus().toggleUnderline().run(), editor.isActive('underline'))}
        {tool('Gạch ngang', () => editor.chain().focus().toggleStrike().run(), editor.isActive('strike'))}
        {tool('Danh sách', () => editor.chain().focus().toggleBulletList().run(), editor.isActive('bulletList'))}
        {tool('Đánh số', () => editor.chain().focus().toggleOrderedList().run(), editor.isActive('orderedList'))}
        {tool('Trích dẫn', () => editor.chain().focus().toggleBlockquote().run(), editor.isActive('blockquote'))}
        {tool('Khối mã', () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive('codeBlock'))}
        {tool('Liên kết', () => openPanel('link'), panel === 'link')}
        {editor.isActive('link') && tool('Bỏ liên kết', () => editor.chain().focus().extendMarkRange('link').unsetLink().run())}
        {tool('Ảnh từ URL', () => openPanel('image'), panel === 'image')}
        {tool('Tải ảnh', () => imageInput.current?.click())}
        {tool('Chèn bảng', () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
        {tool('Hoàn tác', () => editor.chain().focus().undo().run())}
        {tool('Làm lại', () => editor.chain().focus().redo().run())}
      </div>
      {inTable && <div className="flex flex-wrap gap-2 border-b border-gray-200 bg-gray-50 p-2" role="group" aria-label="Chỉnh sửa bảng">
        {tool('Thêm hàng', () => editor.chain().focus().addRowAfter().run())}
        {tool('Thêm cột', () => editor.chain().focus().addColumnAfter().run())}
        {tool('Xóa hàng', () => editor.chain().focus().deleteRow().run())}
        {tool('Xóa cột', () => editor.chain().focus().deleteColumn().run())}
        {tool('Xóa bảng', () => editor.chain().focus().deleteTable().run())}
      </div>}
      {panel && <div className="space-y-2 border-b border-gray-200 bg-gray-50 p-3">
        {panel === 'markdown' ? <label className="block text-sm">Nội dung Markdown
          <textarea rows={5} className={`${inputClass} font-mono`} value={entry} onChange={(event) => setEntry(event.target.value)} />
        </label> : <label className="block text-sm">{panel === 'image' ? 'URL ảnh' : 'URL liên kết'}
          <input type="url" className={inputClass} value={entry} onChange={(event) => setEntry(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyPanel(); } }} />
        </label>}
        {panel === 'image' && <label className="block text-sm">Mô tả ảnh
          <input className={inputClass} value={alt} onChange={(event) => setAlt(event.target.value)} />
        </label>}
        <div className="flex gap-2">
          <button type="button" className={secondaryButton} onClick={applyPanel}>Chèn</button>
          <button type="button" className={secondaryButton} onClick={() => { setPanel(undefined); setError(''); }}>Hủy</button>
        </div>
      </div>}
      <EditorContent editor={editor} />
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={secondaryButton} onClick={() => documentInput.current?.click()}>Nhập Word hoặc Markdown</button>
      <button type="button" className={secondaryButton} aria-pressed={panel === 'markdown'} onClick={() => openPanel('markdown')}>Dán Markdown</button>
      <input ref={imageInput} hidden type="file" accept={supportedImages.join(',')} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void loadFile(file, true);
      }} />
      <input ref={documentInput} hidden type="file" accept=".docx,.md,.markdown" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void loadFile(file, false);
      }} />
    </div>
    {working && <p role="status" className="text-sm text-gray-600">Đang nhập nội dung…</p>}
    {message && <p role="status" className="text-sm text-gray-600">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
