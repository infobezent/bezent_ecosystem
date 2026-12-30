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

/** What a typed answer must be. */
export type SetupAnswer = { type: 'number'; min: number; max: number } | { type: 'time' };

export type SetupQuestion = { text: string } & (
  | { options: readonly { value: SetupValue; label: string }[]; answer?: undefined }
  | { answer: SetupAnswer; options?: undefined }
);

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
}

/** The person who approved the plan. Every change is made in their name. */
export interface SetupActor {
  userId: string;
  email: string | null;
}

/** New values by setting id. Null puts back "not set", which only an undo needs. */
export type SetupChanges = Readonly<Record<string, SetupValue | null>>;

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
  /** The values in use on a date (YYYY-MM-DD). A setting left out is shown as not set. */
  readCurrent(
    scope: SetupScope,
    date: string,
  ): Promise<Record<string, SetupValue | null | undefined>>;
  /** What the group changes, when the company has more than one, such as its shifts. */
  describeTarget?(scope: SetupScope): Promise<string | null>;
  /**
   * Saves the changes through the services that own them, which validate and
   * audit them. `date` is the start date of a group that applies from a date,
   * and today for any other. An undo calls this with the old values.
   */
  apply(scope: SetupScope, actor: SetupActor, changes: SetupChanges, date: string): Promise<void>;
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
