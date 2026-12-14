import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { ConsentStatus, TalentProfile, TalentStatus } from '../types/talentPool';

export type TalentSortField =
  | 'talentNumber'
  | 'fullName'
  | 'currentTitle'
  | 'currentCompany'
  | 'source'
  | 'consentStatus'
  | 'status';

export type TalentSortDirection = 'asc' | 'desc';

export interface TalentTableProps {
  talent: TalentProfile[];
  loading?: boolean;
  onSelectTalent: (profile: TalentProfile) => void;
  onReEngage: (profile: TalentProfile) => void;
}

export function formatConsentBadge(status: ConsentStatus, expiryDate: string) {
  switch (status) {
    case 'active_consent':
      return (
        <Badge variant="success" size="sm">
          Active (till {expiryDate.slice(0, 7)})
        </Badge>
      );
    case 'consent_expiring_soon':
      return (
        <Badge variant="warning" size="sm">
          Expires {expiryDate}
        </Badge>
      );
    case 'consent_expired':
      return (
        <Badge variant="danger" size="sm">
          Consent Expired
        </Badge>
      );
    case 'revoked':
      return (
        <Badge variant="danger" size="sm">
          Consent Revoked
        </Badge>
      );
    default:
      return (
        <Badge variant="neutral" size="sm">
          {status}
        </Badge>
      );
  }
}

export function formatTalentStatusPill(status: TalentStatus) {
  switch (status) {
    case 'available':
      return (
        <Badge variant="success" showDot>
          Available
        </Badge>
      );
    case 'passive':
      return (
        <Badge variant="neutral" showDot>
          Passive
        </Badge>
      );
    case 're_engaged':
      return (
        <Badge variant="info" showDot>
          In Pipeline
        </Badge>
      );
    case 'do_not_contact':
      return (
        <Badge variant="danger" showDot>
          DNC
        </Badge>
      );
    default:
      return (
        <Badge variant="neutral" showDot>
          {status}
        </Badge>
      );
  }
}

const SORTABLE_COLUMNS: Array<{ field: TalentSortField; label: string }> = [
  { field: 'talentNumber', label: 'Talent ID' },
  { field: 'fullName', label: 'Name' },
  { field: 'currentTitle', label: 'Current Role' },
  { field: 'currentCompany', label: 'Company' },
  { field: 'source', label: 'Highlight' },
  { field: 'consentStatus', label: 'Consent' },
  { field: 'status', label: 'Status' },
];

export function TalentTable({
  talent,
  loading = false,
  onSelectTalent,
  onReEngage,
}: TalentTableProps) {
  const [sortField, setSortField] = useState<TalentSortField>('talentNumber');
  const [sortDirection, setSortDirection] = useState<TalentSortDirection>('asc');

  const handleSort = (field: TalentSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedTalent = useMemo(() => {
    const list = [...talent];
    list.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'talentNumber':
          comparison = (a.talentNumber || '').localeCompare(b.talentNumber || '', undefined, {
            numeric: true,
          });
          break;
        case 'fullName':
          comparison = (a.fullName || '').localeCompare(b.fullName || '');
          break;
        case 'currentTitle':
          comparison = (a.currentTitle || '').localeCompare(b.currentTitle || '');
          break;
        case 'currentCompany':
          comparison = (a.currentCompany || '').localeCompare(b.currentCompany || '');
          break;
        case 'source':
          comparison = (a.source || '').localeCompare(b.source || '');
          break;
        case 'consentStatus':
          comparison = (a.consentStatus || '').localeCompare(b.consentStatus || '');
          break;
        case 'status':
          comparison = (a.status || '').localeCompare(b.status || '');
          break;
        default:
          comparison = 0;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
    return list;
  }, [talent, sortField, sortDirection]);

  return (
    <Card>
      <Table hoverable>
        <TableHead>
          <TableRow>
            {SORTABLE_COLUMNS.map(({ field, label }) => {
              const isActive = sortField === field;
              return (
                <TableHeaderCell
                  key={field}
                  aria-sort={
                    isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    className={`bezent-table-th-sortable ${
                      isActive ? 'bezent-table-th-sortable--active' : ''
                    }`}
                    onClick={() => handleSort(field)}
                    aria-label={`Sort by ${label} ${
                      isActive && sortDirection === 'asc' ? 'descending' : 'ascending'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`bezent-table-sort-arrow ${
                        isActive ? 'bezent-table-sort-arrow--active' : ''
                      }`}
                      aria-hidden="true"
                    >
                      {isActive ? (sortDirection === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </button>
                </TableHeaderCell>
              );
            })}
            <TableHeaderCell align="right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        {loading ? (
          <TableSkeleton rows={8} columns={8} label="Loading talent pool…" />
        ) : sortedTalent.length === 0 ? (
          <TableBody>
            <TableRow>
              <TableCell colSpan={8}>
                <EmptyState
                  title="No Talent Profiles Found"
                  description="No talent records match your current filters or tag selections."
                  variant="recruitment"
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <TableBody>
            {sortedTalent.map((profile) => (
              <TableRow
                key={profile.id}
                onClick={() => onSelectTalent(profile)}
                className="bezent-hiring-clickable"
              >
                {/* 1. Talent ID */}
                <TableCell>
                  <span className="bezent-table-meta-dim font-mono">#{profile.talentNumber}</span>
                </TableCell>

                {/* 2. Name */}
                <TableCell>
                  <span className="bezent-table-meta-title">{profile.fullName}</span>
                </TableCell>

                {/* 3. Current Role */}
                <TableCell>
                  <span className="bezent-table-meta-title">{profile.currentTitle}</span>
                </TableCell>

                {/* 4. Company */}
                <TableCell>
                  <span className="bezent-table-meta-title">{profile.currentCompany}</span>
                </TableCell>

                {/* 5. Highlight / Tag */}
                <TableCell>
                  {profile.source === 'silver_medalist' ? (
                    <Badge variant="info" size="sm">
                      ★ Silver Medalist
                    </Badge>
                  ) : profile.tags[0] ? (
                    <Badge variant="neutral" size="sm">
                      {profile.tags[0]}
                    </Badge>
                  ) : (
                    <span className="bezent-table-meta-dim">—</span>
                  )}
                </TableCell>

                {/* 6. Consent */}
                <TableCell>
                  {formatConsentBadge(profile.consentStatus, profile.consentExpiryDate)}
                </TableCell>

                {/* 7. Status */}
                <TableCell>{formatTalentStatusPill(profile.status)}</TableCell>

                {/* 8. Actions */}
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <Inline align="center" gap="xs" justify="end">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReEngage(profile);
                      }}
                    >
                      Re-Engage
                    </Button>
                    <button
                      type="button"
                      className="bezent-table-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTalent(profile);
                      }}
                      title="View Details"
                      aria-label="View Details"
                    >
                      <BezentIcon name="view" size={16} />
                    </button>
                  </Inline>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        )}
      </Table>
    </Card>
  );
}
