import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Inline,
  Page,
  PageHeader,
  Select,
  Stack,
  Tabs,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import { fetchHiringReports, type HiringReportsData } from '../api';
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

export function HiringReportsPage({
  initialKpis,
  initialSources,
  initialFunnel,
  initialWorkload,
}: HiringReportsPageProps = {}) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'all' | 'sources' | 'funnel' | 'workload'>('all');
  const [period, setPeriod] = useState('q4_fy26');
  const [deptFilter, setDeptFilter] = useState('all');
  const [reportData, setReportData] = useState<HiringReportsData | null>(null);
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
    toast.success('Hiring Analytics Report exported.');
  };

  return (
    <Page>
      <PageHeader
        title="Hiring Analytics & Reports"
        actions={
          <Inline gap="sm">
            <Button variant="secondary" onClick={handleExport}>
              <Inline align="center" gap="xs">
                <BezentIcon name="reports" size="action" />
                <span>Export Report (.CSV)</span>
              </Inline>
            </Button>
          </Inline>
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

        {/* 1. Executive KPIs */}
        <HiringKpiCards kpis={kpis} />

        {/* 2. Tabs */}
        <Tabs
          items={[
            { id: 'all', label: 'Executive Dashboard' },
            { id: 'sources', label: 'Source Channel Effectiveness' },
            { id: 'funnel', label: 'Stage Conversion Funnel' },
            { id: 'workload', label: 'Recruiter Workload & Throughput' },
          ]}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as typeof activeTab)}
        />

        {/* 3. Toolbar Filter */}
        <Toolbar>
          <Inline justify="between" align="center" className="w-full">
            <Inline align="center" gap="md">
              <Select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                options={[
                  { value: 'q4_fy26', label: 'Current Quarter (Q4 FY26: Oct - Dec)' },
                  { value: 'q3_fy26', label: 'Previous Quarter (Q3 FY26: Jul - Sep)' },
                  { value: 'ytd_fy26', label: 'Financial Year to Date (FY26 YTD)' },
                  { value: 'last_12m', label: 'Trailing 12 Months' },
                ]}
              />

              <Select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Business Departments' },
                  { value: 'Engineering', label: 'Engineering' },
                  { value: 'Product & Design', label: 'Product & Design' },
                  { value: 'Core Platform', label: 'Core Platform' },
                  { value: 'Infrastructure', label: 'Infrastructure' },
                  { value: 'Human Resources', label: 'Human Resources' },
                ]}
              />
            </Inline>

            <span className="bezent-text-xs bezent-text-secondary">Live ATS metrics</span>
          </Inline>
        </Toolbar>

        {/* 4. Tab Content */}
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
