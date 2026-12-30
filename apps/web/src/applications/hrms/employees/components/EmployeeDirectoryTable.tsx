import {
  Alert,
  Avatar,
  Button,
  Card,
  CardBody,
  CountryFlag,
  EmptyState,
  Grid,
  IconButton,
  Inline,
  LoadingState,
  Stack,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { EmployeeRecord } from '../api/employeesApi';
import {
  employmentTypeLabel,
  formatDate,
  getAvatarColor,
  getInitials,
  resolveCountryCode,
} from '../model/employeeModel';

export type SortColumn =
  'employee' | 'department' | 'location' | 'employment' | 'joinedDate' | 'status';
export type SortDirection = 'asc' | 'desc';

export interface EmployeeDirectoryTableProps {
  status: 'loading' | 'error' | 'ready';
  employees: EmployeeRecord[];
  /** Total count of employees across pagination (displayed in table header) */
  totalCount?: number;
  error?: string | null;
  /** Optional active action menu ID */
  activeMenuId?: string | null;
  onToggleMenu?: (employeeId: string) => void;
  /** True when search/filters narrowed the list — changes the empty-state copy. */
  filtered?: boolean;
  onRetry: () => void;
  onOpenEmployee: (employeeId: string) => void;
  /** Optional callback to edit employee details */
  onEditEmployee?: (employeeId: string) => void;
  /** Callback to clear active filters when empty results are shown */
  onClearFilters?: () => void;
  /** Currently active sort column */
  sortColumn?: SortColumn | null;
  /** Currently active sort direction */
  sortDirection?: SortDirection;
  /** Callback when a sortable column header is clicked */
  onSort?: (column: SortColumn) => void;
  /** Layout mode: list table or 3D cards grid (matches Candidates directory) */
  viewMode?: 'list' | 'grid';
}

/** Canonical Employee Directory table. */
export function EmployeeDirectoryTable({
  status,
  employees,
  totalCount,
  error,
  activeMenuId = null,
  onToggleMenu,
  filtered,
  onRetry,
  onOpenEmployee,
  onEditEmployee,
  onClearFilters,
  sortColumn = null,
  sortDirection = 'asc',
  onSort,
  viewMode = 'list',
}: EmployeeDirectoryTableProps) {
  const toggleMenu = (id: string) => {
    onToggleMenu?.(id);
  };

  const renderSortHeader = (column: SortColumn, label: string, className?: string) => {
    const isActive = sortColumn === column;
    const arrow = isActive ? (sortDirection === 'asc' ? '↑' : '↓') : '↑';
    const ariaSort = isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';

    return (
      <TableHeaderCell aria-sort={ariaSort} className={className}>
        {onSort ? (
          <button
            type="button"
            className={`bezent-table-th-sortable ${isActive ? 'bezent-table-th-sortable--active' : ''}`}
            onClick={() => onSort(column)}
            aria-label={`Sort by ${label} ${isActive && sortDirection === 'asc' ? 'descending' : 'ascending'}`}
          >
            <span>{label}</span>
            <span
              className={`bezent-table-sort-arrow ${isActive ? 'bezent-table-sort-arrow--active' : ''}`}
              aria-hidden="true"
            >
              {arrow}
            </span>
          </button>
        ) : (
          <span className="bezent-table-th-sortable">
            <span>{label}</span>
          </span>
        )}
      </TableHeaderCell>
    );
  };

  if (status === 'loading') {
    return (
      <Table compact hoverable className="bezent-wf-directory-table" aria-label="Employees">
        <TableHead>
          <TableRow>
            <TableHeaderCell className="bezent-wf-col--employee">Employee</TableHeaderCell>
            <TableHeaderCell>Department</TableHeaderCell>
            <TableHeaderCell>Manager</TableHeaderCell>
            <TableHeaderCell>Location</TableHeaderCell>
            <TableHeaderCell>Phone</TableHeaderCell>
            <TableHeaderCell>Type</TableHeaderCell>
            <TableHeaderCell>Joined</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableSkeleton rows={8} columns={9} label="Loading employees…" />
      </Table>
    );
  }

  if (status === 'error') {
    return (
      <Stack gap="sm" align="start">
        <Alert variant="error" title="Employees could not be loaded">
          {error ?? 'An unexpected error occurred.'}
        </Alert>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </Stack>
    );
  }

  if (employees.length === 0) {
    return (
      <EmptyState
        size="compact"
        variant="employees"
        title={filtered ? 'No matching employees' : 'No employees yet'}
        description={
          filtered
            ? 'No employees match the current search or filters. Try clearing them.'
            : 'Employee records will appear here once people join your organization.'
        }
        primaryAction={
          filtered && onClearFilters
            ? {
                label: 'Clear filters',
                onClick: onClearFilters,
              }
            : undefined
        }
      />
    );
  }

  // Grid View layout matching Recruitment Candidates directory
  if (viewMode === 'grid') {
    return (
      <Grid columns={3} gap="md" aria-label="Employees Grid View">
        {employees.map((employee, _index) => {
          const isMenuOpen = activeMenuId === employee.id;
          const avatarColor = getAvatarColor(employee.id || employee.employeeNumber);
          const initials = getInitials(employee.fullName);

          return (
            <Card
              key={employee.id}
              variant="default"
              padding="md"
              hoverable
              onClick={() => onOpenEmployee(employee.id)}
            >
              <CardBody>
                <Stack gap="sm">
                  {/* Top: Avatar + Name & ID + Context Action */}
                  <Inline justify="between" align="start">
                    <Inline align="center" gap="sm">
                      <Avatar
                        initials={initials}
                        size="md"
                        color={avatarColor}
                        alt={employee.fullName}
                      />
                      <Stack gap="none">
                        <button
                          type="button"
                          className="bezent-table-meta-title"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEmployee(employee.id);
                          }}
                          aria-label={`Open profile of ${employee.fullName}`}
                        >
                          {employee.fullName}
                        </button>
                        <span className="bezent-table-meta-subtitle font-mono">
                          {employee.employeeNumber}
                        </span>
                      </Stack>
                    </Inline>
                    <div className="bezent-table-row-actions">
                      <IconButton
                        label="View Profile"
                        variant="ghost"
                        tooltipDirection="left"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEmployee(employee.id);
                        }}
                        aria-label={`View profile of ${employee.fullName}`}
                      >
                        <BezentIcon name="eye" size={16} />
                      </IconButton>
                      {onEditEmployee && (
                        <IconButton
                          label="Edit Employee"
                          variant="ghost"
                          tooltipDirection="left"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditEmployee(employee.id);
                          }}
                          aria-label={`Edit ${employee.fullName}`}
                        >
                          <BezentIcon name="edit" size={16} />
                        </IconButton>
                      )}
                    </div>
                  </Inline>

                  {/* Middle: Designation & Department */}
                  <Stack gap="none">
                    <span className="bezent-table-meta-title">
                      {employee.designationName || 'Team Member'}
                    </span>
                    <span className="bezent-table-meta-subtitle">
                      {employee.departmentName || '—'}
                    </span>
                  </Stack>

                  {/* Location & Employment Type */}
                  <Inline justify="between" align="center">
                    <Inline align="center" gap="xs">
                      {resolveCountryCode(employee.locationCountry) && (
                        <CountryFlag
                          countryCode={resolveCountryCode(employee.locationCountry)!}
                          size="sm"
                        />
                      )}
                      <span className="bezent-table-meta-subtitle">
                        {employee.locationName || '—'}
                      </span>
                    </Inline>
                    <span className="bezent-table-meta-title">
                      {employmentTypeLabel(employee.employmentType)}
                    </span>
                  </Inline>

                  {/* Footer: Status Badge + Joined Date */}
                  <Inline justify="between" align="center">
                    <StatusBadge status={employee.employmentStatus} size="sm" showDot />
                    <span className="bezent-table-meta-dim">
                      {formatDate(employee.joiningDate)}
                    </span>
                  </Inline>
                </Stack>
              </CardBody>
            </Card>
          );
        })}
      </Grid>
    );
  }

  return (
    <Table compact hoverable className="bezent-wf-directory-table" aria-label="Employees">
      <TableHead>
        <TableRow>
          {renderSortHeader(
            'employee',
            totalCount !== undefined ? `Employee (${totalCount})` : 'Employee',
            'bezent-wf-col--employee',
          )}
          {renderSortHeader('department', 'Department')}
          <TableHeaderCell>Manager</TableHeaderCell>
          {renderSortHeader('location', 'Location')}
          <TableHeaderCell>Phone</TableHeaderCell>
          {renderSortHeader('employment', 'Type')}
          {renderSortHeader('joinedDate', 'Joined')}
          {renderSortHeader('status', 'Status')}
          <TableHeaderCell className="bezent-table-col--actions">Actions</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {employees.map((employee, _index) => {
          const isMenuOpen = activeMenuId === employee.id;
          const avatarColor = getAvatarColor(employee.id || employee.employeeNumber);
          const isNearBottom = _index >= employees.length - 2 && employees.length > 2;

          return (
            <TableRow key={employee.id} className={isMenuOpen ? 'is-menu-open' : ''}>
              {/* Employee avatar + name + ID & designation */}
              <TableCell className="bezent-wf-col--employee">
                <div className="bezent-table-cell--avatar-meta">
                  <Avatar
                    initials={getInitials(employee.fullName)}
                    color={avatarColor}
                    size="sm"
                    alt={employee.fullName}
                  />
                  <div className="bezent-table-meta-group">
                    <button
                      type="button"
                      className="bezent-table-meta-title"
                      onClick={() => onOpenEmployee(employee.id)}
                      aria-label={`Open profile of ${employee.fullName}`}
                    >
                      {employee.fullName}
                    </button>
                    <span className="bezent-table-meta-subtitle">
                      <button
                        type="button"
                        className="bezent-wf-inline-id-btn"
                        onClick={() => onOpenEmployee(employee.id)}
                        aria-label={`Open profile of employee ${employee.employeeNumber}`}
                      >
                        {employee.employeeNumber}
                      </button>
                      {employee.designationName ? ` • ${employee.designationName}` : ''}
                    </span>
                  </div>
                </div>
              </TableCell>

              {/* Department */}
              <TableCell>{employee.departmentName ?? '—'}</TableCell>

              {/* Reporting Manager */}
              <TableCell>
                {employee.reportingManagerName ? (
                  employee.reportingManagerId ? (
                    <button
                      type="button"
                      className="bezent-wf-inline-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEmployee(employee.reportingManagerId!);
                      }}
                      aria-label={`Open profile of manager ${employee.reportingManagerName}`}
                    >
                      {employee.reportingManagerName}
                    </button>
                  ) : (
                    employee.reportingManagerName
                  )
                ) : (
                  '—'
                )}
              </TableCell>

              {/* Work Location */}
              <TableCell>{employee.locationName ?? '—'}</TableCell>

              {/* Phone */}
              <TableCell className="bezent-table-cell--nowrap">{employee.phone || '—'}</TableCell>

              {/* Employment Type */}
              <TableCell>{employmentTypeLabel(employee.employmentType)}</TableCell>

              {/* Joined Date */}
              <TableCell>{formatDate(employee.joiningDate)}</TableCell>

              {/* Status Pill with dot */}
              <TableCell>
                <StatusBadge status={employee.employmentStatus} size="sm" />
              </TableCell>

              {/* Actions */}
              <TableCell className="bezent-table-col--actions">
                <div className="bezent-table-row-actions bezent-wf-row-actions">
                  <IconButton
                    label="View Profile"
                    variant="ghost"
                    tooltipDirection="left"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenEmployee(employee.id);
                    }}
                    aria-label={`View profile of ${employee.fullName}`}
                  >
                    <BezentIcon name="eye" size={16} />
                  </IconButton>
                  {onEditEmployee && (
                    <IconButton
                      label="Edit Employee"
                      variant="ghost"
                      tooltipDirection="left"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditEmployee(employee.id);
                      }}
                      aria-label={`Edit ${employee.fullName}`}
                    >
                      <BezentIcon name="edit" size={16} />
                    </IconButton>
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
