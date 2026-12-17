import React, { useState } from 'react';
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
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useOptionalAuth } from '../../../../platform/auth';
import type { EmailTemplateItem } from './types';
import { TemplateBodyEditor } from './components/TemplateBodyEditor';
import { renderTemplateBodyHtml } from './components/templateMarkdown';

interface EmailTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  template: EmailTemplateItem | null;
  onSave: (updated: EmailTemplateItem) => void;
}

export function EmailTemplateModal({ isOpen, onClose, template, onSave }: EmailTemplateModalProps) {
  if (!template || !isOpen) return null;

  return (
    <EmailTemplateModalInner
      isOpen={isOpen}
      onClose={onClose}
      template={template}
      onSave={onSave}
    />
  );
}

function EmailTemplateModalInner({
  isOpen,
  onClose,
  template,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  template: EmailTemplateItem;
  onSave: (updated: EmailTemplateItem) => void;
}) {
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [showCompanyLogo, setShowCompanyLogo] = useState(template.showCompanyLogo);
  const [previewMode, setPreviewMode] = useState(false);
  const [testSent, setTestSent] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const activeCompany = useOptionalAuth()?.activeCompany;
  const companyLogoUrl = activeCompany?.logoUrl;
  const companyName = activeCompany?.companyName;

  const handleSave = () => {
    onSave({
      ...template,
      subject,
      body,
      showCompanyLogo,
    });
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 900);
  };

  const handleSendTest = () => {
    setTestSent(true);
    setTimeout(() => setTestSent(false), 3000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer"
      size="drawer"
      title={`Email Template: ${template.name}`}
      description={`${template.triggerEvent} · ${template.category}`}
      headerBottom={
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
        </Inline>
      }
      footer={
        <Inline gap="sm" justify="between" align="center" className="w-full">
          <IconButton
            variant="ghost"
            tooltipDirection="up"
            label="Send Test Preview"
            onClick={handleSendTest}
          >
            <BezentIcon name="mail" size={18} />
          </IconButton>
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
        {testSent && (
          <Alert variant="info" title="Test Email Dispatched">
            Sample test notification with populated dummy values has been sent to your administrator
            email address.
          </Alert>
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
                <strong>From:</strong> People &amp; Culture Team &lt;hr-notifications@bezent.com&gt;
              </div>
              <div className="bezent-email-preview-field">
                <strong>Subject:</strong> {subject}
              </div>
            </div>
            <div className="bezent-email-preview-body">
              <div className="bezent-email-preview-card">
                <div className="bezent-email-preview-brand">
                  {showCompanyLogo && companyLogoUrl ? (
                    <img
                      src={companyLogoUrl}
                      alt={companyName || 'Company logo'}
                      className="bezent-email-brand-logo"
                    />
                  ) : (
                    <span className="bezent-email-brand-text">
                      {(companyName || 'BEZENT HRMS').toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="bezent-email-preview-text">
                  <div
                    className="bezent-email-pre"
                    dangerouslySetInnerHTML={{ __html: renderTemplateBodyHtml(body) }}
                  />
                </div>
                <div className="bezent-email-preview-footer">
                  <p>&copy; 2026 BEZENT Business Ecosystem Zentram. All rights reserved.</p>
                  <p>This is an automated system notification. Please do not reply directly.</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <Stack gap="md">
            <FormField label="Email Subject Line" required>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Enter subject line..."
              />
            </FormField>

            <Inline justify="between" align="center">
              <span>Show company logo in header</span>
              <Switch
                checked={showCompanyLogo}
                onChange={(e) => setShowCompanyLogo(e.target.checked)}
                aria-label="Show company logo in header"
              />
            </Inline>

            <FormField label="Email Body" required>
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
            </FormField>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
