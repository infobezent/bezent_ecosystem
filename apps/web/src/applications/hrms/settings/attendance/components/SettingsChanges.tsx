import { createContext, useContext } from 'react';

export interface SettingsChanges {
  /** The tab's changes were saved (or discarded): leaving it needs no warning. */
  markSaved: () => void;
}

const SettingsChangesContext = createContext<SettingsChanges>({ markSaved: () => {} });

/** Provided by the attendance settings section to guard unsaved changes (audit ATT-40). */
export const SettingsChangesProvider = SettingsChangesContext.Provider;

export function useSettingsChanges(): SettingsChanges {
  return useContext(SettingsChangesContext);
}

/**
 * Put on a wrapper of controls that only change what is shown (a scope
 * picker, a filter), so using them does not count as an unsaved change.
 */
export const SETTINGS_VIEW_CONTROL = { 'data-settings-view-control': true } as const;
