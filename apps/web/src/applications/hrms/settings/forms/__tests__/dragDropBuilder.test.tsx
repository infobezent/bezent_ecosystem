import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BuilderFieldToolbox } from '../builder/BuilderFieldToolbox';
import { BuilderFormCanvas } from '../builder/BuilderFormCanvas';
import type { ResolvedFormSection } from '../../api/formsApi';

describe('Employee Registration Drag-and-Drop Form Builder', () => {
  it('renders draggable toolbox items without click-to-add footer', () => {
    const html = renderToStaticMarkup(<BuilderFieldToolbox activeSectionLabel="General" />);

    expect(html).toContain('draggable="true"');
    expect(html).toContain('Drag any field into the form');
    expect(html).not.toContain('Click any tool to add');
  });

  it('renders drag-and-drop empty state and hides duplicate button on protected fields', () => {
    const sections: ResolvedFormSection[] = [
      {
        key: 'empty_sec',
        label: 'Custom Section',
        description: null,
        origin: 'custom',
        protected: false,
        configurable: true,
        order: 1,
        fields: [],
      },
      {
        key: 'general',
        label: 'General',
        description: null,
        origin: 'system',
        protected: false,
        configurable: true,
        order: 2,
        fields: [
          {
            key: 'general.employeeId',
            type: 'text',
            label: 'Employee ID',
            description: null,
            origin: 'system',
            protected: true,
            protectedReason: 'System Assigned',
            configurable: false,
            enabled: true,
            required: true,
            order: 1,
            width: 'half',
            config: {},
            defaults: null,
            overridden: false,
          },
          {
            key: 'custom.nickname',
            type: 'text',
            label: 'Preferred Name',
            description: null,
            origin: 'custom',
            protected: false,
            protectedReason: null,
            configurable: true,
            enabled: true,
            required: false,
            order: 2,
            width: 'half',
            config: {},
            defaults: null,
            overridden: false,
          },
        ],
      },
    ];

    const emptyHtml = renderToStaticMarkup(
      <BuilderFormCanvas
        formTitle="Employee Registration"
        formDescription=""
        sections={sections}
        selectedSectionKey="empty_sec"
        selectedFieldKey={null}
        onRenameGroup={() => {}}
        onSelectSection={() => {}}
        onSelectField={() => {}}
        onReorderSections={() => {}}
        onDeleteSection={() => {}}
        onReorderFields={() => {}}
        onMoveFieldToSection={() => {}}
        onDuplicateField={() => {}}
        onDeleteField={() => {}}
        onOpenAddField={() => {}}
        onOpenAddSection={() => {}}
        onOpenManageSections={() => {}}
      />,
    );
    expect(emptyHtml).toContain('Drag fields here to build your employee registration form.');

    const generalHtml = renderToStaticMarkup(
      <BuilderFormCanvas
        formTitle="Employee Registration"
        formDescription=""
        sections={sections}
        selectedSectionKey="general"
        selectedFieldKey={null}
        onRenameGroup={() => {}}
        onSelectSection={() => {}}
        onSelectField={() => {}}
        onReorderSections={() => {}}
        onDeleteSection={() => {}}
        onReorderFields={() => {}}
        onMoveFieldToSection={() => {}}
        onDuplicateField={() => {}}
        onDeleteField={() => {}}
        onOpenAddField={() => {}}
        onOpenAddSection={() => {}}
        onOpenManageSections={() => {}}
      />,
    );
    expect(generalHtml).not.toContain('Duplicate Employee ID');
    expect(generalHtml).toContain('Duplicate Preferred Name');
  });
});
