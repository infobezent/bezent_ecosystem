import { createContext, useContext, type ReactNode } from 'react';
import { Select, type SelectProps } from '../../../../../design-system/components';

const FieldsetDisabledContext = createContext(false);

export interface SettingsFieldsetProps {
  /** Disable every field in the group. A group inside a disabled group is disabled too. */
  disabled?: boolean;
  children: ReactNode;
}

/**
 * A group of settings fields that can be disabled together. Native inputs,
 * switches and buttons follow the fieldset; the design-system Select draws its
 * own trigger, so use SettingsSelect inside a group (audits ATT-09, ATT-42).
 */
export function SettingsFieldset({ disabled = false, children }: SettingsFieldsetProps) {
  const isDisabled = useContext(FieldsetDisabledContext) || disabled;
  return (
    <FieldsetDisabledContext.Provider value={isDisabled}>
      <fieldset className="bezent-settings-inherited-fields" disabled={isDisabled}>
        {children}
      </fieldset>
    </FieldsetDisabledContext.Provider>
  );
}

/** True inside a disabled SettingsFieldset. */
export function useSettingsFieldsetDisabled(): boolean {
  return useContext(FieldsetDisabledContext);
}

/** The design-system Select, also disabled inside a disabled SettingsFieldset. */
export function SettingsSelect(props: SelectProps) {
  const groupDisabled = useSettingsFieldsetDisabled();
  return <Select {...props} disabled={groupDisabled || props.disabled} />;
}

/** Props shared by the attendance settings tabs. */
export interface AttendanceSettingsTabProps {
  /** The user may only view the settings: fields and actions are disabled (audit ATT-42). */
  readOnly?: boolean;
}
