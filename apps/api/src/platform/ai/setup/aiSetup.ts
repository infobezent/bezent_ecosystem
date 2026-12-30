/** The company being set up, as resolved by the server. */
export interface SetupScope {
  tenantId: string;
  companyId: string;
}

export type SetupValue =
  string | number | boolean | Readonly<Record<string, string | number | boolean>>;

/**
 * Reads a setting from the line at `index`. Lines are lower case, with number
 * words written as digits. A table puts each cell on its own line, so a rule may
 * need the next one.
 */
export type SetupReader = (lines: readonly string[], index: number) => SetupValue | null;

export interface SetupQuestion {
  text: string;
  /** Answers to choose from; without them the answer is typed in. */
  options?: readonly { value: SetupValue; label: string }[];
}

/** One company setting BEZENT AI can take from a policy. */
export interface SetupSetting {
  id: string;
  label: string;
  /** Changes pay, so it needs its own approval (ADR-033 rule 3). */
  affectsPay?: boolean;
  read?: SetupReader;
  /** Words a value for a person; the default suits numbers and yes/no. */
  describe?: (value: SetupValue) => string;
  /** Asked when no policy gives the value. Without one, a missing value is left alone. */
  question?: SetupQuestion;
  /** The question matters only when a policy sets this other setting. */
  asksOnlyWith?: string;
}

/** Settings that are read, saved and permitted together. */
export interface SetupGroup {
  id: string;
  label: string;
  /** The settings page, for changing a value by hand. */
  pagePath: string;
  /** Any one of these lets a person change the group. */
  anyPermission: readonly string[];
  /** Whether a change works at once or needs a policy with a start date. */
  applies: 'at_once' | 'from_a_date';
  settings: readonly SetupSetting[];
  /** The values in use now. A setting left out is shown as not set. */
  readCurrent(scope: SetupScope): Promise<Record<string, SetupValue | null | undefined>>;
}

/** A kind of rule companies write down that BEZENT has no setting for. */
export interface UnsupportedRule {
  label: string;
  matches: RegExp;
}

export interface SetupCatalog {
  groups: readonly SetupGroup[];
  unsupported: readonly UnsupportedRule[];
}

const catalogs = new Map<string, SetupCatalog>();

/** The application that owns the settings registers them, as with AI records (ADR-033 rule 10). */
export function registerSetupCatalog(application: string, catalog: SetupCatalog): void {
  catalogs.set(application, catalog);
}

export function getSetupCatalog(): SetupCatalog {
  const all = [...catalogs.values()];
  return {
    groups: all.flatMap((c) => c.groups),
    unsupported: all.flatMap((c) => c.unsupported),
  };
}
