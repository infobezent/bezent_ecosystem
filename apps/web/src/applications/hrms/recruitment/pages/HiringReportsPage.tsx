import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  FormField,
  FormGrid,
  Inline,
  LocaleDatePicker,
  Page,
  PageHeader,
  Select,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import { fetchHiringReports, peekHiringReports, type HiringReportsData } from '../api';
import type {
  HiringKpiSummary,
  RecruiterWorkloadItem,
  SourceEffectivenessItem,
  StageConversionStep,
} from '../types/report';
import { HiringKpiCards } from '../components/HiringKpiCards';
import { SourceEffectivenessCard } from '../components/SourceEffectivenessCard';
import { StageConversionFunnel } from '../components/StageConversionFunnel';
import { RecruiterWorkloadTable } from '../components/RecruiterWorkloadTable';

export interface HiringReportsPageProps {
  initialKpis?: HiringKpiSummary;
  initialSources?: SourceEffectivenessItem[];
  initialFunnel?: StageConversionStep[];
  initialWorkload?: RecruiterWorkloadItem[];
}

const REPORT_TABS: Array<{ id: 'all' | 'sources' | 'funnel' | 'workload'; label: string }> = [
  { id: 'all', label: 'Executive Dashboard' },
  { id: 'sources', label: 'Source Channel Effectiveness' },
  { id: 'funnel', label: 'Stage Conversion Funnel' },
  { id: 'workload', label: 'Recruiter Workload & Throughput' },
];

export function HiringReportsPage({
  initialKpis,
  initialSources,
  initialFunnel,
  initialWorkload,
}: HiringReportsPageProps = {}) {
  const toast = useToast();
  const currentYear = new Date().getFullYear();
  const [activeTab, setActiveTab] = useState<'all' | 'sources' | 'funnel' | 'workload'>('all');
  const [fromDate, setFromDate] = useState(`${currentYear}-01-01`);
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [deptFilter, setDeptFilter] = useState('all');
  const [reportData, setReportData] = useState<HiringReportsData | null>(() =>
    initialKpis ? null : peekHiringReports(),
  );
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchHiringReports();
      setReportData(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load hiring reports');
    }
  }, []);

  useEffect(() => {
    if (!initialKpis) {
      void loadReports();
    }
  }, [initialKpis, loadReports]);

  const kpis: HiringKpiSummary = useMemo(() => {
    if (initialKpis) return initialKpis;
    const s = reportData?.summary;
    return {
      avgTimeToHireDays: 0,
      avgTimeToFillDays: 0,
      offerAcceptanceRate: s?.offerAcceptanceRate ?? 0,
      totalHiresThisQuarter: s?.totalHired ?? 0,
      costPerHireInr: 0,
      qualityOfHireScore: 0,
    };
  }, [initialKpis, reportData]);

  const sources: SourceEffectivenessItem[] = useMemo(() => {
    if (initialSources) return initialSources;
    return (reportData?.sourceEffectiveness ?? []).map((s) => ({
      source: s.source,
      channel: s.source.replace(/_/g, ' '),
      candidatesCount: s.applicants,
      interviewedCount: s.interviews,
      offeredCount: 0,
      hiredCount: s.hired,
      conversionRate: s.hireRate,
      avgDaysToHire: 0,
    }));
  }, [initialSources, reportData]);

  const funnel: StageConversionStep[] = useMemo(() => {
    if (initialFunnel) return initialFunnel;
    return (reportData?.stageFunnel ?? []).map((f) => ({
      stageId: f.code,
      stageName: f.stage,
      count: f.count,
      conversionFromPrevious: f.conversionRate,
      avgStageDays: 0,
    }));
  }, [initialFunnel, reportData]);

  const workload: RecruiterWorkloadItem[] = useMemo(() => {
    if (initialWorkload) return initialWorkload;
    return (reportData?.recruiterWorkload ?? []).map((w, idx) => ({
      id: `rec-${idx}`,
      name: w.recruiter,
      role: 'Talent Acquisition',
      email: '',
      avatarColor: 'blue',
      activeRequisitions: w.activeReqs,
      activePipelineCandidates: w.candidates,
      interviewsFacilitated: 0,
      offersReleased: w.offersSent,
      hiresClosed: 0,
      avgTimeToHireDays: 0,
    }));
  }, [initialWorkload, reportData]);

  const handleExport = () => {
    const lines: string[] = [
      'Section,Name,Metric 1,Metric 2,Metric 3',
      ...sources.map(
        (s) => `Source,"${s.channel}",${s.candidatesCount},${s.hiredCount},${s.conversionRate}%`,
      ),
      ...funnel.map((f) => `Funnel,"${f.stageName}",${f.count},${f.conversionFromPrevious}%,-`),
      ...workload.map(
        (w) =>
          `Recruiter,"${w.name}",${w.activeRequisitions},${w.activePipelineCandidates},${w.offersReleased}`,
      ),
    ];
    if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hiring-reports-${fromDate}-to-${toDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
    toast.success('Hiring Analytics Report exported (.CSV).');
  };

  return (
    <Page>
      <PageHeader
        title="Hiring Analytics & Reports"
        actions={
          <Button variant="secondary" onClick={handleExport}>
            <Inline align="center" gap="xs">
              <BezentIcon name="reports" size="action" />
              <span>Export Report (.CSV)</span>
            </Inline>
          </Button>
        }
      />

      <Stack gap="lg">
        {error && (
          <Alert variant="danger">
            <Inline justify="between" align="center" className="w-full">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadReports()}>
                Retry
              </Button>
            </Inline>
          </Alert>
        )}

        {/* 1. Pill Tabs (matching Leave Reports) */}
        <div className="bezent-filter-tabs" role="tablist" aria-label="Hiring report sections">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`bezent-filter-tab ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 2. Clean Filter Card */}
        <Card>
          <CardBody>
            <FormGrid columns={3} gap="md">
              <FormField label="From">
                <LocaleDatePicker value={fromDate} onChange={(val) => setFromDate(val)} />
              </FormField>

              <FormField label="To">
                <LocaleDatePicker value={toDate} onChange={(val) => setToDate(val)} />
              </FormField>

              <FormField label="Department">
                <Select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  options={[
                    { value: 'all', label: 'All departments' },
                    { value: 'Engineering', label: 'Engineering' },
                    { value: 'Product & Design', label: 'Product & Design' },
                    { value: 'Core Platform', label: 'Core Platform' },
                    { value: 'Infrastructure', label: 'Infrastructure' },
                    { value: 'Human Resources', label: 'Human Resources' },
                  ]}
                />
              </FormField>
            </FormGrid>
          </CardBody>
        </Card>

        {/* 3. KPI Strip */}
        <HiringKpiCards kpis={kpis} />

        {/* 4. Report Content */}
        {(activeTab === 'all' || activeTab === 'sources') && (
          <SourceEffectivenessCard sources={sources} />
        )}

        {(activeTab === 'all' || activeTab === 'funnel') && (
          <StageConversionFunnel steps={funnel} />
        )}

        {(activeTab === 'all' || activeTab === 'workload') && (
          <RecruiterWorkloadTable workload={workload} />
        )}
      </Stack>
    </Page>
  );
}

export default HiringReportsPage;
