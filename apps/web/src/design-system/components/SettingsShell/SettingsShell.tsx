import { useMemo, useState, type ReactNode } from 'react';
import { BezentIcon } from '../../icons';
import { SearchInput } from '../Input';
import './SettingsShell.css';

export interface SettingsRailItem {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface SettingsRailGroup {
  label: string;
  items: SettingsRailItem[];
}

export interface SettingsShellProps {
  /** Module name shown in the breadcrumb, e.g. "Workforce" */
  moduleLabel: string;
  /** Breadcrumb root label, defaults to "Settings" */
  rootLabel?: string;
  onBack?: () => void;
  groups: SettingsRailGroup[];
  activeId: string;
  onChange: (id: string) => void;
  /** Shows a client-side filter box above the rail groups (default: true) */
  searchable?: boolean;
  searchPlaceholder?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Reusable Settings workspace shell: breadcrumb + grouped category rail +
 * content pane. Domain-neutral (Article 8) — each module supplies its own
 * `groups`/content; the shell owns only navigation chrome, so the same
 * component serves Workforce, Attendance, and future settings modules.
 */
export function SettingsShell({
  moduleLabel,
  rootLabel = 'Settings',
  onBack,
  groups,
  activeId,
  onChange,
  searchable = true,
  searchPlaceholder = 'Filter settings...',
  children,
  className,
}: SettingsShellProps) {
  const [query, setQuery] = useState('');

  const filteredGroups = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.label.toLowerCase().includes(trimmed)),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  const activeItem = useMemo(() => {
    for (const group of groups) {
      const match = group.items.find((item) => item.id === activeId);
      if (match) return match;
    }
    return null;
  }, [groups, activeId]);

  return (
    <div className={`bezent-settings-shell ${className || ''}`.trim()}>
      <div className="bezent-settings-shell__body">
        <aside className="bezent-settings-shell__rail-wrap">
          <div className="bezent-settings-shell__rail-top">
            <div className="bezent-settings-shell__crumb">
              <button type="button" className="bezent-settings-shell__back" onClick={onBack}>
                <BezentIcon name="chevronLeft" size={16} color="currentColor" />
                {rootLabel}
              </button>
              <span className="bezent-settings-shell__sep" aria-hidden="true">
                /
              </span>
              <span className="bezent-settings-shell__title">{moduleLabel}</span>
            </div>

            {searchable && (
              <SearchInput
                size="sm"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                placeholder={searchPlaceholder}
                className="bezent-settings-shell__rail-search"
              />
            )}
          </div>

          <nav
            className="bezent-settings-shell__rail"
            aria-label={`${moduleLabel} settings categories`}
          >
            {filteredGroups.map((group) => (
              <div key={group.label} className="bezent-settings-shell__group">
                <div className="bezent-settings-shell__group-label">{group.label}</div>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    aria-current={item.id === activeId ? 'true' : undefined}
                    className={`bezent-settings-shell__item ${
                      item.id === activeId ? 'is-active' : ''
                    }`.trim()}
                    onClick={() => onChange(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ))}

            {filteredGroups.length === 0 && (
              <div className="bezent-settings-shell__empty">No matching settings</div>
            )}
          </nav>
        </aside>

        <div className="bezent-settings-shell__pane">
          {activeItem && (
            <header className="bezent-settings-shell__pane-header">
              <h2 className="bezent-settings-shell__pane-title">{activeItem.label}</h2>
              <span className="bezent-settings-shell__pane-module">{moduleLabel}</span>
            </header>
          )}
          <div className="bezent-settings-shell__pane-body">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default SettingsShell;
