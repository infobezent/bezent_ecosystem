import type { PunchLogFilter } from '../types/attendance.types';

export interface PunchFilterOption {
  value: string;
  label: string;
}

export interface PunchLogsFilterState {
  departmentIds: string[];
  locationIds: string[];
  sources: string[];
  directions: string[];
  results: string[];
  device: string;
}

export const EMPTY_PUNCH_LOGS_FILTERS: PunchLogsFilterState = {
  departmentIds: [],
  locationIds: [],
  sources: [],
  directions: [],
  results: [],
  device: '',
};

export const PUNCH_SOURCE_OPTIONS: PunchFilterOption[] = [
  { value: 'biometric', label: 'Biometric' },
  { value: 'web', label: 'Web' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'manual', label: 'Manual' },
  { value: 'import', label: 'Import' },
  { value: 'api', label: 'API' },
];

export const PUNCH_DIRECTION_OPTIONS: PunchFilterOption[] = [
  { value: 'in', label: 'In' },
  { value: 'out', label: 'Out' },
  { value: 'break_in', label: 'Break In' },
  { value: 'break_out', label: 'Break Out' },
];

export const PUNCH_RESULT_OPTIONS: PunchFilterOption[] = [
  { value: 'accepted', label: 'Accepted' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'unmatched', label: 'Unmatched' },
  { value: 'failed', label: 'Failed to Process' },
];

export function countActivePunchLogsFilters(filters: PunchLogsFilterState): number {
  let count = 0;
  count += filters.departmentIds.length;
  count += filters.locationIds.length;
  count += filters.sources.length;
  count += filters.directions.length;
  count += filters.results.length;
  if (filters.device.trim()) count += 1;
  return count;
}

export function buildPunchLogsQueryParams(
  filters: PunchLogsFilterState,
): Pick<
  PunchLogFilter,
  'departmentId' | 'locationId' | 'source' | 'punchType' | 'result' | 'device'
> {
  return {
    departmentId: filters.departmentIds.length > 0 ? filters.departmentIds.join(',') : undefined,
    locationId: filters.locationIds.length > 0 ? filters.locationIds.join(',') : undefined,
    source: filters.sources.length > 0 ? filters.sources.join(',') : undefined,
    punchType: filters.directions.length > 0 ? filters.directions.join(',') : undefined,
    result: filters.results.length > 0 ? filters.results.join(',') : undefined,
    device: filters.device.trim() || undefined,
  };
}

export interface ActivePunchLogsFilterChip {
  key: string;
  category: keyof PunchLogsFilterState;
  value: string;
  label: string;
}

export function buildActivePunchLogsFilterChips(
  filters: PunchLogsFilterState,
  departments: Array<{ id: string; name: string }>,
  workLocations: Array<{ id: string; name: string }>,
): ActivePunchLogsFilterChip[] {
  const chips: ActivePunchLogsFilterChip[] = [];

  for (const id of filters.departmentIds) {
    const name = departments.find((d) => d.id === id)?.name || id;
    chips.push({ key: `dept:${id}`, category: 'departmentIds', value: id, label: `Dept: ${name}` });
  }
  for (const id of filters.locationIds) {
    const name = workLocations.find((l) => l.id === id)?.name || id;
    chips.push({
      key: `loc:${id}`,
      category: 'locationIds',
      value: id,
      label: `Location: ${name}`,
    });
  }
  for (const src of filters.sources) {
    const label = PUNCH_SOURCE_OPTIONS.find((o) => o.value === src)?.label || src;
    chips.push({ key: `src:${src}`, category: 'sources', value: src, label: `Source: ${label}` });
  }
  for (const dir of filters.directions) {
    const label = PUNCH_DIRECTION_OPTIONS.find((o) => o.value === dir)?.label || dir;
    chips.push({
      key: `dir:${dir}`,
      category: 'directions',
      value: dir,
      label: `Direction: ${label}`,
    });
  }
  for (const res of filters.results) {
    const label = PUNCH_RESULT_OPTIONS.find((o) => o.value === res)?.label || res;
    chips.push({ key: `res:${res}`, category: 'results', value: res, label: `Result: ${label}` });
  }
  if (filters.device.trim()) {
    chips.push({
      key: `dev:${filters.device}`,
      category: 'device',
      value: filters.device,
      label: `Device: ${filters.device}`,
    });
  }

  return chips;
}

export function removePunchLogsFilterChip(
  filters: PunchLogsFilterState,
  chip: ActivePunchLogsFilterChip,
): PunchLogsFilterState {
  if (chip.category === 'device') {
    return { ...filters, device: '' };
  }
  const currentList = filters[chip.category];
  return {
    ...filters,
    [chip.category]: currentList.filter((v) => v !== chip.value),
  };
}
