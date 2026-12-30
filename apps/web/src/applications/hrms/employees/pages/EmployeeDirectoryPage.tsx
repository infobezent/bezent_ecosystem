import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  IconButton,
  Inline,
  Page,
  PageHeader,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  exportEmployees,
  fetchEmployees,
  type EmployeeRecord,
  type EmploymentType,
  type EmploymentStatus,
  type PaginationMetadata,
  type EmployeeStatusCounts,
} from '../api/employeesApi';
import {
  EmployeeFilterPanel,
  type EmployeeFilterState,
  EMPTY_FILTER_STATE,
  countActiveFilters,
} from '../components/EmployeeFilterPanel';
import { WorkforceInfoPopover } from '../../components/WorkforceInfoPopover';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import {
  fetchOrganizationMasters,
  type OrganizationMasters,
} from '../../api/organizationMastersApi';
import { useOptionalAuth } from '../../../../platform/auth';
import {
  EMPLOYMENT_STATUS_LABELS,
  employeeEditPath,
  employeeProfilePath,
} from '../model/employeeModel';
import {
  EmployeeDirectoryTable,
  type SortColumn,
  type SortDirection,
} from '../components/EmployeeDirectoryTable';
import { EmployeeImportModal } from '../components/import';

const PAGE_SIZE_OPTIONS = [30, 60, 90] as const;
type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
const DEFAULT_PAGE_SIZE: PageSizeOption = 30;

interface DirectoryState {
  status: 'loading' | 'error' | 'ready';
  employees: EmployeeRecord[];
  pagination: PaginationMetadata | null;
  statusCounts?: EmployeeStatusCounts | null;
  error: string | null;
}

function getPaginationItems(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const items: (number | 'ellipsis')[] = [];
  if (currentPage <= 4) {
    for (let i = 1; i <= 5; i++) items.push(i);
    items.push('ellipsis');
    items.push(totalPages);
  } else if (currentPage >= totalPages - 3) {
    items.push(1);
    items.push('ellipsis');
    for (let i = totalPages - 4; i <= totalPages; i++) items.push(i);
  } else {
    items.push(1);
    items.push('ellipsis');
    items.push(currentPage - 1);
    items.push(currentPage);
    items.push(currentPage + 1);
    items.push('ellipsis');
    items.push(totalPages);
  }
  return items;
}

export interface ComputeWorkforceKpiParams {
  totalItems: number | null;
  activeItems: number | null;
  probationItems?: number | null;
  pendingActivationItems?: number | null;
  terminatedItems: number | null;
  suspendedItems: number | null;
  resignedItems: number | null;
  employees?: EmployeeRecord[];
  companyTimezone?: string;
  referenceDate?: Date;
}

export function computeWorkforceKpiValues({
  totalItems,
  activeItems,
  probationItems,
  pendingActivationItems,
  terminatedItems,
  suspendedItems,
  resignedItems,
  employees = [],
  companyTimezone = 'Asia/Kolkata',
  referenceDate = new Date(),
}: ComputeWorkforceKpiParams): {
  total: number | null;
  active: number | null;
  pendingActivation: number | null;
  newJoiners: number | null;
  inactive: number | null;
} {
  const total = totalItems;
  // If probationItems is provided, active represents the full working workforce (active + probation)
  let active = activeItems;
  if (activeItems !== null && probationItems !== undefined && probationItems !== null) {
    active = activeItems + probationItems;
  }

  let pendingActivation: number | null = null;
  if (pendingActivationItems !== undefined && pendingActivationItems !== null) {
    pendingActivation = pendingActivationItems;
  }

  let inactive: number | null = null;
  if (terminatedItems !== null && suspendedItems !== null && resignedItems !== null) {
    inactive = terminatedItems + suspendedItems + resignedItems;
  }

  let newJoiners: number | null = null;
  if (totalItems !== null && employees.length > 0) {
    let todayInTz = '';
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: companyTimezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      todayInTz = formatter.format(referenceDate);
    } catch {
      todayInTz = referenceDate.toISOString().slice(0, 10);
    }
    const currentMonthPrefix = todayInTz.slice(0, 7);

    newJoiners = employees.filter((emp) => {
      if (!emp.joiningDate) return false;
      // Do not count pending onboarding candidates who have not joined
      if (emp.employmentStatus === 'pending_activation') return false;
      // Month boundary in company timezone
      const isThisMonth = emp.joiningDate.startsWith(currentMonthPrefix);
      // Exclude future join dates
      const isJoinedOrPrior = emp.joiningDate <= todayInTz;
      return isThisMonth && isJoinedOrPrior;
    }).length;
  } else if (totalItems !== null) {
    newJoiners = 0;
  }

  return { total, active, pendingActivation, newJoiners, inactive };
}

/**
 * Workforce Employees Directory Page
 *
 * Implements the approved Employees Directory interface:
 * 1. Eyebrow "WORKFORCE / EMPLOYEES", Title "Employees", Subtitle
 * 2. Separate "Import" (outline, upload icon) & "Export" (primary, download icon) buttons
 * 3. 4 Workforce KPI Cards: Total Employees, Active Employees, New Joiners, Inactive Employees
 * 4. "Employee Directory" section container with search, filters drawer, reset, table, and pagination
 */
export function EmployeeDirectoryPage() {
  const navigate = useNavigate();
  const [, startTransition] = useTransition();
  const auth = useOptionalAuth();

  const canImport = auth ? auth.can('hrms.employees.create') : true;
  const canExport = auth ? auth.can('hrms.employees.view') : true;

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [appliedFilters, setAppliedFilters] = useState<EmployeeFilterState>(EMPTY_FILTER_STATE);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [activeStatusTab, setActiveStatusTab] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [reloadKey, setReloadKey] = useState(0);

  const currentSizeIndex = PAGE_SIZE_OPTIONS.indexOf(pageSize as PageSizeOption);
  const handlePrevPageSize = () => {
    const nextIdx = currentSizeIndex > 0 ? currentSizeIndex - 1 : 0;
    const newSize = PAGE_SIZE_OPTIONS[nextIdx] ?? DEFAULT_PAGE_SIZE;
    setPageSize(newSize);
    setPage(1);
  };
  const handleNextPageSize = () => {
    const nextIdx =
      currentSizeIndex < PAGE_SIZE_OPTIONS.length - 1
        ? currentSizeIndex + 1
        : PAGE_SIZE_OPTIONS.length - 1;
    const newSize = PAGE_SIZE_OPTIONS[nextIdx] ?? DEFAULT_PAGE_SIZE;
    setPageSize(newSize);
    setPage(1);
  };

  // Masters
  const [masters, setMasters] = useState<OrganizationMasters | null>(null);

  // Directory records
  const [directory, setDirectory] = useState<DirectoryState>({
    status: 'loading',
    employees: [],
    pagination: null,
    statusCounts: null,
    error: null,
  });

  const getTabStatus = (tabId: string): EmploymentStatus | undefined => {
    if (tabId === 'active') return 'active';
    if (tabId === 'probation') return 'probation';
    if (tabId === 'pending_activation') return 'pending_activation';
    if (tabId === 'notice') return 'notice';
    return undefined;
  };

  const getTabStatuses = (tabId: string): EmploymentStatus[] | undefined => {
    if (tabId === 'inactive') return ['terminated', 'resigned', 'suspended'];
    return undefined;
  };

  const handleStatusTabChange = (tabId: string) => {
    setActiveStatusTab(tabId);
    if (appliedFilters.employmentStatus) {
      setAppliedFilters((prev) => ({
        ...prev,
        employmentStatus: '',
      }));
    }
    setPage(1);
  };

  // Import dialog state (synced with URL query parameter for standalone popup)
  const [searchParams, setSearchParams] = useSearchParams();
  const [isImportModalOpen, setIsImportModalOpen] = useState(
    () => searchParams.get('action') === 'import',
  );

  useEffect(() => {
    if (searchParams.get('action') === 'import') {
      setIsImportModalOpen(true);
    }
  }, [searchParams]);

  const handleOpenImport = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('action', 'import');
      return next;
    });
    setIsImportModalOpen(true);
  };

  const handleCloseImport = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('action');
      return next;
    });
    setIsImportModalOpen(false);
  };

  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);

  // Close contextual row action menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.('.bezent-table-action-menu')) {
        setActiveActionMenuId(null);
      }
    };
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  // Sorting state
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortColumn(null);
        setSortDirection('asc');
      }
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const sortedEmployees = useMemo(() => {
    if (!sortColumn) return directory.employees;

    return [...directory.employees].sort((a, b) => {
      let comparison = 0;
      switch (sortColumn) {
        case 'employee':
          comparison = (a.fullName || '').localeCompare(b.fullName || '', undefined, {
            sensitivity: 'base',
          });
          break;
        case 'department':
          comparison = (a.departmentName || '').localeCompare(b.departmentName || '', undefined, {
            sensitivity: 'base',
          });
          break;
        case 'location':
          comparison = (a.locationName || '').localeCompare(b.locationName || '', undefined, {
            sensitivity: 'base',
          });
          break;
        case 'employment':
          comparison = (a.employmentType || '').localeCompare(b.employmentType || '', undefined, {
            sensitivity: 'base',
          });
          break;
        case 'joinedDate':
          comparison = (a.joiningDate || '').localeCompare(b.joiningDate || '');
          break;
        case 'status':
          comparison = (a.employmentStatus || '').localeCompare(b.employmentStatus || '');
          break;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [directory.employees, sortColumn, sortDirection]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  // 1. Fetch Organization Masters for Department / Location filtering
  useEffect(() => {
    let active = true;
    fetchOrganizationMasters()
      .then((data) => active && setMasters(data))
      .catch(() => active && setMasters(null));
    return () => {
      active = false;
    };
  }, [reloadKey]);

  // 2. Fetch directory employees (paginated + filtered)
  useEffect(() => {
    let active = true;
    setDirectory((prev) => ({ ...prev, status: 'loading', error: null }));

    const effectiveStatus =
      (appliedFilters.employmentStatus as EmploymentStatus) || getTabStatus(activeStatusTab);
    const effectiveStatuses = appliedFilters.employmentStatus
      ? undefined
      : getTabStatuses(activeStatusTab);

    const timer = setTimeout(() => {
      fetchEmployees({
        search: search.trim() || undefined,
        departmentIds:
          appliedFilters.departmentIds.length > 0 ? appliedFilters.departmentIds : undefined,
        locationIds: appliedFilters.locationIds.length > 0 ? appliedFilters.locationIds : undefined,
        employmentType: (appliedFilters.employmentType as EmploymentType) || undefined,
        employmentStatus: effectiveStatus,
        employmentStatuses: effectiveStatuses,
        joiningDateFrom: appliedFilters.joiningDateFrom || undefined,
        joiningDateTo: appliedFilters.joiningDateTo || undefined,
        sortBy: sortColumn || undefined,
        sortOrder: sortColumn ? sortDirection : undefined,
        page,
        pageSize,
      })
        .then((res) => {
          if (!active) return;
          setDirectory({
            status: 'ready',
            employees: res.data,
            pagination: res.pagination,
            statusCounts: res.statusCounts ?? null,
            error: null,
          });
        })
        .catch((err: unknown) => {
          if (!active) return;
          setDirectory((prev) => ({
            ...prev,
            status: 'error',
            error: err instanceof Error ? err.message : 'Failed to load employees',
          }));
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    search,
    appliedFilters,
    activeStatusTab,
    sortColumn,
    sortDirection,
    page,
    pageSize,
    reloadKey,
  ]);

  const withPageReset =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      startTransition(() => {
        setter(value);
        setPage(1);
      });
    };

  const handleResetFilters = () => {
    setSearch('');
    setAppliedFilters(EMPTY_FILTER_STATE);
    setActiveStatusTab('all');
    setPage(1);
  };

  const appliedCount = countActiveFilters(appliedFilters);
  const hasActiveFilters = Boolean(search.trim() || appliedCount > 0 || activeStatusTab !== 'all');
  const pagination = directory.pagination;
  const totalCount = pagination ? pagination.totalItems : directory.employees.length;

  // 4. Authorized CSV Export honoring active filters and current tenant
  const handleExportCsv = async () => {
    try {
      const effectiveStatus =
        (appliedFilters.employmentStatus as EmploymentStatus) || getTabStatus(activeStatusTab);
      const effectiveStatuses = appliedFilters.employmentStatus
        ? undefined
        : getTabStatuses(activeStatusTab);

      // Export all matching records for current search and filters
      const records = await exportEmployees({
        search: search.trim() || undefined,
        departmentIds:
          appliedFilters.departmentIds.length > 0 ? appliedFilters.departmentIds : undefined,
        locationIds: appliedFilters.locationIds.length > 0 ? appliedFilters.locationIds : undefined,
        employmentType: (appliedFilters.employmentType as EmploymentType) || undefined,
        employmentStatus: effectiveStatus,
        employmentStatuses: effectiveStatuses,
        joiningDateFrom: appliedFilters.joiningDateFrom || undefined,
        joiningDateTo: appliedFilters.joiningDateTo || undefined,
        sortBy: sortColumn || undefined,
        sortOrder: sortColumn ? sortDirection : undefined,
      });

      if (records.length === 0) {
        alert('No employee records available to export.');
        return;
      }

      const headers = [
        'Employee ID',
        'Full Name',
        'Email',
        'Phone',
        'Department',
        'Designation',
        'Location',
        'Employment Type',
        'Status',
        'Joining Date',
      ];

      const csvRows = [
        headers.join(','),
        ...records.map((emp) =>
          [
            `"${emp.employeeNumber || ''}"`,
            `"${(emp.fullName || '').replace(/"/g, '""')}"`,
            `"${(emp.email || '').replace(/"/g, '""')}"`,
            `"${(emp.phone || '').replace(/"/g, '""')}"`,
            `"${(emp.departmentName || '').replace(/"/g, '""')}"`,
            `"${(emp.designationName || '').replace(/"/g, '""')}"`,
            `"${(emp.locationName || '').replace(/"/g, '""')}"`,
            `"${emp.employmentType || ''}"`,
            `"${emp.employmentStatus || ''}"`,
            `"${emp.joiningDate || ''}"`,
          ].join(','),
        ),
      ];

      const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `employees_directory_${new Date().toISOString().slice(0, 10)}.csv`,
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to export employees directory');
    }
  };

  return (
    <Page maxWidth="full" gap="md" className="employees-directory-page">
      {/* 1. Page Header */}
      <PageHeader
        title={
          <div className="bezent-wf-title-row">
            <h1 className="bezent-page-header__title">Employee Directory</h1>
            <WorkforceInfoPopover
              label="Employee Directory"
              tooltip="Manage and explore your workforce directory"
            />
          </div>
        }
      />
      <span className="sr-only" hidden>
        Manage and explore your workforce directory
      </span>

      {/* 1b. Workforce KPI Summary Strip */}
      <RequestStatStrip
        ariaLabel="Employee directory summary"
        stats={[
          {
            label: 'Total Employees',
            value: directory.statusCounts?.all ?? totalCount,
            tone: 'neutral',
            active: activeStatusTab === 'all',
            onClick: () => handleStatusTabChange('all'),
            hint: 'All employees in directory',
          },
          {
            label: 'Active',
            value: directory.statusCounts?.active ?? 0,
            tone: 'success',
            active: activeStatusTab === 'active',
            onClick: () => handleStatusTabChange('active'),
            hint: 'Confirmed active employees',
          },
          {
            label: 'Probation',
            value: directory.statusCounts?.probation ?? 0,
            tone: 'info',
            active: activeStatusTab === 'probation',
            onClick: () => handleStatusTabChange('probation'),
            hint: 'Employees currently on probation',
          },
          {
            label: 'Pending',
            value: directory.statusCounts?.pending_activation ?? 0,
            tone: 'warning',
            active: activeStatusTab === 'pending_activation',
            onClick: () => handleStatusTabChange('pending_activation'),
            hint: 'New hires pending activation',
          },
          {
            label: 'Notice',
            value: directory.statusCounts?.notice ?? 0,
            tone: 'warning',
            active: activeStatusTab === 'notice',
            onClick: () => handleStatusTabChange('notice'),
            hint: 'Employees currently serving notice period',
          },
          {
            label: 'Separated',
            value: directory.statusCounts?.inactive ?? 0,
            tone: 'danger',
            active: activeStatusTab === 'inactive',
            onClick: () => handleStatusTabChange('inactive'),
            hint: 'Terminated, resigned, or suspended employees',
          },
        ]}
      />

      {/* 2. Candidates-style Search & Action Toolbar with Status Filter Tabs */}
      <Toolbar
        left={
          <Inline align="center" gap="sm">
            {/* Compact Search Bar with Icon */}
            <div className="bezent-search-bar">
              <BezentIcon name="search" size={16} color="var(--text-secondary, #64748b)" />
              <input
                type="search"
                placeholder="Search by name, employee ID, email, department..."
                value={search}
                onChange={(e) => withPageReset(setSearch)(e.target.value)}
                className="bezent-search-bar__input"
                aria-label="Search by name, employee ID, email, department..."
              />
            </div>

            {/* Filter Toggle Button (Icon-only) */}
            <div className="bezent-filter-anchor">
              <IconButton
                label={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
                variant={appliedCount > 0 || isFilterPanelOpen ? 'solid' : 'ghost'}
                active={isFilterPanelOpen || appliedCount > 0}
                tooltipDirection="down"
                onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                aria-expanded={isFilterPanelOpen}
                aria-label={appliedCount > 0 ? `Filters (${appliedCount} active)` : 'Filters'}
                className={appliedCount > 0 ? 'bezent-btn--filters-active' : ''}
              >
                <BezentIcon name="filter" size={16} />
                {appliedCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {appliedCount}
                  </span>
                )}
              </IconButton>
            </div>

            {/* Reset Button (Icon-only) */}
            <IconButton
              label="Reset filters"
              variant="ghost"
              tooltipDirection="down"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              aria-label="Reset filters"
            >
              <BezentIcon name="reset" size={16} />
            </IconButton>

            {/* View Mode Toggle: List vs Grid */}
            <div
              className="bezent-view-toggle"
              role="group"
              aria-label="Workforce view layout switcher"
            >
              <button
                type="button"
                className={`bezent-view-toggle__btn ${viewMode === 'list' ? 'is-active' : ''}`}
                onClick={() => setViewMode('list')}
                title="List View"
                aria-label="List View"
                aria-pressed={viewMode === 'list'}
              >
                <BezentIcon name="viewList" size={18} />
              </button>
              <button
                type="button"
                className={`bezent-view-toggle__btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Grid View"
                aria-label="Grid View"
                aria-pressed={viewMode === 'grid'}
              >
                <BezentIcon name="viewGrid" size={18} />
              </button>
            </div>
          </Inline>
        }
        right={
          <Inline align="center" gap="xs">
            <span className="bezent-records-text" hidden>
              {`${totalCount} Records`}
            </span>
            {canImport && (
              <IconButton
                label="Import"
                variant="ghost"
                tooltipDirection="down"
                onClick={handleOpenImport}
              >
                <BezentIcon name="upload" size={18} />
              </IconButton>
            )}
            {canExport && (
              <IconButton
                label="Export"
                variant="ghost"
                tooltipDirection="down"
                onClick={handleExportCsv}
              >
                <BezentIcon name="download" size={18} />
              </IconButton>
            )}
            {canImport && (
              <IconButton
                label="Add Employee"
                variant="solid"
                tooltipDirection="down"
                onClick={() => navigate('/hrms/workforce/onboarding/registration?from=employees')}
              >
                <BezentIcon name="add" size={18} />
              </IconButton>
            )}
          </Inline>
        }
      />

      <EmployeeFilterPanel
        isOpen={isFilterPanelOpen}
        onClose={() => setIsFilterPanelOpen(false)}
        appliedFilters={appliedFilters}
        onApply={(newFilters) => {
          setAppliedFilters(newFilters);
          setPage(1);
        }}
        masters={masters}
      />

      {/* Active Filter Chips (rendered below toolbar without pushing down table when empty) */}
      {appliedCount > 0 && (
        <div className="bezent-active-chips-strip">
          {appliedFilters.departmentIds.map((id) => {
            const dept = masters?.departments.find((d) => d.id === id);
            return (
              <span key={id} className="bezent-active-filter-chip">
                <span>{`Department: ${dept?.name ?? id}`}</span>
                <button
                  type="button"
                  className="bezent-active-filter-chip__remove"
                  aria-label={`Remove department filter ${dept?.name ?? id}`}
                  onClick={() => {
                    setAppliedFilters((prev) => ({
                      ...prev,
                      departmentId: '',
                      departmentIds: prev.departmentIds.filter((dId) => dId !== id),
                    }));
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            );
          })}

          {appliedFilters.locationIds.map((id) => {
            const loc = masters?.locations.find((l) => l.id === id);
            return (
              <span key={id} className="bezent-active-filter-chip">
                <span>{`Location: ${loc?.name ?? id}`}</span>
                <button
                  type="button"
                  className="bezent-active-filter-chip__remove"
                  aria-label={`Remove location filter ${loc?.name ?? id}`}
                  onClick={() => {
                    setAppliedFilters((prev) => ({
                      ...prev,
                      locationId: '',
                      locationIds: prev.locationIds.filter((lId) => lId !== id),
                    }));
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </span>
            );
          })}

          {appliedFilters.employmentType && (
            <span className="bezent-active-filter-chip">
              <span>{`Employment: ${appliedFilters.employmentType.replace('_', ' ')}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                aria-label="Remove employment type filter"
                onClick={() => {
                  setAppliedFilters((prev) => ({ ...prev, employmentType: '' }));
                  setPage(1);
                }}
              >
                ×
              </button>
            </span>
          )}

          {appliedFilters.employmentStatus && (
            <span className="bezent-active-filter-chip">
              <span>{`Status: ${EMPLOYMENT_STATUS_LABELS[appliedFilters.employmentStatus as EmploymentStatus] ?? appliedFilters.employmentStatus}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                aria-label="Remove status filter"
                onClick={() => {
                  setAppliedFilters((prev) => ({ ...prev, employmentStatus: '' }));
                  setPage(1);
                }}
              >
                ×
              </button>
            </span>
          )}

          {(appliedFilters.joiningDateFrom || appliedFilters.joiningDateTo) && (
            <span className="bezent-active-filter-chip">
              <span>{`Joined: ${appliedFilters.joiningDateFrom || 'Start'} to ${appliedFilters.joiningDateTo || 'Present'}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                aria-label="Remove join date filter"
                onClick={() => {
                  setAppliedFilters((prev) => ({
                    ...prev,
                    joiningDateFrom: '',
                    joiningDateTo: '',
                  }));
                  setPage(1);
                }}
              >
                ×
              </button>
            </span>
          )}

          <button
            type="button"
            className="bezent-active-chips__clear-all"
            onClick={() => {
              setAppliedFilters(EMPTY_FILTER_STATE);
              setPage(1);
            }}
          >
            Clear all
          </button>
        </div>
      )}

      {/* 4. Employee Table / Grid Area */}
      <div className={viewMode === 'list' ? 'bezent-table-card' : undefined}>
        <EmployeeDirectoryTable
          status={directory.status}
          employees={directory.employees}
          totalCount={totalCount}
          error={directory.error}
          activeMenuId={activeActionMenuId}
          onToggleMenu={(id) => setActiveActionMenuId((prev) => (prev === id ? null : id))}
          filtered={hasActiveFilters}
          onRetry={reload}
          onOpenEmployee={(employeeId) => navigate(employeeProfilePath(employeeId))}
          onEditEmployee={(employeeId) => navigate(employeeEditPath(employeeId))}
          onClearFilters={handleResetFilters}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          onSort={handleSort}
          viewMode={viewMode}
        />
      </div>

      {/* 5. Pagination Toolbar */}
      {directory.status === 'ready' && pagination && pagination.totalItems > 0 && (
        <Toolbar
          align="center"
          left={
            <span className="bezent-pagination__info" aria-live="polite">
              {`Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(
                pagination.page * pagination.pageSize,
                pagination.totalItems,
              )} of ${pagination.totalItems} employees`}
            </span>
          }
          right={
            <Inline gap="lg" align="center">
              {/* Stepper Rows per Page Control (Single number, no dropdown) */}
              <div
                className="bezent-page-size-stepper"
                role="group"
                aria-label="Rows per page selector"
              >
                <span className="bezent-page-size-stepper__label">Rows per page:</span>
                <div className="bezent-page-size-stepper__box">
                  <button
                    type="button"
                    className="bezent-page-size-stepper__btn"
                    disabled={currentSizeIndex <= 0}
                    onClick={handlePrevPageSize}
                    title="Fewer rows per page (30, 60, 90)"
                    aria-label="Fewer rows per page"
                  >
                    −
                  </button>
                  <span className="bezent-page-size-stepper__val" aria-live="polite">
                    {pageSize}
                  </span>
                  <button
                    type="button"
                    className="bezent-page-size-stepper__btn"
                    disabled={currentSizeIndex >= PAGE_SIZE_OPTIONS.length - 1}
                    onClick={handleNextPageSize}
                    title="More rows per page (30, 60, 90)"
                    aria-label="More rows per page"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="bezent-pagination">
                <button
                  type="button"
                  className="bezent-pagination__btn"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  ‹
                </button>
                {getPaginationItems(page, pagination.totalPages).map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`ellipsis-${idx}`} className="bezent-pagination__ellipsis">
                      …
                    </span>
                  ) : (
                    <button
                      key={`page-${item}`}
                      type="button"
                      className={`bezent-pagination__btn ${item === page ? 'is-active' : ''}`}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  className="bezent-pagination__btn"
                  disabled={page >= pagination.totalPages || pagination.totalPages === 0}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Next page"
                >
                  ›
                </button>
              </div>
            </Inline>
          }
        />
      )}

      {/* Standalone Zoho-Style Bulk Employee Import Modal */}
      <EmployeeImportModal
        isOpen={isImportModalOpen}
        onClose={handleCloseImport}
        onImportSuccess={() => {
          setPage(1);
          reload();
        }}
        onNavigateHistory={() => {
          handleCloseImport();
          navigate('/hrms/workforce/employees/import/history');
        }}
      />
    </Page>
  );
}
