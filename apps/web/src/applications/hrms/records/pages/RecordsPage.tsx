import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IconButton,
  Inline,
  Page,
  PageHeader,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  fetchDocuments,
  type DocumentCategory,
  type DocumentStatus,
  type DocumentView,
  type DocumentsPagination,
  type EmployeeDocument,
} from '../../documents/api/documentsApi';
import {
  fetchOrganizationMasters,
  type OrganizationMasters,
} from '../../api/organizationMastersApi';
import { employeeEditPath, employeeProfilePath } from '../../employees/model/employeeModel';
import { CATEGORY_LABELS, STATUS_LABELS } from '../../documents/model/documentModel';
import { DocumentDetailModal } from '../../documents/components/DocumentDetail';
import { WorkforceInfoPopover } from '../../components/WorkforceInfoPopover';
import { RecordsFolderView } from '../components/RecordsFolderView';
import {
  RecordsFilterPanel,
  type RecordsFilterState,
  EMPTY_RECORDS_FILTER_STATE,
  countActiveRecordsFilters,
} from '../components/RecordsFilterPanel';
import { NewRecordModal } from '../components/NewRecordModal';

const FOLDER_FETCH_PAGE_SIZE = 100;
const FOLDER_FETCH_MAX_PAGES = 20;

type RecordsListState = {
  status: 'loading' | 'error' | 'ready';
  documents: EmployeeDocument[];
  pagination: DocumentsPagination | null;
  counts: Record<DocumentView, number> | null;
  error: string | null;
};

function getTodayIsoDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export interface RecordsPageProps {
  title?: string;
  subtitle?: string;
}

/**
 * Workforce → Records Page
 * Centralized portal to access, verify, monitor, and manage employee records,
 * compliance documents, and credentials across the organization.
 */
export function RecordsPage({
  title = 'Records',
  subtitle = 'Access and manage employee records, documents, and employment history.',
}: RecordsPageProps) {
  const navigate = useNavigate();
  const today = useMemo(() => getTodayIsoDate(), []);

  // Organization Masters
  const [masters, setMasters] = useState<OrganizationMasters | null>(null);

  // List State
  const [listState, setListState] = useState<RecordsListState>({
    status: 'loading',
    documents: [],
    pagination: null,
    counts: null,
    error: null,
  });

  // Filters, View Mode, and Category Tab State
  const [search, setSearch] = useState('');
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [filters, setFilters] = useState<RecordsFilterState>(EMPTY_RECORDS_FILTER_STATE);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Modals
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [openDocumentMode, setOpenDocumentMode] = useState<'view' | 'edit'>('view');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadDefaultEmployeeId, setUploadDefaultEmployeeId] = useState<string | null>(null);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Load Organization Masters (Departments)
  useEffect(() => {
    let active = true;
    fetchOrganizationMasters()
      .then((data) => active && setMasters(data))
      .catch(() => active && setMasters(null));
    return () => {
      active = false;
    };
  }, [reloadKey]);

  // Load Documents from API. Folder mode needs every matching document so each
  // employee's folder is complete, so it walks all pages (100 per request).
  useEffect(() => {
    let active = true;
    setListState((prev) => ({ ...prev, status: 'loading', error: null }));

    const timer = setTimeout(() => {
      const categoryParam = (filters.category as DocumentCategory) || undefined;
      const query = {
        view: filters.view,
        search: search.trim() || undefined,
        category: categoryParam,
        status: (filters.status as DocumentStatus) || undefined,
        departmentId: filters.departmentId || undefined,
      };

      const loadAllDocuments = async () => {
        const first = await fetchDocuments({ ...query, page: 1, pageSize: FOLDER_FETCH_PAGE_SIZE });
        let documents = first.data;
        const lastPage = Math.min(first.pagination.totalPages, FOLDER_FETCH_MAX_PAGES);
        for (let p = 2; p <= lastPage; p++) {
          const next = await fetchDocuments({
            ...query,
            page: p,
            pageSize: FOLDER_FETCH_PAGE_SIZE,
          });
          documents = documents.concat(next.data);
        }
        return { ...first, data: documents };
      };

      loadAllDocuments()
        .then((docRes) => {
          if (!active) return;
          setListState({
            status: 'ready',
            documents: docRes.data || [],
            pagination: docRes.pagination || null,
            counts: docRes.counts || null,
            error: null,
          });
        })
        .catch((err) => {
          if (!active) return;
          setListState({
            status: 'error',
            documents: [],
            pagination: null,
            counts: null,
            error: err instanceof Error ? err.message : 'Failed to load employee records',
          });
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filters, search, reloadKey]);

  // Export to CSV
  const handleExport = useCallback(() => {
    const docs = listState.documents;
    if (docs.length === 0) return;
    const headers = [
      'Record Name',
      'Employee Name',
      'Employee ID',
      'Category',
      'Department',
      'Uploaded Date',
      'Expiry Date',
      'Verification Status',
    ];
    const rows = docs.map((r) => [
      `"${r.documentName.replace(/"/g, '""')}"`,
      `"${r.employeeName.replace(/"/g, '""')}"`,
      `"${r.employeeNumber}"`,
      `"${CATEGORY_LABELS[r.category] ?? r.category}"`,
      `"${(r.departmentName ?? '').replace(/"/g, '""')}"`,
      `"${r.createdAt.slice(0, 10)}"`,
      `"${r.expiryDate ?? ''}"`,
      `"${STATUS_LABELS[r.status] ?? r.status}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `employee_records_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [listState.documents, today]);

  const activeFiltersCount = useMemo(() => countActiveRecordsFilters(filters), [filters]);

  const isFiltered = Boolean(
    search.trim() ||
    filters.category ||
    filters.status ||
    (filters.view && filters.view !== 'all') ||
    filters.departmentId,
  );

  const handleClearAllFilters = () => {
    setSearch('');
    setFilters(EMPTY_RECORDS_FILTER_STATE);
  };

  return (
    <Page maxWidth="full" gap="md" className="bezent-page">
      {/* 1. Page Header (Clean title with Info Popover) */}
      <PageHeader
        title={
          <div className="bezent-wf-title-row">
            <h1 className="bezent-page-header__title">{title}</h1>
            <WorkforceInfoPopover label={title} tooltip={subtitle} />
          </div>
        }
      />
      <span className="sr-only" hidden>
        {subtitle}
      </span>

      {/* 2. Compact Search & Action Toolbar */}
      <Toolbar
        left={
          <Inline align="center" gap="sm">
            {/* Compact Search Bar with Embedded Icon */}
            <div className="bezent-search-bar">
              <BezentIcon name="search" size={16} color="var(--text-secondary, #64748b)" />
              <input
                type="search"
                placeholder="Search employee name, ID, or document..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
                className="bezent-search-bar__input"
                aria-label="Search employee name, ID, or document..."
              />
            </div>

            {/* Filter Toggle Button (Icon-only) */}
            <div className="bezent-filter-anchor">
              <IconButton
                label={
                  activeFiltersCount > 0 ? `Filters (${activeFiltersCount} active)` : 'Filters'
                }
                variant={activeFiltersCount > 0 || isFilterPanelOpen ? 'solid' : 'ghost'}
                active={isFilterPanelOpen || activeFiltersCount > 0}
                tooltipDirection="down"
                onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                aria-expanded={isFilterPanelOpen}
                aria-label={
                  activeFiltersCount > 0 ? `Filters (${activeFiltersCount} active)` : 'Filters'
                }
                className={activeFiltersCount > 0 ? 'bezent-btn--filters-active' : ''}
              >
                <BezentIcon name="filter" size={16} />
                {activeFiltersCount > 0 && (
                  <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
                    {activeFiltersCount}
                  </span>
                )}
              </IconButton>
            </div>

            {/* Reset Button (Icon-only) */}
            <IconButton
              label="Reset filters"
              variant="ghost"
              tooltipDirection="down"
              onClick={handleClearAllFilters}
              disabled={!isFiltered}
              aria-label="Reset filters"
            >
              <BezentIcon name="reset" size={16} />
            </IconButton>

            {/* Export Button (Icon-only) */}
            <IconButton
              label="Export"
              variant="ghost"
              tooltipDirection="down"
              onClick={handleExport}
              disabled={listState.documents.length === 0}
              aria-label="Export records"
            >
              <BezentIcon name="download" size={18} />
            </IconButton>

            {/* Upload Record Button (Icon-only) */}
            <IconButton
              label="Upload Record"
              variant="solid"
              tooltipDirection="down"
              onClick={() => {
                setUploadDefaultEmployeeId(openFolderId);
                setIsUploadModalOpen(true);
              }}
              aria-label="Upload Record"
            >
              <BezentIcon name="add" size={18} />
            </IconButton>
          </Inline>
        }
      />

      <RecordsFilterPanel
        isOpen={isFilterPanelOpen}
        onClose={() => setIsFilterPanelOpen(false)}
        appliedFilters={filters}
        onApply={(nextFilters) => {
          setFilters(nextFilters);
        }}
        masters={masters}
      />

      {/* 4. Active Filter Chips */}
      {isFiltered && (
        <div className="bezent-active-chips-strip" role="region" aria-label="Active filters">
          {search.trim() && (
            <span className="bezent-active-filter-chip">
              <span>{`Search: "${search.trim()}"`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                onClick={() => {
                  setSearch('');
                }}
                aria-label="Remove search filter"
              >
                ×
              </button>
            </span>
          )}

          {filters.category && (
            <span className="bezent-active-filter-chip">
              <span>{`Category: ${CATEGORY_LABELS[filters.category] ?? filters.category}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                onClick={() => {
                  setFilters((prev) => ({ ...prev, category: '' }));
                }}
                aria-label="Remove category filter"
              >
                ×
              </button>
            </span>
          )}

          {filters.status && (
            <span className="bezent-active-filter-chip">
              <span>{`Status: ${STATUS_LABELS[filters.status] ?? filters.status}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                onClick={() => {
                  setFilters((prev) => ({ ...prev, status: '' }));
                }}
                aria-label="Remove status filter"
              >
                ×
              </button>
            </span>
          )}

          {filters.departmentId && (
            <span className="bezent-active-filter-chip">
              <span>{`Department: ${masters?.departments.find((d) => d.id === filters.departmentId)?.name ?? filters.departmentId}`}</span>
              <button
                type="button"
                className="bezent-active-filter-chip__remove"
                onClick={() => {
                  setFilters((prev) => ({ ...prev, departmentId: '' }));
                }}
                aria-label="Remove department filter"
              >
                ×
              </button>
            </span>
          )}

          <button
            type="button"
            className="bezent-active-chips__clear-all"
            onClick={handleClearAllFilters}
          >
            Clear all
          </button>
        </div>
      )}

      {/* 5. Employee folders: one per employee, ordered by employee ID */}
      <RecordsFolderView
        status={listState.status}
        documents={listState.documents}
        error={listState.error}
        filtered={isFiltered}
        openFolderId={openFolderId}
        onOpenFolder={setOpenFolderId}
        onRetry={reload}
        onView={(docId) => {
          setOpenDocumentMode('view');
          setOpenDocumentId(docId);
        }}
        onEdit={(docId) => {
          setOpenDocumentMode('edit');
          setOpenDocumentId(docId);
        }}
        onAddForEmployee={(empId) => {
          setUploadDefaultEmployeeId(empId);
          setIsUploadModalOpen(true);
        }}
        onOpenEmployee={(empId) => navigate(employeeProfilePath(empId))}
        onEditEmployee={(empId) => navigate(employeeEditPath(empId))}
      />

      {/* Document Detail Modal */}
      {openDocumentId && (
        <DocumentDetailModal
          documentId={openDocumentId}
          initialMode={openDocumentMode}
          onUpdated={reload}
          onClose={() => {
            setOpenDocumentId(null);
            reload();
          }}
        />
      )}

      {/* New Record Modal */}
      <NewRecordModal
        isOpen={isUploadModalOpen}
        defaultEmployeeId={uploadDefaultEmployeeId}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={() => {
          setIsUploadModalOpen(false);
          reload();
        }}
      />
    </Page>
  );
}
