import { useState, useMemo, useEffect, useRef } from 'react';
import {
  FormSection,
  FormGrid,
  Input,
  IconButton,
  Card,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

import { RegistrationField, useRegistrationConfig } from '../registration/registrationConfig';
import type { RegistrationFieldConfig } from '../../settings/api/registrationSettingsApi';
import type { ResolvedFormField } from '../../settings/api/formsApi';
import { getGroupsForSection } from '../../settings/administration/forms/types';
import type { Chapter06AccountsState } from '../types/registration.types';

interface BankInfo {
  bankName: string;
  branchName: string;
  location: string;
}

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_NUMBER_REGEX = /^[A-Za-z0-9]{6,34}$/;

const BANK_PREFIX_MAP: Record<string, string> = {
  HDFC: 'HDFC Bank Ltd',
  SBIN: 'State Bank of India',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  IDIB: 'Indian Bank',
  IOBA: 'Indian Overseas Bank',
  UBIN: 'Union Bank of India',
  INDB: 'IndusInd Bank',
  YESB: 'Yes Bank',
  FDRL: 'Federal Bank',
  IDFB: 'IDFC First Bank',
};

const IFSC_DATABASE: Record<string, BankInfo> = {
  HDFC0001234: {
    bankName: 'HDFC Bank Ltd',
    branchName: 'T. Nagar Branch',
    location: 'Chennai, Tamil Nadu',
  },
  SBIN0004321: {
    bankName: 'State Bank of India',
    branchName: 'Nungambakkam Branch',
    location: 'Chennai, Tamil Nadu',
  },
  ICIC0000011: {
    bankName: 'ICICI Bank',
    branchName: 'M.G. Road Branch',
    location: 'Bengaluru, Karnataka',
  },
  UTIB0000204: {
    bankName: 'Axis Bank',
    branchName: 'Anna Salai Branch',
    location: 'Chennai, Tamil Nadu',
  },
};

type BankAccount = NonNullable<Chapter06AccountsState['bankAccount']>;

const EMPTY_BANK_ACCOUNT: BankAccount = {
  accountHolderName: '',
  accountNumber: '',
  reEnterAccountNumber: '',
  ifscCode: '',
  bankName: '',
  branchName: '',
  bankLocation: '',
};

export interface GradeOption {
  id: string;
  name: string;
}

export interface AccountsSectionProps {
  value?: Chapter06AccountsState;
  onChange?: (updated: Chapter06AccountsState) => void;
  /** Kept for backward compatibility with EmployeeRegistration props. */
  grades?: GradeOption[];
}

export function AccountsSection({ value, onChange }: AccountsSectionProps = {}) {
  const bankAccount = value?.bankAccount ?? null;
  const salaryDetails = value?.salaryDetails ?? null;
  const statutoryDetails = value?.statutoryDetails ?? null;

  const ifscCode = bankAccount?.ifscCode ?? '';
  const bankName = bankAccount?.bankName ?? '';
  const branchName = bankAccount?.branchName ?? '';
  const bankLocation = bankAccount?.bankLocation ?? '';
  const accountHolderName = bankAccount?.accountHolderName ?? '';
  const accountNumber = bankAccount?.accountNumber ?? '';
  const reAccountNumber = bankAccount?.reEnterAccountNumber ?? '';

  // Local-only UI state (never part of the persisted record).
  const [showAccountNumber, setShowAccountNumber] = useState(false);
  const [showReAccountNumber, setShowReAccountNumber] = useState(false);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [ifscError, setIfscError] = useState<string | null>(null);
  const [ifscVerifiedInfo, setIfscVerifiedInfo] = useState<BankInfo | null>(null);
  const ifscAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      ifscAbortRef.current?.abort();
    };
  }, []);

  // Automatically re-mask the Account Number 2 seconds after revealing it
  useEffect(() => {
    if (!showAccountNumber) return;
    const timer = setTimeout(() => {
      setShowAccountNumber(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, [showAccountNumber]);

  // Automatically re-mask Re-enter Account 2 seconds after revealing it
  useEffect(() => {
    if (!showReAccountNumber) return;
    const timer = setTimeout(() => {
      setShowReAccountNumber(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, [showReAccountNumber]);

  const updateBankAccount = (patch: Partial<BankAccount>) => {
    onChange?.({
      bankAccount: { ...EMPTY_BANK_ACCOUNT, ...bankAccount, ...patch },
      salaryDetails,
      statutoryDetails,
    });
  };

  // IFSC Automation & Validation
  const handleIfscChange = (code: string) => {
    const cleanCode = code
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 11);

    ifscAbortRef.current?.abort();
    ifscAbortRef.current = null;

    if (cleanCode.length < 11) {
      setIfscLoading(false);
      setIfscError(null);
      setIfscVerifiedInfo(null);
      updateBankAccount({
        ifscCode: cleanCode,
        ...(bankName || branchName || bankLocation
          ? { bankName: '', branchName: '', bankLocation: '' }
          : {}),
      });
      return;
    }

    if (!IFSC_REGEX.test(cleanCode)) {
      setIfscLoading(false);
      setIfscVerifiedInfo(null);
      setIfscError(
        'Invalid IFSC code format. Must be 4 letters, 0, and 6 alphanumeric characters (e.g. HDFC0001234).',
      );
      updateBankAccount({
        ifscCode: cleanCode,
        bankName: '',
        branchName: '',
        bankLocation: '',
      });
      return;
    }

    const localInfo = IFSC_DATABASE[cleanCode];
    if (localInfo) {
      setIfscLoading(false);
      setIfscError(null);
      setIfscVerifiedInfo(localInfo);
      updateBankAccount({
        ifscCode: cleanCode,
        bankName: localInfo.bankName,
        branchName: localInfo.branchName,
        bankLocation: localInfo.location,
      });
      return;
    }

    const controller = new AbortController();
    ifscAbortRef.current = controller;
    setIfscLoading(true);
    setIfscError(null);
    setIfscVerifiedInfo(null);
    updateBankAccount({ ifscCode: cleanCode });

    fetch(`https://ifsc.razorpay.com/${cleanCode}`, { signal: controller.signal })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        if (res.status === 404) {
          setIfscLoading(false);
          setIfscVerifiedInfo(null);
          setIfscError(`IFSC code '${cleanCode}' not found. Please check and enter a valid IFSC.`);
          updateBankAccount({
            ifscCode: cleanCode,
            bankName: '',
            branchName: '',
            bankLocation: '',
          });
          return;
        }
        if (!res.ok) throw new Error('IFSC lookup failed');
        const data = (await res.json()) as {
          BANK?: string;
          BRANCH?: string;
          CITY?: string;
          STATE?: string;
        };
        if (controller.signal.aborted) return;
        const resolvedBank =
          data.BANK || BANK_PREFIX_MAP[cleanCode.slice(0, 4)] || cleanCode.slice(0, 4);
        const resolvedBranch = data.BRANCH || '';
        const resolvedLocation = [data.CITY, data.STATE].filter(Boolean).join(', ');

        setIfscLoading(false);
        setIfscError(null);
        setIfscVerifiedInfo({
          bankName: resolvedBank,
          branchName: resolvedBranch,
          location: resolvedLocation,
        });
        updateBankAccount({
          ifscCode: cleanCode,
          bankName: resolvedBank,
          branchName: resolvedBranch,
          bankLocation: resolvedLocation,
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setIfscLoading(false);
        const prefixBank = BANK_PREFIX_MAP[cleanCode.slice(0, 4)];
        if (prefixBank) {
          setIfscError(null);
          setIfscVerifiedInfo({
            bankName: prefixBank,
            branchName: '',
            location: '',
          });
          updateBankAccount({
            ifscCode: cleanCode,
            bankName: prefixBank,
            branchName: '',
            bankLocation: '',
          });
        } else {
          setIfscVerifiedInfo(null);
          setIfscError('Unable to verify IFSC details right now. Please check the code.');
        }
      });
  };

  const ifscLookupMessage = useMemo(() => {
    if (ifscLoading) {
      return 'Looking up bank details for IFSC...';
    }
    if (ifscCode.length !== 11) {
      return 'Enter 11-digit IFSC code (e.g. HDFC0001234, SBIN0004321)';
    }
    const info = ifscVerifiedInfo || IFSC_DATABASE[ifscCode];
    if (info) {
      const branchPart = info.branchName ? ` - ${info.branchName}` : '';
      const locPart = info.location ? ` (${info.location})` : '';
      return `✅ ${info.bankName}${branchPart}${locPart} verified.`;
    }
    return bankName
      ? `✅ ${bankName}${branchName ? ` - ${branchName}` : ''} verified.`
      : 'Enter 11-digit IFSC code (e.g. HDFC0001234, SBIN0004321)';
  }, [ifscLoading, ifscCode, ifscVerifiedInfo, bankName, branchName]);

  const accountNumberFormatError = useMemo(() => {
    const trimmed = accountNumber.trim();
    if (!trimmed) return '';
    return ACCOUNT_NUMBER_REGEX.test(trimmed)
      ? ''
      : 'Account number must be 6–34 letters or digits.';
  }, [accountNumber]);

  const accountMismatchError = useMemo(() => {
    if (!reAccountNumber) return '';
    return accountNumber !== reAccountNumber ? '⚠️ Account numbers do not match.' : '';
  }, [accountNumber, reAccountNumber]);

  const config = useRegistrationConfig();

  const BANK_FIELD_KEYS = new Set([
    'accounts.ifscCode',
    'accounts.bankName',
    'accounts.branchName',
    'accounts.accountHolder',
    'accounts.accountNumber',
    'accounts.reAccountNumber',
  ]);

  const accountsFields = useMemo(() => {
    const fields = config.fields.filter(
      (f) => f.section === 'accounts' && f.enabled && BANK_FIELD_KEYS.has(f.key),
    );
    return [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [config.fields]);

  const groups = useMemo(() => {
    return getGroupsForSection(
      'accounts',
      accountsFields as unknown as ResolvedFormField[],
      config.metadata,
    );
  }, [accountsFields, config.metadata]);

  const renderField = (field: RegistrationFieldConfig) => {
    const { key, width } = field;
    const span = width === 'full' ? 'full' : undefined;

    switch (key) {
      case 'accounts.ifscCode':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={ifscCode}
            htmlFor="acc-ifsc-code"
            span={span}
            error={ifscError || undefined}
            helperText={ifscError ? undefined : ifscLookupMessage}
          >
            <Input
              id="acc-ifsc-code"
              type="text"
              maxLength={11}
              value={ifscCode}
              onChange={(e) => handleIfscChange(e.target.value)}
            />
          </RegistrationField>
        );

      case 'accounts.bankName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={bankName}
            htmlFor="acc-bank-name"
            span={span}
          >
            <Input
              id="acc-bank-name"
              type="text"
              placeholder="Auto-filled from IFSC or enter bank name"
              value={bankName}
              readOnly={Boolean(ifscVerifiedInfo)}
              onChange={(e) => updateBankAccount({ bankName: e.target.value })}
            />
          </RegistrationField>
        );

      case 'accounts.branchName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={branchName}
            htmlFor="acc-branch-name"
            span={span}
            helperText={bankLocation || undefined}
          >
            <Input
              id="acc-branch-name"
              type="text"
              placeholder="Auto-filled from IFSC or enter branch name"
              value={branchName}
              readOnly={Boolean(ifscVerifiedInfo?.branchName)}
              onChange={(e) => updateBankAccount({ branchName: e.target.value })}
            />
          </RegistrationField>
        );

      case 'accounts.accountHolder':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={accountHolderName}
            htmlFor="acc-account-holder"
            span={span}
          >
            <Input
              id="acc-account-holder"
              type="text"
              placeholder="Name as per bank passbook"
              value={accountHolderName}
              onChange={(e) => updateBankAccount({ accountHolderName: e.target.value })}
            />
          </RegistrationField>
        );

      case 'accounts.accountNumber':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={accountNumber}
            htmlFor="acc-account-number"
            span={span}
            error={accountNumberFormatError || undefined}
            helperText={
              accountNumberFormatError
                ? undefined
                : 'Confidential · 6–34 letters or digits, masked in API outputs'
            }
          >
            <Input
              id="acc-account-number"
              type={showAccountNumber ? 'text' : 'password'}
              placeholder="Enter bank account number"
              value={accountNumber}
              onChange={(e) => updateBankAccount({ accountNumber: e.target.value })}
              rightIcon={
                <IconButton
                  type="button"
                  label={showAccountNumber ? 'Hide account number' : 'Show account number'}
                  onClick={() => setShowAccountNumber((prev) => !prev)}
                >
                  <BezentIcon name={showAccountNumber ? 'eyeOff' : 'eye'} size={16} />
                </IconButton>
              }
            />
          </RegistrationField>
        );

      case 'accounts.reAccountNumber':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={reAccountNumber}
            htmlFor="acc-re-account-number"
            span={span}
            error={accountMismatchError || undefined}
            helperText={
              accountMismatchError
                ? undefined
                : 'Confidential · Manual re-entry required for verification'
            }
          >
            <Input
              id="acc-re-account-number"
              type={showReAccountNumber ? 'text' : 'password'}
              placeholder="Re-enter bank account number"
              value={reAccountNumber}
              onPaste={(e) => {
                e.preventDefault();
              }}
              onChange={(e) => updateBankAccount({ reEnterAccountNumber: e.target.value })}
              rightIcon={
                <IconButton
                  type="button"
                  label={
                    showReAccountNumber
                      ? 'Hide re-entered account number'
                      : 'Show re-entered account number'
                  }
                  onClick={() => setShowReAccountNumber((prev) => !prev)}
                >
                  <BezentIcon name={showReAccountNumber ? 'eyeOff' : 'eye'} size={16} />
                </IconButton>
              }
            />
          </RegistrationField>
        );

      default:
        return null;
    }
  };

  return (
    <Stack gap="xl">
      {groups.map((group) => {
        if (group.fields.length === 0) return null;

        return (
          <Card key={group.key} padding="lg">
            <FormSection title={group.title}>
              <FormGrid columns={2} layout="horizontal" labelWidth="md">
                {group.fields.map((field) =>
                  renderField(field as unknown as RegistrationFieldConfig),
                )}
              </FormGrid>
            </FormSection>
          </Card>
        );
      })}
    </Stack>
  );
}
