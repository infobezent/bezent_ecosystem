import React from 'react';
import {
  Button,
  EmptyState,
  FormField,
  Inline,
  Input,
  Select,
  Stack,
  Textarea,
} from '../../../../../design-system/components';
import type { TemplateBlock } from '../types';
import { nextBlockId } from './templateCompiler';

const BLOCK_LABELS: Record<TemplateBlock['type'], string> = {
  header: 'Logo Header',
  heading: 'Heading',
  text: 'Paragraph',
  info_card: 'Info Card',
  button: 'CTA Button',
  columns: '2-Column Split',
  image: 'Image / Banner',
  divider: 'Divider',
  spacer: 'Spacer',
  footer: 'Footer',
};

const TEXT_COLORS = [
  { label: 'Default Slate', value: '#334155', className: 'bezent-studio-swatch--text-default' },
  { label: 'Dark Navy', value: '#13233d', className: 'bezent-studio-swatch--text-navy' },
  { label: 'Brand Blue', value: '#1b5cc4', className: 'bezent-studio-swatch--text-blue' },
  { label: 'Muted Grey', value: '#64748b', className: 'bezent-studio-swatch--text-muted' },
] as const;

export interface BlockInspectorProps {
  block: TemplateBlock | null;
  mergeTags: string[];
  onChange: (updated: TemplateBlock) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function BlockInspector({
  block,
  mergeTags,
  onChange,
  onDuplicate,
  onDelete,
}: BlockInspectorProps) {
  if (!block) {
    return (
      <EmptyState
        title="Select a block"
        description="Click any block on the canvas to edit its text, alignment, style, or merge tags."
      />
    );
  }

  const update = (patch: Partial<TemplateBlock>) => onChange({ ...block, ...patch });

  const insertTag = (field: 'content' | 'title' | 'buttonLabel', tag: string) => {
    const current = (block[field] as string) || '';
    update({ [field]: current ? `${current} ${tag}` : tag });
  };

  return (
    <Stack gap="md">
      <div className="bezent-studio-inspector-header">
        <h2 className="bezent-studio-inspector-title">{BLOCK_LABELS[block.type] ?? block.type}</h2>
        <Inline gap="xs">
          <Button size="sm" variant="outline" type="button" onClick={onDuplicate}>
            Duplicate
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={onDelete}>
            Delete
          </Button>
        </Inline>
      </div>

      {block.type === 'header' && (
        <>
          <FormField label="Header Title">
            <Input
              value={block.title || ''}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="{{company_name}}"
            />
          </FormField>
          <FormField label="Subtitle">
            <Textarea
              rows={2}
              value={block.subtitle || ''}
              onChange={(e) => update({ subtitle: e.target.value })}
              placeholder="Human Resources Team"
            />
          </FormField>
          <span className="bezent-card__desc">
            Logo visibility and header color are managed in the Brand tab.
          </span>
        </>
      )}

      {block.type === 'heading' && (
        <>
          <FormField label="Heading Size">
            <Select
              value={block.level ?? 'h2'}
              onChange={(e) => update({ level: e.target.value as 'h1' | 'h2' | 'h3' })}
              options={[
                { value: 'h1', label: 'Large (H1)' },
                { value: 'h2', label: 'Medium (H2)' },
                { value: 'h3', label: 'Small (H3)' },
              ]}
            />
          </FormField>
          <FormField label="Heading Text">
            <Input
              value={block.content || ''}
              onChange={(e) => update({ content: e.target.value })}
            />
          </FormField>
        </>
      )}

      {(block.type === 'text' || block.type === 'footer') && (
        <div className="bezent-studio-inspector-hint">
          Click directly on the canvas text to type. Select any words and use{' '}
          <strong>B / I / U</strong> in the block bar above (or <code>Ctrl+B</code>) to format.
        </div>
      )}

      {block.type === 'info_card' && (
        <>
          <FormField label="Card Title">
            <Input
              value={block.cardTitle || ''}
              onChange={(e) => update({ cardTitle: e.target.value })}
            />
          </FormField>
          <Stack gap="xs">
            <Inline justify="between" align="center">
              <strong>Rows</strong>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                onClick={() =>
                  update({
                    rows: [
                      ...(block.rows ?? []),
                      { id: nextBlockId('row'), label: 'Label', value: '{{employee_number}}' },
                    ],
                  })
                }
              >
                + Add Row
              </Button>
            </Inline>
            {(block.rows ?? []).map((row, idx) => (
              <div key={row.id} className="bezent-studio-row-card">
                <Inline gap="xs" align="center" justify="between">
                  <Input
                    value={row.label}
                    placeholder="Row Label (e.g. Employee ID)"
                    onChange={(e) =>
                      update({
                        rows: (block.rows ?? []).map((r, i) =>
                          i === idx ? { ...r, label: e.target.value } : r,
                        ),
                      })
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    aria-label="Remove row"
                    onClick={() => update({ rows: (block.rows ?? []).filter((_, i) => i !== idx) })}
                  >
                    ×
                  </Button>
                </Inline>
                <Input
                  value={row.value}
                  placeholder="Value or {{merge_tag}}"
                  onChange={(e) =>
                    update({
                      rows: (block.rows ?? []).map((r, i) =>
                        i === idx ? { ...r, value: e.target.value } : r,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </Stack>
        </>
      )}

      {block.type === 'button' && (
        <>
          <FormField label="Button Label">
            <Input
              value={block.buttonLabel || ''}
              onChange={(e) => update({ buttonLabel: e.target.value })}
            />
          </FormField>
          <FormField label="Destination URL or Tag">
            <Input
              value={block.buttonUrl || ''}
              onChange={(e) => update({ buttonUrl: e.target.value })}
              placeholder="https://portal.bezent.com/login"
            />
          </FormField>
          <FormField label="Button Style">
            <Select
              value={block.buttonVariant ?? 'primary'}
              onChange={(e) => update({ buttonVariant: e.target.value as 'primary' | 'outline' })}
              options={[
                { value: 'primary', label: 'Solid Brand Fill' },
                { value: 'outline', label: 'Outline' },
              ]}
            />
          </FormField>
        </>
      )}

      {block.type === 'columns' && (
        <>
          <FormField label="Left Column">
            <Textarea
              rows={4}
              value={block.leftContent || ''}
              onChange={(e) => update({ leftContent: e.target.value })}
            />
          </FormField>
          <FormField label="Right Column">
            <Textarea
              rows={4}
              value={block.rightContent || ''}
              onChange={(e) => update({ rightContent: e.target.value })}
            />
          </FormField>
        </>
      )}

      {block.type === 'image' && (
        <>
          <FormField label="Image URL">
            <Input
              value={block.imageUrl || ''}
              onChange={(e) => update({ imageUrl: e.target.value })}
              placeholder="https://..."
            />
          </FormField>
          <FormField label="Alt Text">
            <Input
              value={block.imageAlt || ''}
              onChange={(e) => update({ imageAlt: e.target.value })}
            />
          </FormField>
        </>
      )}

      {block.type === 'spacer' && (
        <FormField label="Height (px)">
          <Input
            type="number"
            min="8"
            max="80"
            value={String(block.spacerHeight ?? 20)}
            onChange={(e) => update({ spacerHeight: Number(e.target.value) || 20 })}
          />
        </FormField>
      )}

      {block.type === 'text' && (
        <>
          <FormField label="Text Size">
            <Inline gap="xs">
              {(
                [
                  { id: 'sm', label: 'Small' },
                  { id: 'md', label: 'Normal' },
                  { id: 'lg', label: 'Large' },
                ] as const
              ).map((sz) => (
                <Button
                  key={sz.id}
                  size="sm"
                  type="button"
                  variant={(block.textSize ?? 'md') === sz.id ? 'primary' : 'outline'}
                  onClick={() => update({ textSize: sz.id })}
                >
                  {sz.label}
                </Button>
              ))}
            </Inline>
          </FormField>
          <FormField label="Text Color">
            <div className="bezent-studio-swatch-row">
              {TEXT_COLORS.map((tc) => (
                <button
                  key={tc.value}
                  type="button"
                  title={tc.label}
                  aria-label={tc.label}
                  className={`bezent-studio-swatch ${tc.className} ${
                    (block.textColor ?? '#334155') === tc.value ? 'is-active' : ''
                  }`}
                  onClick={() => update({ textColor: tc.value })}
                />
              ))}
            </div>
          </FormField>
        </>
      )}

      {block.type !== 'divider' && block.type !== 'spacer' && (
        <FormField label="Alignment">
          <Inline gap="xs">
            {(['left', 'center', 'right'] as const).map((al) => (
              <Button
                key={al}
                size="sm"
                type="button"
                variant={(block.align ?? 'left') === al ? 'primary' : 'outline'}
                onClick={() => update({ align: al })}
              >
                {al.charAt(0).toUpperCase() + al.slice(1)}
              </Button>
            ))}
          </Inline>
        </FormField>
      )}

      {block.type !== 'header' && block.type !== 'spacer' && (
        <FormField label="Spacing">
          <Select
            value={block.padding ?? 'normal'}
            onChange={(e) =>
              update({ padding: e.target.value as 'compact' | 'normal' | 'spacious' })
            }
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'normal', label: 'Normal' },
              { value: 'spacious', label: 'Spacious' },
            ]}
          />
        </FormField>
      )}

      {(block.type === 'heading' || block.type === 'text' || block.type === 'footer') &&
        mergeTags.length > 0 && (
          <Stack gap="xs">
            <span className="bezent-card__desc">Click to insert merge tag:</span>
            <Inline gap="xs" wrap>
              {mergeTags.map((tag) => (
                <Button
                  key={tag}
                  size="sm"
                  variant="outline"
                  type="button"
                  onMouseDown={(e) => {
                    if (block.type === 'text' || block.type === 'footer') {
                      e.preventDefault();
                    }
                  }}
                  onClick={() => {
                    if (
                      (block.type === 'text' || block.type === 'footer') &&
                      document.activeElement?.classList.contains('bezent-studio-wysiwyg')
                    ) {
                      document.execCommand('insertText', false, tag);
                      return;
                    }
                    insertTag('content', tag);
                  }}
                >
                  {tag}
                </Button>
              ))}
            </Inline>
          </Stack>
        )}
    </Stack>
  );
}
