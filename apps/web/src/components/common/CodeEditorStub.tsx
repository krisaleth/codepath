import React from 'react';
import Editor from '@monaco-editor/react';

interface CodeEditorStubProps {
  initialCode?: string;
  language?: string;
  readOnly?: boolean;
  onChange?: (value: string | undefined) => void;
}

/**
 * Monaco Editor core wrapper (Locked stack requirement)
 * Ready for interactive coding exercises (UC-08, UC-15, UC-27)
 */
export const CodeEditorStub: React.FC<CodeEditorStubProps> = ({
  initialCode = '// Welcome to CodePath Editor\nfunction solution() {\n  return "Hello, CodePath!";\n}',
  language = 'javascript',
  readOnly = false,
  onChange,
}) => {
  return (
    <div className="w-full h-80 rounded-lg overflow-hidden border border-gray-300 shadow-inner">
      <Editor
        height="100%"
        language={language}
        defaultValue={initialCode}
        theme="vs-dark"
        options={{
          readOnly,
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
