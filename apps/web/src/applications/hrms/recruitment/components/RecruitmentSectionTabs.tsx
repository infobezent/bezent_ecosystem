import { useLocation, useNavigate } from 'react-router-dom';
import { Tabs, type TabItem } from '../../../../design-system/components';

export type RecruitmentSectionGroup = 'openings' | 'candidates' | 'evaluation' | 'offers';

export interface RecruitmentSectionTab extends TabItem {
  path: string;
}

export const OPENINGS_TABS: RecruitmentSectionTab[] = [
  { id: 'job-openings', label: 'Job Openings', path: '/hrms/recruitment/job-openings' },
  { id: 'pipeline', label: 'Pipeline', path: '/hrms/recruitment/pipeline' },
];

export const CANDIDATES_TABS: RecruitmentSectionTab[] = [
  { id: 'candidates', label: 'Candidates', path: '/hrms/recruitment/candidates' },
  { id: 'talent-pool', label: 'Talent Pool', path: '/hrms/recruitment/talent-pool' },
];

export const EVALUATION_TABS: RecruitmentSectionTab[] = [
  { id: 'interviews', label: 'Interviews', path: '/hrms/recruitment/interviews' },
  { id: 'assessments', label: 'Assessments', path: '/hrms/recruitment/assessments' },
];

export const OFFERS_TABS: RecruitmentSectionTab[] = [
  { id: 'offers', label: 'Offers', path: '/hrms/recruitment/offers' },
  {
    id: 'onboarding-handoff',
    label: 'Onboarding Handoff',
    path: '/hrms/recruitment/onboarding-handoff',
  },
];

export const TABS_BY_GROUP: Record<RecruitmentSectionGroup, RecruitmentSectionTab[]> = {
  openings: OPENINGS_TABS,
  candidates: CANDIDATES_TABS,
  evaluation: EVALUATION_TABS,
  offers: OFFERS_TABS,
};

export interface RecruitmentSectionTabsProps {
  group: RecruitmentSectionGroup;
}

/**
 * Tab strip for the Hiring sub-nav hubs consolidated under Job Openings,
 * Candidates, Interviews and Offers. The URL is the only tab state — each
 * tab is a link to its existing page route, so bookmarks, notification
 * links and back/forward keep working.
 */
export function RecruitmentSectionTabs({ group }: RecruitmentSectionTabsProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const tabs = TABS_BY_GROUP[group];
  const normalizedPath = location.pathname.replace(/\/+$/, '');
  const activeTab = tabs.find((tab) => tab.path === normalizedPath);

  return (
    <Tabs
      items={tabs}
      activeId={activeTab?.id}
      onChange={(id) => {
        const tab = tabs.find((t) => t.id === id);
        if (tab) navigate(`${tab.path}${location.search}`);
      }}
    />
  );
}

export default RecruitmentSectionTabs;
