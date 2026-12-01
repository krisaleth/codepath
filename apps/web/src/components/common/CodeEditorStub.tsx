/// <reference types="vite/client" />
import React from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/languages/features/typescript/ts.worker.js?worker';
import { EditorSkeleton } from './Skeleton';

globalThis.MonacoEnvironment = {
  getWorker: (_id, label) => label === 'javascript' || label === 'typescript'
    ? new TypeScriptWorker()
    : new EditorWorker(),
};
loader.config({ monaco });

interface CodeEditorStubProps {
  initialCode?: string;
  value?: string;
  language?: string;
  readOnly?: boolean;
  height?: number | string;
  className?: string;
  ariaLabel?: string;
  onChange?: (value: string | undefined) => void;
}

/**
 * Monaco Editor core wrapper (Locked stack requirement)
 * Ready for interactive coding exercises (UC-08, UC-15, UC-27)
 */
export const CodeEditorStub: React.FC<CodeEditorStubProps> = ({
  initialCode = '// Welcome to CodePath Editor\nfunction solution() {\n  return "Hello, CodePath!";\n}',
  value,
  language = 'javascript',
  readOnly = false,
  height = 320,
  className = 'rounded-lg border border-gray-300 shadow-inner',
  ariaLabel,
  onChange,
}) => {
  return (
    <div className={`w-full overflow-hidden ${className}`} style={{ height }}>
      <Editor
        height="100%"
        loading={<EditorSkeleton height="100%" />}
        language={language}
        defaultValue={value === undefined ? initialCode : undefined}
        value={value}
        theme="vs-dark"
        options={{
          readOnly,
          ariaLabel,
          minimap: { enabled: false },
          fontSize: 14,
          scrollBeyondLastLine: false,
          automaticLayout: true,
        }}
        onChange={onChange}
      />
    </div>
  );
};
