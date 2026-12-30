import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Inline,
  Input,
  Select,
  Stack,
} from '../../../../design-system/components';
import {
  DEFAULT_ONBOARDING_COLUMNS,
  type OnboardingColumnDataType,
  type OnboardingTableColumnConfig,
} from '../api/onboardingApi';

export interface OnboardingColumnsPopoverProps {
  isOpen: boolean;
  columns: OnboardingTableColumnConfig[];
  canManageCustomColumns?: boolean;
  onClose: () => void;
  onApply: (columns: OnboardingTableColumnConfig[]) => Promise<void> | void;
}

const DATA_TYPE_OPTIONS = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'checkbox', label: 'Checkbox' },
];

export function OnboardingColumnsPopover({
  isOpen,
  columns,
  canManageCustomColumns = true,
  onClose,
  onApply,
}: OnboardingColumnsPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<OnboardingTableColumnConfig[]>(columns);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Custom Column inline form state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [colName, setColName] = useState('');
  const [colType, setColType] = useState<OnboardingColumnDataType>('text');
  const [colOptions, setColOptions] = useState('');
  const [colDefault, setColDefault] = useState('');
  const [colRequired, setColRequired] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft([...columns].sort((a, b) => a.order - b.order));
      setError(null);
      setShowCustomForm(false);
      setEditingKey(null);
      setFormError(null);
    }
  }, [isOpen, columns]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('.onb-col-anchor')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleVisible = (key: string, checked: boolean) => {
    setDraft((prev) =>
      prev.map((c) => (c.key === key && !c.fixed ? { ...c, visible: checked } : c)),
    );
  };

  const updateWidth = (key: string, raw: string) => {
    const parsed = parseInt(raw, 10);
    setDraft((prev) =>
      prev.map((c) =>
        c.key === key
          ? {
              ...c,
              width: Number.isFinite(parsed) && parsed >= 90 ? Math.min(500, parsed) : c.width,
            }
          : c,
      ),
    );
  };

  const handleSelectAll = () => {
    setDraft((prev) => prev.map((c) => ({ ...c, visible: true })));
  };

  const handleResetDefault = () => {
    const customCols = draft.filter((c) => c.kind === 'custom');
    const defaults = DEFAULT_ONBOARDING_COLUMNS.map((d) => ({ ...d }));
    setDraft([...defaults, ...customCols]);
  };

  const handleDropOn = (targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) return;
    setDraft((prev) => {
      const items = [...prev];
      const fromIdx = items.findIndex((c) => c.key === draggedKey);
      const toIdx = items.findIndex((c) => c.key === targetKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      if (items[fromIdx]?.fixed || items[toIdx]?.fixed) return prev;
      const [moved] = items.splice(fromIdx, 1);
      if (!moved) return prev;
      items.splice(toIdx, 0, moved);
      return items.map((c, idx) => ({
        ...c,
        order: c.key === 'actions' ? 999 : c.key === 'newHire' ? 0 : idx + 1,
      }));
    });
    setDraggedKey(null);
  };

  const openAddCustom = () => {
    setEditingKey(null);
    setColName('');
    setColType('text');
    setColOptions('');
    setColDefault('');
    setColRequired(false);
    setFormError(null);
    setShowCustomForm(true);
  };

  const openEditCustom = (col: OnboardingTableColumnConfig) => {
    setEditingKey(col.key);
    setColName(col.label);
    setColType(col.dataType ?? 'text');
    setColOptions((col.options ?? []).join(', '));
    setColDefault(col.defaultValue != null ? String(col.defaultValue) : '');
    setColRequired(Boolean(col.required));
    setFormError(null);
    setShowCustomForm(true);
  };

  const handleSaveCustomColumn = () => {
    const trimmed = colName.trim();
    if (!trimmed) {
      setFormError('Column Name is required.');
      return;
    }
    const opts =
      colType === 'dropdown'
        ? colOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (colType === 'dropdown' && (!opts || opts.length === 0)) {
      setFormError('Provide comma-separated options for Dropdown type.');
      return;
    }

    const parsedDefault =
      colType === 'checkbox'
        ? colDefault.toLowerCase() === 'true' || colDefault.toLowerCase() === 'yes'
        : colDefault.trim() || null;

    if (editingKey) {
      setDraft((prev) =>
        prev.map((c) =>
          c.key === editingKey
            ? {
                ...c,
                label: trimmed,
                dataType: colType,
                options: opts,
                defaultValue: parsedDefault,
                required: colRequired,
              }
            : c,
        ),
      );
    } else {
      const slug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      const key = `custom_${slug || 'col'}_${Date.now().toString(36)}`;
      const insertIdx = Math.max(
        1,
        draft.findIndex((c) => c.key === 'actions'),
      );
      const newCol: OnboardingTableColumnConfig = {
        key,
        label: trimmed,
        kind: 'custom',
        fixed: false,
        visible: true,
        order: insertIdx,
        width: 160,
        dataType: colType,
        options: opts,
        defaultValue: parsedDefault,
        required: colRequired,
      };
      setDraft((prev) => {
        const next = [...prev];
        next.splice(insertIdx, 0, newCol);
        return next.map((c, idx) => ({
          ...c,
          order: c.key === 'actions' ? 999 : c.key === 'newHire' ? 0 : idx + 1,
        }));
      });
    }
    setShowCustomForm(false);
    setEditingKey(null);
  };

  const handleRemoveCustom = (key: string) => {
    setDraft((prev) => prev.filter((c) => c.key !== key));
  };

  const handleApply = async () => {
    setSaving(true);
    setError(null);
    try {
      const ordered = draft.map((c, idx) => ({
        ...c,
        order: c.key === 'actions' ? 999 : c.key === 'newHire' ? 0 : idx + 1,
      }));
      await onApply(ordered);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save columns');
    } finally {
      setSaving(false);
    }
  };

  const defaultCols = draft.filter((c) => c.kind === 'default');
  const customCols = draft.filter((c) => c.kind === 'custom');

  return (
    <div
      ref={popoverRef}
      className="onb-manage-cols-popover"
      role="dialog"
      aria-label="Manage Columns"
    >
      <div className="onb-manage-cols-header">
        <span className="onb-manage-cols-title">Manage Columns</span>
        <Inline gap="xs" align="center">
          <Button type="button" variant="ghost" size="sm" onClick={handleSelectAll}>
            Select All
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            ✕
          </Button>
        </Inline>
      </div>

      <div className="onb-manage-cols-body">
        {error && <Alert variant="danger">{error}</Alert>}

        <div className="onb-manage-cols-section">
          <span className="onb-col-popover-title">Default Columns</span>
          <div className="onb-manage-cols-list">
            {defaultCols.map((col) => (
              <div
                key={col.key}
                className="onb-manage-col-row"
                draggable={!col.fixed}
                onDragStart={() => setDraggedKey(col.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOn(col.key)}
              >
                <span
                  className="onb-drag-handle"
                  title={col.fixed ? 'Fixed column' : 'Drag to reorder'}
                >
                  {col.fixed ? '•' : '⋮⋮'}
                </span>
                <div className="onb-manage-col-check">
                  <Checkbox
                    label={col.label}
                    checked={col.visible}
                    disabled={col.fixed}
                    onChange={(e) => toggleVisible(col.key, e.target.checked)}
                  />
                </div>
                <Inline gap="xs" align="center">
                  {col.fixed && (
                    <Badge variant="neutral" size="sm">
                      Fixed
                    </Badge>
                  )}
                  <input
                    type="number"
                    min={90}
                    max={500}
                    value={col.width ?? 160}
                    onChange={(e) => updateWidth(col.key, e.target.value)}
                    className="onb-col-width-input"
                    aria-label={`${col.label} width in px`}
                    title="Column width (px)"
                  />
                </Inline>
              </div>
            ))}
          </div>
        </div>

        <div className="onb-manage-cols-section">
          <Inline justify="between" align="center">
            <span className="onb-col-popover-title">Custom Columns</span>
            {canManageCustomColumns && !showCustomForm && (
              <Button type="button" variant="ghost" size="sm" onClick={openAddCustom}>
                + Add Custom Column
              </Button>
            )}
          </Inline>

          {customCols.length === 0 && !showCustomForm && (
            <span className="bezent-table-meta-subtitle">No custom columns added yet.</span>
          )}

          {customCols.length > 0 && (
            <div className="onb-manage-cols-list">
              {customCols.map((col) => (
                <div
                  key={col.key}
                  className="onb-manage-col-row"
                  draggable
                  onDragStart={() => setDraggedKey(col.key)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOn(col.key)}
                >
                  <span className="onb-drag-handle" title="Drag to reorder">
                    ⋮⋮
                  </span>
                  <div className="onb-manage-col-check">
                    <Checkbox
                      label={`${col.label} (${col.dataType || 'text'})`}
                      checked={col.visible}
                      onChange={(e) => toggleVisible(col.key, e.target.checked)}
                    />
                  </div>
                  <Inline gap="xs" align="center">
                    <input
                      type="number"
                      min={90}
                      max={500}
                      value={col.width ?? 160}
                      onChange={(e) => updateWidth(col.key, e.target.value)}
                      className="onb-col-width-input"
                      aria-label={`${col.label} width in px`}
                      title="Column width (px)"
                    />
                    {canManageCustomColumns && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditCustom(col)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveCustom(col.key)}
                        >
                          Remove
                        </Button>
                      </>
                    )}
                  </Inline>
                </div>
              ))}
            </div>
          )}

          {showCustomForm && (
            <div className="onb-custom-col-form">
              <Stack gap="xs">
                {formError && <Alert variant="danger">{formError}</Alert>}
                <div className="onb-custom-col-form-grid">
                  <Input
                    label="Column Name *"
                    value={colName}
                    onChange={(e) => setColName(e.target.value)}
                    placeholder="e.g. Laptop Issued"
                  />
                  <Select
                    label="Data Type"
                    value={colType}
                    onChange={(e) => setColType(e.target.value as OnboardingColumnDataType)}
                    options={DATA_TYPE_OPTIONS}
                  />
                  {colType === 'dropdown' && (
                    <Input
                      label="Options (comma-separated)"
                      value={colOptions}
                      onChange={(e) => setColOptions(e.target.value)}
                      placeholder="e.g. Pending, Issued, N/A"
                    />
                  )}
                  <Input
                    label="Default Value (optional)"
                    value={colDefault}
                    onChange={(e) => setColDefault(e.target.value)}
                    placeholder={colType === 'checkbox' ? 'true / false' : 'Optional default'}
                  />
                </div>
                <Inline justify="between" align="center" gap="xs">
                  <Checkbox
                    label="Required field"
                    checked={colRequired}
                    onChange={(e) => setColRequired(e.target.checked)}
                  />
                  <Inline gap="xs">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowCustomForm(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleSaveCustomColumn}
                    >
                      {editingKey ? 'Update Column' : 'Add Column'}
                    </Button>
                  </Inline>
                </Inline>
              </Stack>
            </div>
          )}
        </div>
      </div>

      <div className="onb-manage-cols-footer">
        <Button type="button" variant="ghost" size="sm" onClick={handleResetDefault}>
          Reset to Default
        </Button>
        <Inline gap="xs">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={saving}
            onClick={() => {
              void handleApply();
            }}
          >
            {saving ? 'Saving…' : 'Apply Changes'}
          </Button>
        </Inline>
      </div>
    </div>
  );
}
