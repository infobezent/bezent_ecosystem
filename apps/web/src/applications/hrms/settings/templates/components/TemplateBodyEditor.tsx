import { useRef } from 'react';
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

  const target: TemplateEditingTarget = {
    value,
    onChange,
    getTextarea: () => textareaRef.current,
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
        className="bezent-zoho-editor-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
      />
    </div>
  );
}
