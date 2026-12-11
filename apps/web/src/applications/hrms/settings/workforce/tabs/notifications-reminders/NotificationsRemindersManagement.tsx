import React, { useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Toolbar,
} from '../../../../../../design-system/components';
import { useToast } from '../../../../../../platform/toast';
import type {
  NotificationsOverviewDto,
  EventNotificationConfig,
  ReminderRule,
  NotificationHistoryItem,
} from '../../../types/notificationSettings.types';
import {
  fetchNotificationsOverview,
  fetchEventNotificationSettings,
  updateEventNotificationSettings,
  fetchReminderRules,
  createReminderRule,
  updateReminderRule,
  deleteReminderRule,
  evaluateReminderRules,
  fetchNotificationHistory,
} from '../../../api/notificationSettingsApi';
import { ReminderRulesModal } from './ReminderRulesModal';
import { NotificationHistoryModal } from './NotificationHistoryModal';

interface NotificationsRemindersManagementProps {
  isEmbedded?: boolean;
}

const DEFAULT_OVERVIEW: NotificationsOverviewDto = {
  channels: {
    email: { enabled: true, status: 'active' },
    inApp: { enabled: true, status: 'active' },
    sms: { enabled: false, status: 'future' },
    whatsapp: { enabled: false, status: 'future' },
  },
  eventCounts: { total: 10, active: 8 },
  reminderCounts: { total: 7, active: 7 },
  templateCounts: { total: 8, active: 8 },
  historyCounts: { total: 0, sent: 0, failed: 0 },
};

export function NotificationsRemindersManagement({
  isEmbedded = false,
}: NotificationsRemindersManagementProps) {
  const toast = useToast();
  const [overview, setOverview] = useState<NotificationsOverviewDto>(DEFAULT_OVERVIEW);
  const [eventConfigs, setEventConfigs] = useState<EventNotificationConfig[]>([]);
  const [reminderRules, setReminderRules] = useState<ReminderRule[]>([]);
  const [historyItems, setHistoryItems] = useState<NotificationHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState<number>(0);

  const [activeSubTab, setActiveSubTab] = useState<'settings' | 'rules' | 'history'>('settings');
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const loadAllData = async () => {
    try {
      const [ov, evs, rls, hist] = await Promise.all([
        fetchNotificationsOverview(),
        fetchEventNotificationSettings(),
        fetchReminderRules(),
        fetchNotificationHistory({ pageSize: 50 }),
      ]);
      setOverview(ov);
      setEventConfigs(evs);
      setReminderRules(rls);
      setHistoryItems(hist.items);
      setHistoryTotal(hist.total);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications configuration');
    }
  };

  useEffect(() => {
    void loadAllData();
  }, []);

  const handleSaveSettings = async (configs: EventNotificationConfig[]) => {
    try {
      setSavingSettings(true);
      const updated = await updateEventNotificationSettings(configs);
      setEventConfigs(updated);
      toast.success('Notification settings saved.');
      void loadAllData();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save notification settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateRule = async (rule: Partial<ReminderRule>) => {
    const created = await createReminderRule(rule);
    setReminderRules((prev) => [...prev, created]);
    void loadAllData();
    return created;
  };

  const handleUpdateRule = async (id: string, rule: Partial<ReminderRule>) => {
    const updated = await updateReminderRule(id, rule);
    setReminderRules((prev) => prev.map((r) => (r.id === id ? updated : r)));
    void loadAllData();
    return updated;
  };

  const handleDeleteRule = async (id: string) => {
    await deleteReminderRule(id);
    setReminderRules((prev) => prev.filter((r) => r.id !== id));
    void loadAllData();
  };

  const handleEvaluateRules = async () => {
    await evaluateReminderRules();
    toast.success('Reminder rules evaluated.');
    void loadAllData();
  };

  return (
    <Stack gap="lg">
      <Toolbar
        left={
          <Inline gap="sm" align="center" className={isEmbedded ? 'bezent-sr-only' : undefined}>
            <h2 className="bezent-att-trends-title">Alerts &amp; Reminders</h2>
            <Badge variant="success">Email · Enabled</Badge>
            <Badge variant="success">In-App · Enabled</Badge>
            <Badge variant="neutral">SMS · Future</Badge>
            <Badge variant="neutral">WhatsApp · Future</Badge>
          </Inline>
        }
        right={
          activeSubTab === 'settings' ? (
            <Button
              variant="primary"
              size="sm"
              type="button"
              onClick={() => void handleSaveSettings(eventConfigs)}
              disabled={savingSettings || eventConfigs.length === 0}
            >
              {savingSettings ? 'Saving...' : 'Save Changes'}
            </Button>
          ) : activeSubTab === 'rules' ? (
            <Inline gap="sm" align="center">
              <Button
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => void handleEvaluateRules()}
              >
                Evaluate Now
              </Button>
              <Button
                variant="primary"
                size="sm"
                type="button"
                onClick={() => setIsRulesOpen(true)}
              >
                Manage Rules
              </Button>
            </Inline>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => setIsHistoryOpen(true)}
            >
              Full History ({historyTotal})
            </Button>
          )
        }
      />

      {error && (
        <Alert variant="danger" title="Error">
          {error}
        </Alert>
      )}

      <Tabs
        variant="pills"
        activeId={activeSubTab}
        onChange={(id) => setActiveSubTab(id as 'settings' | 'rules' | 'history')}
        items={[
          {
            id: 'settings',
            label: `Notification Settings (${overview.eventCounts.active}/${overview.eventCounts.total})`,
          },
          {
            id: 'rules',
            label: `Reminder Rules (${overview.reminderCounts.active})`,
          },
          {
            id: 'history',
            label: `Notification History (${overview.historyCounts.total})`,
          },
        ]}
      />

      {activeSubTab === 'settings' && (
        <Card variant="flat" padding="none">
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Event</TableHeaderCell>
                <TableHeaderCell>Email</TableHeaderCell>
                <TableHeaderCell>In-App</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {eventConfigs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      title="No event notification rules loaded"
                      description="Configured onboarding notification triggers will appear here."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                eventConfigs.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell>
                      <Stack gap="none">
                        <strong>{ev.name}</strong>
                        <span>{ev.description}</span>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Switch
                        label=""
                        aria-label={`Email for ${ev.name}`}
                        checked={ev.emailEnabled}
                        onChange={(e) =>
                          setEventConfigs((prev) =>
                            prev.map((item) =>
                              item.id === ev.id
                                ? { ...item, emailEnabled: e.target.checked }
                                : item,
                            ),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Switch
                        label=""
                        aria-label={`In-App for ${ev.name}`}
                        checked={ev.inAppEnabled}
                        onChange={(e) =>
                          setEventConfigs((prev) =>
                            prev.map((item) =>
                              item.id === ev.id
                                ? { ...item, inAppEnabled: e.target.checked }
                                : item,
                            ),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Badge variant={ev.enabled ? 'success' : 'neutral'}>
                        {ev.enabled ? 'Active' : 'Paused'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {activeSubTab === 'rules' && (
        <Card variant="flat" padding="none">
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Rule</TableHeaderCell>
                <TableHeaderCell>Trigger</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {reminderRules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3}>
                    <EmptyState
                      title="No reminder rules configured"
                      description="Click Manage Rules to create automated reminders."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                reminderRules.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell>
                      <strong>{rule.name}</strong>
                    </TableCell>
                    <TableCell>{rule.triggerType}</TableCell>
                    <TableCell>
                      <Badge variant={rule.isActive ? 'success' : 'neutral'}>
                        {rule.isActive ? 'Active' : 'Paused'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {activeSubTab === 'history' && (
        <Card variant="flat" padding="none">
          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Event</TableHeaderCell>
                <TableHeaderCell>Recipient</TableHeaderCell>
                <TableHeaderCell>Channel</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {historyItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      title="No notifications sent yet"
                      description="Audit log of sent onboarding notifications will appear here."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                historyItems.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.eventKey}</TableCell>
                    <TableCell>{item.recipientEmail}</TableCell>
                    <TableCell>
                      <Badge variant="neutral">{item.channel}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.status === 'sent' ? 'success' : 'danger'}>
                        {item.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {isRulesOpen && (
        <ReminderRulesModal
          isOpen={isRulesOpen}
          onClose={() => setIsRulesOpen(false)}
          rules={reminderRules}
          onCreateRule={handleCreateRule}
          onUpdateRule={handleUpdateRule}
          onDeleteRule={handleDeleteRule}
          onEvaluateNow={handleEvaluateRules}
        />
      )}

      {isHistoryOpen && (
        <NotificationHistoryModal
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          items={historyItems}
          total={historyTotal}
          onRefresh={loadAllData}
        />
      )}
    </Stack>
  );
}

export default NotificationsRemindersManagement;
