import React, { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Inline,
  Input,
  Modal,
  Stack,
  Switch,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Toolbar,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type {
  WorkforceEmploymentType,
  CreateEmploymentTypeDto,
} from '../types/workforceSettings.types';
import { createEmploymentType, deleteEmploymentType } from '../api/workforceSettingsApi';

export interface EmploymentTypesTabProps {
  initialEmploymentTypes: WorkforceEmploymentType[];
  onReload: () => void;
}

/** Employment Types master (full-time, part-time, contract, intern, ...). */
export function EmploymentTypesTab({ initialEmploymentTypes, onReload }: EmploymentTypesTabProps) {
  const [showAddTypeModal, setShowAddTypeModal] = useState(false);
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeHours, setNewTypeHours] = useState('40.0');
  const [newTypeNoticeDays, setNewTypeNoticeDays] = useState('60');
  const [newTypeBenefits, setNewTypeBenefits] = useState(true);
  const [savingType, setSavingType] = useState(false);
  const [typeModalError, setTypeModalError] = useState<string | null>(null);

  const handleCreateEmploymentType = async () => {
    try {
      setSavingType(true);
      setTypeModalError(null);
      const dto: CreateEmploymentTypeDto = {
        code: newTypeCode.trim().toUpperCase(),
        name: newTypeName.trim(),
        workHoursPerWeek: parseFloat(newTypeHours) || 40.0,
        defaultNoticeDays: parseInt(newTypeNoticeDays, 10) || 60,
        isBenefitsEligible: newTypeBenefits,
        isActive: true,
      };
      await createEmploymentType(dto);
      setShowAddTypeModal(false);
      setNewTypeCode('');
      setNewTypeName('');
      onReload();
    } catch (err) {
      setTypeModalError(err instanceof Error ? err.message : 'Failed to create employment type');
    } finally {
      setSavingType(false);
    }
  };

  const handleDeleteEmploymentType = async (id: string, code: string) => {
    if (!window.confirm(`Are you sure you want to delete employment type "${code}"?`)) return;
    try {
      await deleteEmploymentType(id);
      onReload();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete employment type');
    }
  };

  return (
    <Card variant="default" padding="md">
      <Stack gap="sm">
        <CardHeader>
          <Toolbar
            left={<h2 className="bezent-att-trends-title">Employment Types</h2>}
            right={
              <Button
                variant="primary"
                size="sm"
                className="bezent-settings-add-btn"
                aria-label="Add Employment Type"
                title="Add Employment Type"
                onClick={() => setShowAddTypeModal(true)}
              >
                <BezentIcon name="add" size={16} />
              </Button>
            }
          />
        </CardHeader>

        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Code</TableHeaderCell>
              <TableHeaderCell>Name</TableHeaderCell>
              <TableHeaderCell>Weekly Hours</TableHeaderCell>
              <TableHeaderCell>Notice Period</TableHeaderCell>
              <TableHeaderCell>Benefits Eligible</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell align="right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {initialEmploymentTypes.map((et) => (
              <TableRow key={et.id}>
                <TableCell>
                  <strong>{et.code}</strong>
                </TableCell>
                <TableCell>{et.name}</TableCell>
                <TableCell>{et.workHoursPerWeek} hrs</TableCell>
                <TableCell>{et.defaultNoticeDays} days</TableCell>
                <TableCell>
                  {et.isBenefitsEligible ? (
                    <Badge variant="success">Eligible</Badge>
                  ) : (
                    <Badge variant="neutral">Ineligible</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {et.isActive ? (
                    <Badge variant="success">Active</Badge>
                  ) : (
                    <Badge variant="neutral">Inactive</Badge>
                  )}
                </TableCell>
                <TableCell align="right">
                  <Inline gap="xs" justify="end">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="bezent-settings-row-action-btn bezent-settings-row-action-btn--danger"
                      aria-label={`Delete ${et.name}`}
                      title="Delete Employment Type"
                      onClick={() => handleDeleteEmploymentType(et.id, et.code)}
                    >
                      <BezentIcon name="trash" size={14} />
                      <span className="bezent-sr-only">Delete</span>
                    </Button>
                  </Inline>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Stack>

      {showAddTypeModal && (
        <Modal
          isOpen={showAddTypeModal}
          onClose={() => setShowAddTypeModal(false)}
          title="Add Employment Type"
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setShowAddTypeModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateEmploymentType}
                disabled={savingType || !newTypeCode.trim() || !newTypeName.trim()}
              >
                {savingType ? 'Creating...' : 'Create Type'}
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            {typeModalError && <Alert variant="error">{typeModalError}</Alert>}
            <Input
              label="Type Code (e.g. FT, PT, CT)"
              value={newTypeCode}
              onChange={(e) => setNewTypeCode(e.target.value)}
              placeholder="2-4 uppercase characters"
            />
            <Input
              label="Display Name"
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="e.g. Full Time Regular, Contract"
            />
            <Input
              label="Standard Work Hours / Week"
              type="number"
              value={newTypeHours}
              onChange={(e) => setNewTypeHours(e.target.value)}
            />
            <Input
              label="Default Notice Period (Days)"
              type="number"
              value={newTypeNoticeDays}
              onChange={(e) => setNewTypeNoticeDays(e.target.value)}
            />
            <Switch
              label="Benefits Eligible (Accrue leaves & healthcare coverage)"
              checked={newTypeBenefits}
              onChange={(e) => setNewTypeBenefits(e.target.checked)}
            />
          </Stack>
        </Modal>
      )}
    </Card>
  );
}

export default EmploymentTypesTab;
