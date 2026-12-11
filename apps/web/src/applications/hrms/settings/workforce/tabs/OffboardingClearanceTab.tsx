import React, { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Divider,
  EmptyState,
  FormGrid,
  Grid,
  Inline,
  Input,
  Modal,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Textarea,
  Toolbar,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import { useToast } from '../../../../../platform/toast';
import type {
  WorkforceOffboardingPolicy,
  WorkforceClearanceChecklistTemplate,
  CreateClearanceTemplateDto,
} from '../types/workforceSettings.types';
import {
  updateOffboardingPolicy,
  createClearanceTemplate,
  deleteClearanceTemplate,
} from '../api/workforceSettingsApi';

export interface OffboardingClearanceTabProps {
  initialPolicy: WorkforceOffboardingPolicy;
  initialClearanceTemplates: WorkforceClearanceChecklistTemplate[];
  onReload: () => void;
}

export function OffboardingClearanceTab({
  initialPolicy,
  initialClearanceTemplates,
  onReload,
}: OffboardingClearanceTabProps) {
  const [probationNoticeDays, setProbationNoticeDays] = useState(initialPolicy.probationNoticeDays);
  const [confirmedNoticeDays, setConfirmedNoticeDays] = useState(initialPolicy.confirmedNoticeDays);
  const [leadershipNoticeDays, setLeadershipNoticeDays] = useState(
    initialPolicy.leadershipNoticeDays,
  );
  const [allowNoticeBuyout, setAllowNoticeBuyout] = useState(initialPolicy.allowNoticeBuyout);
  const [allowLeaveOffset, setAllowLeaveOffset] = useState(initialPolicy.allowLeaveOffset);
  const [resignationWithdrawalWindowDays, setResignationWithdrawalWindowDays] = useState(
    initialPolicy.resignationWithdrawalWindowDays,
  );

  const toast = useToast();
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [deptFilter, setDeptFilter] = useState<'all' | 'it' | 'admin' | 'finance' | 'hr'>('all');
  const [taskSearch, setTaskSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newItemDept, setNewItemDept] = useState<'it' | 'admin' | 'finance' | 'hr'>('it');
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemMandatory, setNewItemMandatory] = useState(true);
  const [newItemOrder, setNewItemOrder] = useState('1');
  const [savingItem, setSavingItem] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);

  const handleResetPolicy = () => {
    setProbationNoticeDays(initialPolicy.probationNoticeDays);
    setConfirmedNoticeDays(initialPolicy.confirmedNoticeDays);
    setLeadershipNoticeDays(initialPolicy.leadershipNoticeDays);
    setAllowNoticeBuyout(initialPolicy.allowNoticeBuyout);
    setAllowLeaveOffset(initialPolicy.allowLeaveOffset);
    setResignationWithdrawalWindowDays(initialPolicy.resignationWithdrawalWindowDays);
  };

  const handleSavePolicy = async () => {
    try {
      setSavingPolicy(true);
      await updateOffboardingPolicy({
        probationNoticeDays,
        confirmedNoticeDays,
        leadershipNoticeDays,
        allowNoticeBuyout,
        allowLeaveOffset,
        resignationWithdrawalWindowDays,
      });
      toast.success('Offboarding & notice policy updated successfully.');
      onReload();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save offboarding policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateClearanceItem = async () => {
    try {
      setSavingItem(true);
      setItemError(null);
      const dto: CreateClearanceTemplateDto = {
        department: newItemDept,
        itemTitle: newItemTitle.trim(),
        description: newItemDesc.trim() ? newItemDesc.trim() : null,
        isMandatory: newItemMandatory,
        displayOrder: parseInt(newItemOrder, 10) || 1,
      };
      await createClearanceTemplate(dto);
      setShowAddModal(false);
      setNewItemTitle('');
      setNewItemDesc('');
      onReload();
    } catch (err) {
      setItemError(err instanceof Error ? err.message : 'Failed to create checklist item');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteClearanceItem = async (id: string, title: string) => {
    if (!window.confirm(`Are you sure you want to remove clearance item "${title}"?`)) return;
    try {
      await deleteClearanceTemplate(id);
      onReload();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to delete clearance item');
    }
  };

  const filteredTemplates = useMemo(() => {
    const byDept =
      deptFilter === 'all'
        ? initialClearanceTemplates
        : initialClearanceTemplates.filter((t) => t.department === deptFilter);
    const q = taskSearch.trim().toLowerCase();
    if (!q) return byDept;
    return byDept.filter(
      (t) =>
        t.itemTitle.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q),
    );
  }, [initialClearanceTemplates, deptFilter, taskSearch]);

  const mandatoryCount = initialClearanceTemplates.filter((t) => t.isMandatory).length;
  const maxNotice = Math.max(1, probationNoticeDays, confirmedNoticeDays, leadershipNoticeDays);

  const deptTabs = [
    { id: 'all', label: `All Departments (${initialClearanceTemplates.length})` },
    {
      id: 'it',
      label: `IT & Security (${initialClearanceTemplates.filter((t) => t.department === 'it').length})`,
    },
    {
      id: 'admin',
      label: `Admin & Facilities (${initialClearanceTemplates.filter((t) => t.department === 'admin').length})`,
    },
    {
      id: 'finance',
      label: `Finance & Payroll (${initialClearanceTemplates.filter((t) => t.department === 'finance').length})`,
    },
    {
      id: 'hr',
      label: `HR & People Ops (${initialClearanceTemplates.filter((t) => t.department === 'hr').length})`,
    },
  ];

  return (
    <Stack gap="lg">
      {/* 1. Notice Period Governance Matrix */}
      <Toolbar
        left={
          <Inline gap="sm" align="center">
            <h2 className="bezent-att-trends-title">Notice Period Governance Matrix</h2>
            <Badge variant="success">● Active</Badge>
          </Inline>
        }
        right={
          <Inline gap="sm" align="center">
            <Button
              variant="secondary"
              type="button"
              onClick={handleResetPolicy}
              disabled={savingPolicy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={handleSavePolicy}
              disabled={savingPolicy}
            >
              {savingPolicy ? 'Saving...' : 'Save Notice Policy'}
            </Button>
          </Inline>
        }
      />

      <Grid columns={2} gap="lg">
        <Stack gap="lg">
          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Notice Durations (Days)</CardTitle>
              </CardHeader>
              <FormGrid columns={2}>
                <Input
                  label="Probationary Notice"
                  type="number"
                  min={0}
                  max={365}
                  value={probationNoticeDays}
                  onChange={(e) => setProbationNoticeDays(parseInt(e.target.value, 10) || 15)}
                  helperText="Applicable during probation period"
                />
                <Input
                  label="Confirmed Employee Notice"
                  type="number"
                  min={0}
                  max={365}
                  value={confirmedNoticeDays}
                  onChange={(e) => setConfirmedNoticeDays(parseInt(e.target.value, 10) || 60)}
                  helperText="Standard notice after confirmation"
                />
                <Input
                  label="Leadership / Executive Notice"
                  type="number"
                  min={0}
                  max={365}
                  value={leadershipNoticeDays}
                  onChange={(e) => setLeadershipNoticeDays(parseInt(e.target.value, 10) || 90)}
                  helperText="For senior leadership & executives"
                />
              </FormGrid>
            </Stack>
          </Card>

          <Card variant="flat" padding="lg">
            <Stack gap="md">
              <CardHeader>
                <CardTitle>Settlement Rules &amp; Windows</CardTitle>
              </CardHeader>
              <Input
                label="Resignation Withdrawal Window (Days)"
                type="number"
                min={0}
                max={90}
                value={resignationWithdrawalWindowDays}
                onChange={(e) =>
                  setResignationWithdrawalWindowDays(parseInt(e.target.value, 10) || 7)
                }
                helperText="Days an employee has to retract resignation before processing"
              />
              <Divider />
              <Switch
                label="Allow Notice Buyout"
                checked={allowNoticeBuyout}
                onChange={(e) => setAllowNoticeBuyout(e.target.checked)}
              />
              <Switch
                label="Allow Unused Leave Offset"
                checked={allowLeaveOffset}
                onChange={(e) => setAllowLeaveOffset(e.target.checked)}
              />
            </Stack>
          </Card>
        </Stack>

        <Card variant="flat" padding="lg">
          <Stack gap="md">
            <CardHeader>
              <CardTitle>Notice Matrix &amp; Settlement Summary</CardTitle>
            </CardHeader>

            <Stack gap="sm">
              {[
                {
                  label: 'Probationary Notice',
                  sub: 'During probation period',
                  days: probationNoticeDays,
                },
                {
                  label: 'Confirmed Notice',
                  sub: 'Standard confirmed employees',
                  days: confirmedNoticeDays,
                },
                {
                  label: 'Leadership Notice',
                  sub: 'Executive & leadership roles',
                  days: leadershipNoticeDays,
                },
              ].map((row) => (
                <Stack key={row.label} gap="xs">
                  <Inline justify="between" align="center">
                    <strong>{row.label}</strong>
                    <strong>{row.days} Days</strong>
                  </Inline>
                  <svg
                    viewBox="0 0 240 6"
                    width="100%"
                    height="6"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect x="0" y="0" width="240" height="6" rx="3" fill="#e2e8f0" />
                    <rect
                      x="0"
                      y="0"
                      width={Math.max(8, Math.round((row.days / maxNotice) * 240))}
                      height="6"
                      rx="3"
                      fill="#6c2bd9"
                    />
                  </svg>
                  <CardDescription>{row.sub}</CardDescription>
                </Stack>
              ))}
            </Stack>

            <Divider />

            <Stack gap="sm">
              <Inline justify="between" align="center">
                <CardDescription>Withdrawal Window</CardDescription>
                <strong>{resignationWithdrawalWindowDays} Days</strong>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Notice Buyout</CardDescription>
                <Badge variant={allowNoticeBuyout ? 'success' : 'neutral'}>
                  {allowNoticeBuyout ? 'Permitted' : 'Disallowed'}
                </Badge>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Unused Leave Offset</CardDescription>
                <Badge variant={allowLeaveOffset ? 'success' : 'neutral'}>
                  {allowLeaveOffset ? 'Permitted' : 'Disallowed'}
                </Badge>
              </Inline>
              <Inline justify="between" align="center">
                <CardDescription>Policy Status</CardDescription>
                <Badge variant="success">Active</Badge>
              </Inline>
            </Stack>
          </Stack>
        </Card>
      </Grid>

      {/* 2. Department Clearance Checklist Templates */}
      <Toolbar
        left={
          <Inline gap="sm" align="center">
            <h2 className="bezent-att-trends-title">Department Clearance Checklist Templates</h2>
            <Badge variant="info">{mandatoryCount} mandatory tasks</Badge>
          </Inline>
        }
        right={
          <Button
            variant="primary"
            size="sm"
            type="button"
            onClick={() => setShowAddModal(true)}
            leftIcon={<BezentIcon name="plus" size={14} />}
          >
            Add Checklist Item
          </Button>
        }
      />

      <Toolbar
        left={
          <Tabs
            items={deptTabs}
            activeId={deptFilter}
            onChange={(id) => setDeptFilter(id as typeof deptFilter)}
            variant="pills"
          />
        }
        right={
          <Input
            value={taskSearch}
            onChange={(e) => setTaskSearch(e.target.value)}
            placeholder="Filter tasks..."
            size="sm"
          />
        }
      />

      <Card variant="flat" padding="none">
        <Table hoverable>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Order</TableHeaderCell>
              <TableHeaderCell>Department</TableHeaderCell>
              <TableHeaderCell>Task Title &amp; Description</TableHeaderCell>
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell align="right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredTemplates.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <EmptyState
                    title="No clearance tasks found"
                    description="Adjust the department filter or add a new clearance checklist item."
                  />
                </TableCell>
              </TableRow>
            ) : (
              filteredTemplates.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Badge variant="neutral">#{item.displayOrder}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="info">{item.department.toUpperCase()}</Badge>
                  </TableCell>
                  <TableCell>
                    <Stack gap="none">
                      <strong>{item.itemTitle}</strong>
                      {item.description && <CardDescription>{item.description}</CardDescription>}
                    </Stack>
                  </TableCell>
                  <TableCell>
                    {item.isMandatory ? (
                      <Badge variant="danger">Mandatory (Blocks F&amp;F)</Badge>
                    ) : (
                      <Badge variant="neutral">Optional</Badge>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => void handleDeleteClearanceItem(item.id, item.itemTitle)}
                    >
                      <Inline gap="xs" align="center" wrap={false}>
                        <BezentIcon name="trash" size={14} />
                        <span>Delete</span>
                      </Inline>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Add Clearance Checklist Modal */}
      {showAddModal && (
        <Modal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          title="Add Clearance Checklist Item"
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateClearanceItem}
                disabled={savingItem || !newItemTitle.trim()}
              >
                {savingItem ? 'Saving...' : 'Add Item'}
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            {itemError && <Alert variant="error">{itemError}</Alert>}
            <Select
              label="Department"
              value={newItemDept}
              onChange={(e) => setNewItemDept(e.target.value as 'it' | 'admin' | 'finance' | 'hr')}
              options={[
                { label: 'IT & Security', value: 'it' },
                { label: 'Admin & Facilities', value: 'admin' },
                { label: 'Finance & Payroll', value: 'finance' },
                { label: 'HR & People Ops', value: 'hr' },
              ]}
            />
            <Input
              label="Checklist Item Title"
              value={newItemTitle}
              onChange={(e) => setNewItemTitle(e.target.value)}
              placeholder="e.g. Collect Laptop, Revoke GitHub Access"
            />
            <Textarea
              label="Instructions / Description"
              value={newItemDesc}
              onChange={(e) => setNewItemDesc(e.target.value)}
              placeholder="Detailed instructions for the department clearance officer..."
            />
            <Input
              label="Display Order"
              type="number"
              value={newItemOrder}
              onChange={(e) => setNewItemOrder(e.target.value)}
            />
            <Switch
              label="Mandatory Clearance Item (Must be completed and approved before Full & Final payout)"
              checked={newItemMandatory}
              onChange={(e) => setNewItemMandatory(e.target.checked)}
            />
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}

export default OffboardingClearanceTab;
