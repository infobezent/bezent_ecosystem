import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Card,
  FormSection,
  FormGrid,
  Input,
  Select,
  Checkbox,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

import { RegistrationField, useRegistrationConfig } from '../registration/registrationConfig';
import type { RegistrationFieldConfig } from '../../settings/api/registrationSettingsApi';
import type { ResolvedFormField } from '../../settings/api/formsApi';
import { getGroupsForSection } from '../../settings/administration/forms/types';
import type { Chapter08WorkingHoursState } from '../types/registration.types';
import { fetchShifts, type FrontendShift } from '../../shifts/api/shiftApi';
import {
  formatSaturdayRuleLabel,
  formatSundayRuleLabel,
  isSaturdayToken,
  orderWorkingDays,
  parseWeeklyOffConfigFromWorkingDays,
} from '../../shifts/utils/weeklyOff';

export interface WorkingHoursSectionProps {
  value?: Chapter08WorkingHoursState;
  onChange?: (updated: Chapter08WorkingHoursState) => void;
}

const SHIFT_PRESETS: Record<string, { startTime: string; endTime: string; breakMinutes: number }> =
  {
    general: { startTime: '09:00', endTime: '18:00', breakMinutes: 30 },
    morning: { startTime: '07:00', endTime: '16:00', breakMinutes: 30 },
    evening: { startTime: '14:00', endTime: '23:00', breakMinutes: 30 },
    night: { startTime: '22:00', endTime: '07:00', breakMinutes: 30 },
  };

const WORKING_DAYS_5 = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const WORKING_DAYS_6 = [...WORKING_DAYS_5, 'Saturday'];
const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function workingDaysToPresetValue(days: string[]): '5_days' | '6_days' | 'custom' {
  const unique = new Set(days);
  if (unique.size === 5 && WORKING_DAYS_5.every((d) => unique.has(d))) {
    return '5_days';
  }
  if (unique.size === 6 && WORKING_DAYS_6.every((d) => unique.has(d))) {
    return '6_days';
  }
  return 'custom';
}

export function WorkingHoursSection({ value, onChange }: WorkingHoursSectionProps = {}) {
  const [workSchedule, setWorkSchedule] = useState(value?.workSchedule ?? 'general');
  const [shiftId, setShiftId] = useState<string | undefined>(value?.shiftId);
  const [workingCalendar] = useState(value?.workingCalendar ?? '');
  const [workingDays, setWorkingDays] = useState<string[]>(value?.workingDays ?? WORKING_DAYS_5);
  const [startTime, setStartTime] = useState(value?.startTime ?? '09:00');
  const [endTime, setEndTime] = useState(value?.endTime ?? '18:00');
  const [breakMinutes, setBreakMinutes] = useState(value?.breakMinutes ?? 30);
  const [lunchMinutes, setLunchMinutes] = useState(value?.lunchMinutes ?? 0);
  const [graceMinutes, setGraceMinutes] = useState<number | undefined>(value?.graceMinutes);
  const [timeZone] = useState(value?.timeZone ?? '');
  const [shiftTemplates, setShiftTemplates] = useState<FrontendShift[]>([]);

  // Catalog fields with no slot in Chapter08WorkingHoursState (e.g. overtimeEligible).
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  useEffect(() => {
    let active = true;
    fetchShifts({ status: 'active' })
      .then((res) => {
        if (active && Array.isArray(res.items)) {
          setShiftTemplates(res.items.filter((s) => s.isActive));
        }
      })
      .catch(() => {
        // Fallback to default static presets when shifts endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleShiftPresetChange = (selectedValue: string) => {
    const matchedTemplate = shiftTemplates.find(
      (s) => s.id === selectedValue || s.code === selectedValue || s.name === selectedValue,
    );
    if (matchedTemplate) {
      setShiftId(matchedTemplate.id);
      setWorkSchedule(matchedTemplate.name);
      setStartTime(matchedTemplate.startTime);
      setEndTime(matchedTemplate.endTime);
      setWorkingDays(
        matchedTemplate.workingDays?.length ? matchedTemplate.workingDays : WORKING_DAYS_5,
      );
      setBreakMinutes(matchedTemplate.breakMinutes ?? 30);
      setLunchMinutes(matchedTemplate.lunchMinutes ?? 0);
      setGraceMinutes(matchedTemplate.graceMinutes ?? 15);
      return;
    }

    setShiftId(undefined);
    setWorkSchedule(selectedValue);
    const defaults = SHIFT_PRESETS[selectedValue];
    if (defaults) {
      setStartTime(defaults.startTime);
      setEndTime(defaults.endTime);
      setBreakMinutes(defaults.breakMinutes);
    }
  };

  // Sync state back to centralized store
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const updated: Chapter08WorkingHoursState = {
      workSchedule,
      shiftId,
      workingCalendar,
      workingDays,
      startTime,
      endTime,
      breakMinutes,
      lunchMinutes,
      graceMinutes,
      timeZone,
    };

    if (value && JSON.stringify(updated) === JSON.stringify(value)) {
      return;
    }

    onChange?.(updated);
  }, [
    workSchedule,
    shiftId,
    workingCalendar,
    workingDays,
    startTime,
    endTime,
    breakMinutes,
    lunchMinutes,
    graceMinutes,
    timeZone,
    value,
    onChange,
  ]);

  const config = useRegistrationConfig();

  const workingHoursFields = useMemo(() => {
    const fields = config.fields.filter((f) => f.section === 'working_hours' && f.enabled);
    return [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [config.fields]);

  const groups = useMemo(() => {
    return getGroupsForSection(
      'working_hours',
      workingHoursFields as unknown as ResolvedFormField[],
      config.metadata,
    );
  }, [workingHoursFields, config.metadata]);

  const renderField = (field: RegistrationFieldConfig) => {
    const { key, width, config: fConfig } = field;
    const span = width === 'full' ? 'full' : undefined;
    const configuredOptions = Array.isArray(fConfig?.options)
      ? (fConfig.options as Array<{ value: string; label: string }>)
      : undefined;

    switch (key) {
      case 'working_hours.shiftPreset': {
        const dynamicOptions =
          shiftTemplates.length > 0
            ? shiftTemplates.map((s) => ({
                value: s.id,
                label: `${s.name} (${s.startTime} - ${s.endTime})`,
              }))
            : configuredOptions || [
                { value: 'general', label: 'General Shift (9:00 AM - 6:00 PM)' },
                { value: 'morning', label: 'Morning Shift (7:00 AM - 4:00 PM)' },
                { value: 'evening', label: 'Evening Shift (2:00 PM - 11:00 PM)' },
                { value: 'night', label: 'Night Shift (10:00 PM - 7:00 AM)' },
              ];
        const matchedById = shiftId
          ? shiftTemplates.find((s) => s.id === shiftId)
          : shiftTemplates.find((s) => s.name === workSchedule || s.code === workSchedule);
        const selectValue = matchedById ? matchedById.id : workSchedule;
        const selectedWeeklyOff = matchedById
          ? parseWeeklyOffConfigFromWorkingDays(
              matchedById.workingDays,
              matchedById.weeklyOffConfig,
            )
          : null;

        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={selectValue}
            htmlFor="reg-working-hours-shift-preset"
            span={span}
            helperText={
              matchedById && selectedWeeklyOff
                ? `${formatSaturdayRuleLabel(selectedWeeklyOff)} · ${formatSundayRuleLabel(selectedWeeklyOff)} · Lunch ${matchedById.lunchMinutes}m · Grace ${matchedById.graceMinutes}m`
                : undefined
            }
          >
            <Select
              id="reg-working-hours-shift-preset"
              value={selectValue}
              onChange={(e) => handleShiftPresetChange(e.target.value)}
              options={dynamicOptions}
            />
          </RegistrationField>
        );
      }

      case 'working_hours.startTime':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={startTime}
            htmlFor="reg-working-hours-start-time"
            span={span}
          >
            <Input
              id="reg-working-hours-start-time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </RegistrationField>
        );

      case 'working_hours.endTime':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={endTime}
            htmlFor="reg-working-hours-end-time"
            span={span}
          >
            <Input
              id="reg-working-hours-end-time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </RegistrationField>
        );

      case 'working_hours.breakDuration':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={breakMinutes}
            htmlFor="reg-working-hours-break-duration"
            span={span}
          >
            <Input
              id="reg-working-hours-break-duration"
              type="number"
              min={0}
              value={String(breakMinutes)}
              onChange={(e) => setBreakMinutes(Number(e.target.value) || 0)}
            />
          </RegistrationField>
        );

      case 'working_hours.workingDays': {
        const presetValue = workingDaysToPresetValue(workingDays);
        const orderedDays = orderWorkingDays(workingDays);
        const workingCount = orderedDays.length;
        const weeklyOffCount = ALL_DAYS.length - workingCount;
        const selectedDaysShort = orderedDays
          .map((d) => (isSaturdayToken(d) ? 'Sat' : d.slice(0, 3)))
          .join(', ');
        const weeklyOffSummary = parseWeeklyOffConfigFromWorkingDays(orderedDays);
        const matchedShiftTemplate = shiftId
          ? shiftTemplates.find((s) => s.id === shiftId)
          : undefined;
        const matchesSelectedShiftDays =
          Boolean(matchedShiftTemplate) &&
          JSON.stringify(orderWorkingDays(matchedShiftTemplate!.workingDays ?? [])) ===
            JSON.stringify(orderedDays);
        const dropdownValue = matchesSelectedShiftDays
          ? `shift:${matchedShiftTemplate!.id}`
          : presetValue;
        const customLabel = selectedDaysShort ? `Custom (${selectedDaysShort})` : 'Custom (None)';
        const shiftScheduleOptions = shiftTemplates.map((s) => ({
          value: `shift:${s.id}`,
          label: `${s.name} (${s.code})`,
        }));
        const scheduleOptions = [
          ...shiftScheduleOptions,
          { value: '5_days', label: '5 Days a Week (Mon–Fri)' },
          { value: '6_days', label: '6 Days a Week (Mon–Sat)' },
          ...(dropdownValue === 'custom' ? [{ value: 'custom', label: customLabel }] : []),
        ];

        const toggleWorkingDay = (day: string) => {
          setWorkingDays((prev) => {
            if (day === 'Saturday') {
              const hasSat = prev.some(isSaturdayToken);
              const next = hasSat
                ? prev.filter((d) => !isSaturdayToken(d))
                : [...prev, 'Saturday'];
              return orderWorkingDays(next);
            }
            const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
            return orderWorkingDays(next);
          });
        };

        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={dropdownValue}
            htmlFor="reg-working-hours-working-days"
            span={span}
            helperText={`${workingCount} working ${workingCount === 1 ? 'day' : 'days'} (${selectedDaysShort || 'None'}) · ${weeklyOffCount} weekly ${weeklyOffCount === 1 ? 'off' : 'offs'} · ${formatSaturdayRuleLabel(weeklyOffSummary)} · ${formatSundayRuleLabel(weeklyOffSummary)}`}
          >
            <Stack gap="sm">
              <Select
                id="reg-working-hours-working-days"
                value={dropdownValue}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('shift:')) {
                    handleShiftPresetChange(val.slice('shift:'.length));
                    return;
                  }
                  if (val === '5_days') setWorkingDays(WORKING_DAYS_5);
                  else if (val === '6_days') setWorkingDays(WORKING_DAYS_6);
                }}
                options={scheduleOptions}
              />
              <div className="bezent-onb-day-pills" role="group" aria-label="Working days">
                {ALL_DAYS.map((day) => {
                  const isSelected =
                    day === 'Saturday'
                      ? workingDays.some(isSaturdayToken)
                      : workingDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={isSelected}
                      className={`bezent-onb-day-pill ${
                        isSelected
                          ? 'bezent-onb-day-pill--selected'
                          : 'bezent-onb-day-pill--unselected'
                      }`}
                      onClick={() => toggleWorkingDay(day)}
                    >
                      {isSelected && <BezentIcon name="check" size={13} />}
                      <span>{day.slice(0, 3)}</span>
                    </button>
                  );
                })}
              </div>
            </Stack>
          </RegistrationField>
        );
      }

      case 'working_hours.overtimeEligible': {
        const checked = Boolean(customValues[key]);
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={checked}
            htmlFor="reg-working-hours-overtime-eligible"
            hideLabel
            span={span}
          >
            <Checkbox
              id="reg-working-hours-overtime-eligible"
              label={field.label}
              checked={checked}
              onChange={(e) => setCustomValues((prev) => ({ ...prev, [key]: e.target.checked }))}
            />
          </RegistrationField>
        );
      }

      default:
        return null;
    }
  };

  return (
    <Stack gap="xl">
      {groups.map((group) => {
        if (group.fields.length === 0) return null;

        return (
          <Card key={group.key} padding="lg">
            <FormSection title={group.title}>
              <FormGrid columns={2} layout="horizontal" labelWidth="md">
                {group.fields.map((field) =>
                  renderField(field as unknown as RegistrationFieldConfig),
                )}
              </FormGrid>
            </FormSection>
          </Card>
        );
      })}
    </Stack>
  );
}
