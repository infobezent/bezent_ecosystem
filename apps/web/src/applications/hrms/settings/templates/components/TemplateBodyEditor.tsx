import { useRef, useState } from 'react';
import type { TemplateEditingTarget } from './templateEditing';
import { insertAtCursor } from './templateEditing';
import { TemplateFormattingToolbar } from './TemplateFormattingToolbar';

export interface TemplateBodyEditorProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  mergeTags: string[];
  tagsLabel: string;
  tagVariant?: 'blue' | 'purple';
  rows?: number;
  placeholder?: string;
}

/**
 * Template body editor used by both Email Templates and Letter Formats.
 *
 * Composes the merge-tag/placeholder picker, a working formatting toolbar,
 * and the body textarea. Clicking a merge tag or a toolbar action inserts
 * at the current caret position instead of always appending to the end —
 * matching how Zoho People's template editor behaves.
 */
export function TemplateBodyEditor({
  id,
  value,
  onChange,
  mergeTags,
  tagsLabel,
  tagVariant = 'blue',
  rows = 10,
  placeholder,
}: TemplateBodyEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);

  const target: TemplateEditingTarget = {
    value,
    onChange,
    getTextarea: () => textareaRef.current,
  };

  const handleTextareaDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    setIsFileDragging(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const textFile = Array.from(files).find(
      (f) => f.type.startsWith('text/') || /\.(txt|md)$/i.test(f.name),
    );
    if (!textFile || textFile.size > 512 * 1024) return;
    e.preventDefault();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.trim()) {
        insertAtCursor(target, reader.result.trim());
      }
    };
    reader.readAsText(textFile);
  };

  return (
    <div className="bezent-zoho-editor-container">
      <div className="bezent-template-merge-bar">
        <span className="bezent-template-merge-label">{tagsLabel}</span>
        <div className="bezent-template-tags-row">
          {mergeTags.map((tag) => (
            <button
              key={tag}
              type="button"
              className={`bezent-template-tag-chip ${
                tagVariant === 'purple' ? 'bezent-template-tag-chip--purple' : ''
              }`}
              onClick={() => insertAtCursor(target, tag)}
              title="Click to insert at cursor"
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      <TemplateFormattingToolbar target={target} />
      <textarea
        ref={textareaRef}
        id={id}
        className={`bezent-zoho-editor-textarea ${isFileDragging ? 'is-file-dragover' : ''}`.trim()}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setIsFileDragging(true);
          }
        }}
        onDragLeave={() => setIsFileDragging(false)}
        onDrop={handleTextareaDrop}
        rows={rows}
        placeholder={placeholder}
      />
    </div>
  );
}
