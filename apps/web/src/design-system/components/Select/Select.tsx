import {
  forwardRef,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  Children,
  isValidElement,
  type SelectHTMLAttributes,
  type ReactNode,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { BezentIcon } from '../../icons';
import './Select.css';

export type SelectSize = 'sm' | 'md' | 'lg';

export interface SelectOption {
  value: string | number;
  label: string;
  triggerLabel?: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size' | 'className'
> {
  label?: string;
  helperText?: string;
  error?: string;
  placeholder?: string;
  size?: SelectSize;
  width?: 'full' | 'auto';
  placement?: 'bottom' | 'top';
  align?: 'left' | 'right';
  options?: SelectOption[];
  className?: string;
  children?: ReactNode;
}

function getTextFromReactNode(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(getTextFromReactNode).join('');
  }
  if (isValidElement(node) && node.props && (node.props as { children?: ReactNode }).children) {
    return getTextFromReactNode((node.props as { children?: ReactNode }).children);
  }
  return '';
}

function extractOptions(children: ReactNode): SelectOption[] {
  const extracted: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement(child)) {
      if (child.type === 'option') {
        const childProps = child.props as {
          value?: string | number;
          children?: ReactNode;
          disabled?: boolean;
          'data-trigger-label'?: string;
          'data-description'?: string;
        };
        const labelText = getTextFromReactNode(childProps.children);
        extracted.push({
          value: childProps.value !== undefined ? childProps.value : labelText,
          label: labelText || String(childProps.value ?? ''),
          triggerLabel: childProps['data-trigger-label'],
          description: childProps['data-description'],
          disabled: childProps.disabled,
        });
      } else if (child.type === 'optgroup') {
        const groupProps = child.props as { children?: ReactNode };
        if (groupProps.children) {
          extracted.push(...extractOptions(groupProps.children));
        }
      }
    }
  });
  return extracted;
}

/**
 * BEZENT Custom Themed Select component.
 * Features a custom floating popover matching the BEZENT color theme,
 * full keyboard navigation, accessible semantics, and full backwards
 * compatibility with native select forms and tests.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    helperText,
    error,
    placeholder = 'Select option...',
    size = 'md',
    width = 'full',
    placement = 'bottom',
    align = 'left',
    options: optionsProp,
    id,
    disabled,
    className,
    value,
    defaultValue,
    onChange,
    children,
    ...rest
  },
  ref,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [internalValue, setInternalValue] = useState<string | number>(
    value !== undefined
      ? (value as string | number)
      : defaultValue !== undefined
        ? (defaultValue as string | number)
        : '',
  );
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [autoAlignRight, setAutoAlignRight] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const nativeSelectRef = useRef<HTMLSelectElement | null>(null);

  // Auto-detect right viewport edge boundary collision when dropdown opens
  useEffect(() => {
    if (!isOpen) {
      setAutoAlignRight(false);
      return;
    }

    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const estimatedDropdownWidth = 240;
      if (align === 'right' || rect.left + estimatedDropdownWidth > window.innerWidth - 16) {
        setAutoAlignRight(true);
      } else {
        setAutoAlignRight(false);
      }
    }
  }, [isOpen, align]);

  // Sync internal state if controlled value changes
  useEffect(() => {
    if (value !== undefined) {
      setInternalValue(value as string | number);
    }
  }, [value]);

  // Extract options from options prop or <option>/<optgroup> children
  const parsedOptions: SelectOption[] = useMemo(() => {
    if (optionsProp && optionsProp.length > 0) {
      return optionsProp;
    }
    return extractOptions(children);
  }, [optionsProp, children]);

  const currentValue = value !== undefined ? (value as string | number) : internalValue;

  // Selected option label
  const selectedOption = parsedOptions.find((opt) => String(opt.value) === String(currentValue));

  const selectId =
    id || (label ? `bezent-select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  // Position portaled dropdown relative to trigger and keep anchored on scroll/resize
  useLayoutEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const dropdown = dropdownRef.current;
      if (!trigger || !dropdown) return;

      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const openUpward =
        placement === 'top' ||
        (placement === 'bottom' && spaceBelow < 200 && spaceAbove > spaceBelow);

      dropdown.style.position = 'fixed';
      dropdown.style.zIndex = '9999';
      dropdown.style.right = 'auto';

      if (width === 'full') {
        dropdown.style.width = `${rect.width}px`;
        dropdown.style.minWidth = `${rect.width}px`;
      } else {
        dropdown.style.minWidth = `${Math.max(rect.width, 200)}px`;
      }

      if (align === 'right' || autoAlignRight) {
        dropdown.style.left = 'auto';
        dropdown.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
      } else {
        dropdown.style.left = `${Math.max(8, rect.left)}px`;
      }

      if (openUpward) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = `${window.innerHeight - rect.top + 5}px`;
        dropdown.style.maxHeight = `${Math.min(280, Math.max(120, spaceAbove - 16))}px`;
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = `${rect.bottom + 5}px`;
        dropdown.style.maxHeight = `${Math.min(280, Math.max(120, spaceBelow - 16))}px`;
      }
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('orientationchange', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('orientationchange', updatePosition);
    };
  }, [isOpen, placement, width, align, autoAlignRight]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(e: MouseEvent | PointerEvent) {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listboxRef.current) {
      const items = listboxRef.current.querySelectorAll('.bezent-select-option');
      const item = items[highlightedIndex] as HTMLElement | undefined;
      item?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, highlightedIndex]);

  const handleSelect = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled || disabled) return;

      if (value === undefined) {
        setInternalValue(opt.value);
      }
      setIsOpen(false);

      if (nativeSelectRef.current) {
        nativeSelectRef.current.value = String(opt.value);
        // Trigger React onChange
        const event = new Event('change', { bubbles: true });
        Object.defineProperty(event, 'target', { writable: true, value: nativeSelectRef.current });
        nativeSelectRef.current.dispatchEvent(event);
      }

      if (onChange) {
        const syntheticEvent = {
          target: {
            value: String(opt.value),
            name: rest.name,
            id: selectId,
          },
          currentTarget: {
            value: String(opt.value),
            name: rest.name,
            id: selectId,
          },
          persist: () => {},
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.ChangeEvent<HTMLSelectElement>;

        onChange(syntheticEvent);
      }
    },
    [disabled, value, onChange, rest.name, selectId],
  );

  const toggleDropdown = useCallback(() => {
    if (disabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        const currentIndex = parsedOptions.findIndex(
          (opt) => String(opt.value) === String(currentValue),
        );
        setHighlightedIndex(currentIndex >= 0 ? currentIndex : 0);
      }
      return next;
    });
  }, [disabled, parsedOptions, currentValue]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) => (prev < parsedOptions.length - 1 ? prev + 1 : prev));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(parsedOptions.length - 1);
      } else {
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : 0));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isOpen && highlightedIndex >= 0 && parsedOptions[highlightedIndex]) {
        handleSelect(parsedOptions[highlightedIndex]);
      } else {
        toggleDropdown();
      }
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const setNativeRef = (el: HTMLSelectElement | null) => {
    nativeSelectRef.current = el;
    if (typeof ref === 'function') {
      ref(el);
    } else if (ref) {
      ref.current = el;
    }
  };

  const effectiveAlign = align === 'right' || autoAlignRight ? 'right' : 'left';

  return (
    <div
      ref={containerRef}
      className={`bezent-select-wrapper bezent-select-wrapper--${size} bezent-select-wrapper--width-${width} bezent-select-wrapper--placement-${placement} bezent-select-wrapper--align-${effectiveAlign} ${
        error ? 'has-error' : ''
      } ${disabled ? 'is-disabled' : ''} ${isOpen ? 'is-open' : ''} ${className || ''}`.trim()}
      onKeyDown={handleKeyDown}
    >
      {label && (
        <label htmlFor={selectId} className="bezent-select-label">
          {label}
        </label>
      )}

      {/* Hidden Native Select to support React form state, testing queries, and submit */}
      <select
        ref={setNativeRef}
        id={selectId}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className="bezent-select-native"
        value={currentValue}
        onChange={(e) => {
          setInternalValue(e.target.value);
          onChange?.(e);
        }}
        tabIndex={-1}
        aria-hidden="true"
        {...rest}
      >
        {optionsProp
          ? optionsProp.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))
          : children}
      </select>

      {/* Custom Themed Select Box Trigger */}
      <div
        ref={triggerRef}
        className={`bezent-select-box ${isOpen ? 'is-active' : ''}`}
        role="combobox"
        aria-label={rest['aria-label'] || label}
        aria-labelledby={rest['aria-labelledby']}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={isOpen && selectId ? `${selectId}-listbox` : undefined}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onClick={toggleDropdown}
      >
        <span
          className={`bezent-select-display ${
            !selectedOption || selectedOption.value === '' ? 'is-placeholder' : ''
          }`}
        >
          {selectedOption ? selectedOption.triggerLabel || selectedOption.label : placeholder}
        </span>

        <span className={`bezent-select-arrow ${isOpen ? 'is-open' : ''}`} aria-hidden="true">
          <BezentIcon name="chevronDown" size={13} color="currentColor" />
        </span>
      </div>

      {/* Custom Themed Dropdown Menu Popover (portaled to body so overflow:hidden containers never clip) */}
      {isOpen &&
        (() => {
          const dropdownEl = (
            <div ref={dropdownRef} className="bezent-select-dropdown" role="presentation">
              <ul
                id={selectId ? `${selectId}-listbox` : undefined}
                ref={listboxRef}
                className="bezent-select-dropdown-list"
                role="listbox"
                tabIndex={-1}
              >
                {parsedOptions.length === 0 ? (
                  <li className="bezent-select-option is-empty">No options</li>
                ) : (
                  parsedOptions.map((opt, idx) => {
                    const isSelected = String(opt.value) === String(currentValue);
                    const isHighlighted = idx === highlightedIndex;

                    return (
                      <li
                        key={opt.value}
                        className={`bezent-select-option ${isSelected ? 'is-selected' : ''} ${
                          isHighlighted ? 'is-highlighted' : ''
                        } ${opt.disabled ? 'is-disabled' : ''}`}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                      >
                        <div className="bezent-select-option-content">
                          <span className="bezent-select-option-label">{opt.label}</span>
                          {opt.description && (
                            <span className="bezent-select-option-desc">{opt.description}</span>
                          )}
                        </div>
                        {isSelected && (
                          <span className="bezent-select-option-check" aria-hidden="true">
                            <BezentIcon name="check" size={13} color="currentColor" />
                          </span>
                        )}
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          );

          return typeof document !== 'undefined'
            ? createPortal(dropdownEl, document.body)
            : dropdownEl;
        })()}

      {error ? (
        <span id={`${selectId}-error`} className="bezent-select-feedback is-error" role="alert">
          {error}
        </span>
      ) : helperText ? (
        <span id={`${selectId}-helper`} className="bezent-select-feedback">
          {helperText}
        </span>
      ) : null}
    </div>
  );
});

export default Select;
