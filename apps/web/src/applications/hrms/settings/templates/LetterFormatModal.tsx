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
import type { LetterFormatItem } from './types';
import { TemplateBodyEditor } from './components/TemplateBodyEditor';
import { renderTemplateBodyHtml } from './components/templateMarkdown';

interface LetterFormatModalProps {
  isOpen: boolean;
  onClose: () => void;
  letter: LetterFormatItem | null;
  onSave: (updated: LetterFormatItem) => void;
  onOpenStudio?: (letter: LetterFormatItem) => void;
}

export function LetterFormatModal({
  isOpen,
  onClose,
  letter,
  onSave,
  onOpenStudio,
}: LetterFormatModalProps) {
  if (!letter || !isOpen) return null;

  return (
    <LetterFormatModalInner
      isOpen={isOpen}
      onClose={onClose}
      letter={letter}
      onSave={onSave}
      onOpenStudio={onOpenStudio}
    />
  );
}

function LetterFormatModalInner({
  isOpen,
  onClose,
  letter,
  onSave,
  onOpenStudio,
}: {
  isOpen: boolean;
  onClose: () => void;
  letter: LetterFormatItem;
  onSave: (updated: LetterFormatItem) => void;
  onOpenStudio?: (letter: LetterFormatItem) => void;
}) {
  const [name, setName] = useState(letter.name);
  const [referencePattern, setReferencePattern] = useState(letter.referencePattern);
  const [authorizerRole, setAuthorizerRole] = useState(letter.authorizerRole);
  const [bodyContent, setBodyContent] = useState(letter.bodyContent);
  const [showCompanyLogo, setShowCompanyLogo] = useState(letter.showCompanyLogo);
  const [previewMode, setPreviewMode] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const activeCompany = useOptionalAuth()?.activeCompany;
  const companyLogoUrl = activeCompany?.logoUrl;
  const companyName = activeCompany?.companyName;

  const handleSave = () => {
    onSave({
      ...letter,
      name,
      referencePattern,
      authorizerRole,
      bodyContent,
      showCompanyLogo,
    });
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 900);
  };

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 400);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer"
      size="drawer"
      title={`Official Letter Format: ${letter.name}`}
      description={`${letter.type.replace(/_/g, ' ')} · ${authorizerRole}`}
      headerBottom={
        <Inline gap="xs">
          <Button
            size="sm"
            variant={!previewMode ? 'primary' : 'secondary'}
            onClick={() => setPreviewMode(false)}
            type="button"
          >
            Format Editor
          </Button>
          <Button
            size="sm"
            variant={previewMode ? 'primary' : 'secondary'}
            onClick={() => setPreviewMode(true)}
            type="button"
          >
            Letterhead Preview
          </Button>
          {onOpenStudio && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onOpenStudio({
                  ...letter,
                  referencePattern,
                  authorizerRole,
                  bodyContent,
                  showCompanyLogo,
                })
              }
              type="button"
            >
              Visual Studio
            </Button>
          )}
        </Inline>
      }
      footer={
        <Inline gap="sm" justify="between" align="center" className="w-full">
          <IconButton
            variant="ghost"
            tooltipDirection="up"
            label={isPrinting ? 'Preparing PDF…' : 'Print / Download PDF'}
            onClick={handlePrint}
            disabled={isPrinting}
          >
            <BezentIcon name="download" size={18} />
          </IconButton>
          <Inline gap="sm">
            <IconButton variant="ghost" tooltipDirection="up" label="Cancel" onClick={onClose}>
              <BezentIcon name="close" size={18} />
            </IconButton>
            <IconButton
              variant="solid"
              tooltipDirection="up"
              label="Save Letter Format"
              onClick={handleSave}
            >
              <BezentIcon name="check" size={18} />
            </IconButton>
          </Inline>
        </Inline>
      }
    >
      <Stack gap="md">
        {isSaved && (
          <Alert variant="success" title="Letter Format Saved">
            Official document structure and placeholder bindings have been saved successfully.
          </Alert>
        )}

        {previewMode ? (
          <div className="bezent-letter-preview-sheet">
            {/* Corporate Letterhead */}
            <div className="bezent-letter-head">
              {showCompanyLogo && companyLogoUrl && (
                <img
                  src={companyLogoUrl}
                  alt={companyName || 'Company logo'}
                  className="bezent-letter-head__logo"
                />
              )}
              <div className="bezent-letter-head__brand">
                <h2 className="bezent-letter-head__company">
                  {(companyName || 'BEZENT DEMO PRIVATE LIMITED').toUpperCase()}
                </h2>
                <p className="bezent-letter-head__address">
                  Zentram Towers, Tech Corridor, OMR, Chennai, Tamil Nadu - 600096, India
                </p>
                <p className="bezent-letter-head__cin">
                  CIN: U72900TN2026PTC104523 | contact@bezent.com
                </p>
              </div>
            </div>

            <div className="bezent-letter-divider" />

            {/* Letter Content Preview */}
            <div className="bezent-letter-body">
              <div
                className="bezent-letter-pre"
                dangerouslySetInnerHTML={{ __html: renderTemplateBodyHtml(bodyContent) }}
              />
            </div>

            {/* Formal Seal & Signatory Block */}
            <div className="bezent-letter-signature-block">
              <div className="bezent-letter-seal">
                <span className="bezent-letter-seal-circle">OFFICIAL CORPORATE SEAL</span>
              </div>
              <div className="bezent-letter-signature-line">
                <p className="bezent-letter-signatory-name">Authorized Signatory</p>
                <p className="bezent-letter-signatory-title">{authorizerRole}</p>
                <p className="bezent-letter-signatory-company">BEZENT Demo Pvt Ltd</p>
              </div>
            </div>
          </div>
        ) : (
          <Stack gap="md">
            <Inline gap="md" className="w-full">
              <div className="w-half">
                <FormField label="Letter Title / Identifier" required>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter letter title..."
                  />
                </FormField>
              </div>
              <div className="w-half">
                <FormField label="Reference Number Format" required>
                  <Input
                    value={referencePattern}
                    onChange={(e) => setReferencePattern(e.target.value)}
                    placeholder="e.g., REF: BEZ/OFF/{{year}}/{{seq}}"
                  />
                </FormField>
              </div>
            </Inline>

            <FormField label="Authorized Signatory Title" required>
              <Input
                value={authorizerRole}
                onChange={(e) => setAuthorizerRole(e.target.value)}
                placeholder="e.g. Managing Director & Chief Human Resources Officer"
              />
            </FormField>

            <Inline justify="between" align="center">
              <span>Show company logo on letterhead</span>
              <Switch
                checked={showCompanyLogo}
                onChange={(e) => setShowCompanyLogo(e.target.checked)}
                aria-label="Show company logo on letterhead"
              />
            </Inline>

            <FormField label="Official Letter Text & Clauses" required>
              <TemplateBodyEditor
                id="letter-template-body"
                value={bodyContent}
                onChange={setBodyContent}
                mergeTags={letter.mergeTags}
                tagsLabel="Available Document Placeholders (Click to insert):"
                tagVariant="purple"
                rows={12}
                placeholder="Enter formal letter text..."
              />
            </FormField>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
