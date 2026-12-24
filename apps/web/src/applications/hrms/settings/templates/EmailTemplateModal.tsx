import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Button,
  IconButton,
  Input,
  FormField,
  Inline,
  Stack,
  Alert,
  Switch,
  Badge,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useOptionalAuth } from '../../../../platform/auth';
import { sendTestEmail } from '../api/notificationSettingsApi';
import type { EmailTemplateItem } from './types';
import { TemplateBodyEditor } from './components/TemplateBodyEditor';
import { renderTemplateBodyHtml } from './components/templateMarkdown';

interface EmailTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  template: EmailTemplateItem | null;
  onSave: (updated: EmailTemplateItem) => void;
  onOpenStudio?: (template: EmailTemplateItem) => void;
}

const SAMPLE_PREVIEW_VALUES: Record<string, string> = {
  first_name: 'Arun',
  employee_name: 'Arun Kumar',
  'employee.name': 'Arun Kumar',
  employee_number: 'EMP-1042',
  work_email: 'arun.kumar@company.com',
  joining_date: '2026-04-01',
  'joining.date': '2026-04-01',
  candidate_name: 'Priya Nair',
  'candidate.name': 'Priya Nair',
  candidate_email: 'priya.nair@example.com',
  position_name: 'Senior Software Engineer',
  'job.title': 'Senior Software Engineer',
  registration_link: 'https://portal.bezent.com/onboarding/intake',
  'portal.link': 'https://portal.bezent.com/onboarding/intake',
  document_name: 'Degree Certificate',
  stage_name: 'Document Verification',
  effective_date: '2026-04-01',
  'effective.date': '2026-04-01',
};

function interpolateSample(text: string, companyName: string): string {
  const vars: Record<string, string> = {
    ...SAMPLE_PREVIEW_VALUES,
    company_name: companyName,
    'company.name': companyName,
  };
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key: string) => {
    return vars[key] ?? match;
  });
}

export function EmailTemplateModal({
  isOpen,
  onClose,
  template,
  onSave,
  onOpenStudio,
}: EmailTemplateModalProps) {
  if (!template || !isOpen) return null;

  return (
    <EmailTemplateModalInner
      isOpen={isOpen}
      onClose={onClose}
      template={template}
      onSave={onSave}
      onOpenStudio={onOpenStudio}
    />
  );
}

function EmailTemplateModalInner({
  isOpen,
  onClose,
  template,
  onSave,
  onOpenStudio,
}: {
  isOpen: boolean;
  onClose: () => void;
  template: EmailTemplateItem;
  onSave: (updated: EmailTemplateItem) => void;
  onOpenStudio?: (template: EmailTemplateItem) => void;
}) {
  const auth = useOptionalAuth();
  const activeCompany = auth?.activeCompany;
  const companyLogoUrl = activeCompany?.logoUrl;
  const companyName = activeCompany?.companyName || 'BEZENT';

  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [showCompanyLogo, setShowCompanyLogo] = useState(template.showCompanyLogo);
  const [isActive, setIsActive] = useState(template.status === 'published');

  const [previewMode, setPreviewMode] = useState(false);
  const [previewWithSampleData, setPreviewWithSampleData] = useState(true);
  const [mobilePreview, setMobilePreview] = useState(false);

  const [showTestComposer, setShowTestComposer] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testStatus, setTestStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null,
  );
  const [isSaved, setIsSaved] = useState(false);

  const subjectInputRef = useRef<HTMLInputElement>(null);

  const isDirty =
    subject !== template.subject ||
    body !== template.body ||
    showCompanyLogo !== template.showCompanyLogo ||
    isActive !== (template.status === 'published');

  const bodyStats = useMemo(() => {
    const trimmed = body.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const tags = Array.from(
      new Set((`${subject} ${body}`.match(/\{\{\s*[a-zA-Z0-9_.]+\s*\}\}/g) ?? []).map((t) => t)),
    );
    return { words, chars: body.length, tags };
  }, [subject, body]);

  const insertTagIntoSubject = (tag: string) => {
    const input = subjectInputRef.current;
    if (input && typeof input.selectionStart === 'number') {
      const start = input.selectionStart;
      const end = input.selectionEnd ?? start;
      const next = subject.slice(0, start) + tag + subject.slice(end);
      setSubject(next);
      requestAnimationFrame(() => {
        input.focus();
        input.setSelectionRange(start + tag.length, start + tag.length);
      });
    } else {
      setSubject((prev) => (prev ? `${prev} ${tag}` : tag));
    }
  };

  const handleRevert = () => {
    setSubject(template.subject);
    setBody(template.body);
    setShowCompanyLogo(template.showCompanyLogo);
    setIsActive(template.status === 'published');
  };

  const handleSave = () => {
    if (!subject.trim() || !body.trim()) return;
    onSave({
      ...template,
      subject: subject.trim(),
      body,
      showCompanyLogo,
      status: isActive ? 'published' : 'draft',
    });
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 800);
  };

  const handleSendTest = async () => {
    const recipient = testRecipient.trim();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setTestStatus({ type: 'error', msg: 'Please enter a valid recipient email address.' });
      return;
    }
    setTestSending(true);
    setTestStatus(null);
    try {
      await sendTestEmail({
        templateId: template.id,
        recipientEmail: recipient,
        sampleVariables: {
          ...SAMPLE_PREVIEW_VALUES,
          company_name: companyName,
        },
      });
      setTestStatus({
        type: 'success',
        msg: `Test email dispatched to ${recipient}.`,
      });
    } catch (err) {
      setTestStatus({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to send test email.',
      });
    } finally {
      setTestSending(false);
    }
  };

  const renderedSubject = previewWithSampleData ? interpolateSample(subject, companyName) : subject;
  const renderedBody = previewWithSampleData ? interpolateSample(body, companyName) : body;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer"
      size="drawer"
      title={`Email Template: ${template.name}`}
      description={`${template.triggerEvent} · ${template.category}`}
      headerBottom={
        <Inline gap="sm" justify="between" align="center" wrap>
          <Inline gap="xs">
            <Button
              size="sm"
              variant={!previewMode ? 'primary' : 'secondary'}
              onClick={() => setPreviewMode(false)}
              type="button"
            >
              Editor
            </Button>
            <Button
              size="sm"
              variant={previewMode ? 'primary' : 'secondary'}
              onClick={() => setPreviewMode(true)}
              type="button"
            >
              Live Preview
            </Button>
            {onOpenStudio && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onOpenStudio({
                    ...template,
                    subject,
                    body,
                    showCompanyLogo,
                    status: isActive ? 'published' : 'draft',
                  })
                }
                type="button"
              >
                Visual Studio
              </Button>
            )}
          </Inline>
          <Inline gap="xs" align="center">
            {previewMode && (
              <>
                <Button
                  size="sm"
                  variant={previewWithSampleData ? 'secondary' : 'outline'}
                  onClick={() => setPreviewWithSampleData((p) => !p)}
                  type="button"
                >
                  {previewWithSampleData ? 'Sample Data: ON' : 'Raw Tags'}
                </Button>
                <Button
                  size="sm"
                  variant={mobilePreview ? 'secondary' : 'outline'}
                  onClick={() => setMobilePreview((m) => !m)}
                  type="button"
                >
                  {mobilePreview ? 'Mobile (375px)' : 'Desktop'}
                </Button>
              </>
            )}
            <Badge variant={isActive ? 'success' : 'neutral'}>
              {isActive ? 'Active' : 'Paused'}
            </Badge>
          </Inline>
        </Inline>
      }
      footer={
        <Inline gap="sm" justify="between" align="center" className="w-full">
          <Inline gap="xs" align="center">
            <IconButton
              variant={showTestComposer ? 'solid' : 'ghost'}
              tooltipDirection="up"
              label="Send Test Preview"
              onClick={() => {
                setShowTestComposer((prev) => !prev);
                setTestStatus(null);
              }}
            >
              <BezentIcon name="mail" size={18} />
            </IconButton>
            {isDirty && (
              <Button size="sm" variant="ghost" type="button" onClick={handleRevert}>
                Revert
              </Button>
            )}
          </Inline>
          <Inline gap="sm">
            <IconButton variant="ghost" tooltipDirection="up" label="Cancel" onClick={onClose}>
              <BezentIcon name="close" size={18} />
            </IconButton>
            <IconButton
              variant="solid"
              tooltipDirection="up"
              label="Save Template"
              onClick={handleSave}
            >
              <BezentIcon name="check" size={18} />
            </IconButton>
          </Inline>
        </Inline>
      }
    >
      <Stack gap="md">
        {showTestComposer && (
          <Stack gap="xs">
            <Inline gap="xs" align="center">
              <Input
                type="email"
                placeholder="Enter test recipient email..."
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
              />
              <Button
                size="sm"
                variant="primary"
                type="button"
                disabled={testSending}
                onClick={() => {
                  void handleSendTest();
                }}
              >
                {testSending ? 'Sending...' : 'Send Test'}
              </Button>
            </Inline>
            {testStatus && (
              <Alert variant={testStatus.type === 'success' ? 'success' : 'error'}>
                {testStatus.msg}
              </Alert>
            )}
          </Stack>
        )}

        {isSaved && (
          <Alert variant="success" title="Saved Successfully">
            Template updates have been stored and will apply to future system events.
          </Alert>
        )}

        {previewMode ? (
          <div className="bezent-email-preview-container">
            <div className="bezent-email-preview-header">
              <div className="bezent-email-preview-field">
                <strong>From:</strong> {companyName} People &amp; Culture
                &lt;hr-notifications@bezent.com&gt;
              </div>
              <div className="bezent-email-preview-field">
                <strong>Subject:</strong> {renderedSubject}
              </div>
            </div>
            <div className="bezent-email-preview-body">
              <div
                className={
                  mobilePreview
                    ? 'bezent-email-preview-card bezent-email-preview-card--mobile'
                    : 'bezent-email-preview-card'
                }
              >
                <div className="bezent-email-preview-brand">
                  {showCompanyLogo && companyLogoUrl ? (
                    <img
                      src={companyLogoUrl}
                      alt={companyName}
                      className="bezent-email-brand-logo"
                    />
                  ) : (
                    <span className="bezent-email-brand-text">{companyName.toUpperCase()}</span>
                  )}
                </div>
                <div className="bezent-email-preview-text">
                  <div
                    className="bezent-email-pre"
                    dangerouslySetInnerHTML={{ __html: renderTemplateBodyHtml(renderedBody) }}
                  />
                </div>
                <div className="bezent-email-preview-footer">
                  <p>&copy; 2026 {companyName}. All rights reserved.</p>
                  <p>This is an automated system notification. Please do not reply directly.</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <Stack gap="md">
            <FormField label="Email Subject Line" required>
              <Stack gap="xs">
                <Input
                  ref={subjectInputRef}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter subject line..."
                />
                {template.mergeTags.length > 0 && (
                  <Inline gap="xs" align="center" wrap>
                    <span className="bezent-card__desc">Insert in subject:</span>
                    {template.mergeTags.slice(0, 4).map((tag) => (
                      <Button
                        key={`subj-${tag}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => insertTagIntoSubject(tag)}
                      >
                        {tag}
                      </Button>
                    ))}
                  </Inline>
                )}
              </Stack>
            </FormField>

            <Inline justify="between" align="center">
              <span>Template Active (send automatically on trigger)</span>
              <Switch
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                aria-label="Template Active"
              />
            </Inline>

            <Inline justify="between" align="center">
              <span>Show company logo in header</span>
              <Switch
                checked={showCompanyLogo}
                onChange={(e) => setShowCompanyLogo(e.target.checked)}
                aria-label="Show company logo in header"
              />
            </Inline>

            <FormField label="Email Body" required>
              <Stack gap="xs">
                <TemplateBodyEditor
                  id="email-template-body"
                  value={body}
                  onChange={setBody}
                  mergeTags={template.mergeTags}
                  tagsLabel="Available Dynamic Merge Tags (Click to insert):"
                  tagVariant="blue"
                  rows={10}
                  placeholder="Compose template message..."
                />
                <Inline justify="between" align="center">
                  <span className="bezent-card__desc">
                    {`${bodyStats.words} words · ${bodyStats.chars} characters`}
                  </span>
                  <span className="bezent-card__desc">
                    {`${bodyStats.tags.length} merge tag${bodyStats.tags.length === 1 ? '' : 's'} used`}
                  </span>
                </Inline>
              </Stack>
            </FormField>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
