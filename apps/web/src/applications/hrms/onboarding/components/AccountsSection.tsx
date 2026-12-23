import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Alert,
  FormSection,
  FormGrid,
  Input,
  LocaleDatePicker,
  Select,
  Checkbox,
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

const SALARY_STRUCTURE_OPTIONS = [
  { value: 'Standard IT Professional Structure', label: 'Standard IT Professional Structure' },
  { value: 'Executive Management Structure', label: 'Executive Management Structure' },
  { value: 'Sales & Commission Structure', label: 'Sales & Commission Structure' },
  { value: 'Other', label: 'Other' },
];

const PAY_GRADE_OPTIONS = [
  { value: 'L1 - Entry Level', label: 'L1 - Entry Level' },
  { value: 'L2 - Mid Level', label: 'L2 - Mid Level' },
  { value: 'L3 - Senior Specialist', label: 'L3 - Senior Specialist' },
  { value: 'L4 - Lead / Manager', label: 'L4 - Lead / Manager' },
  { value: 'L5 - Executive', label: 'L5 - Executive' },
];

const PAYROLL_GROUP_OPTIONS = [
  { value: 'Core Engineering Payroll', label: 'Core Engineering Payroll' },
  { value: 'Executive Payroll', label: 'Executive Payroll' },
  { value: 'Contractor Payroll', label: 'Contractor Payroll' },
];

const PAYMENT_FREQUENCY_OPTIONS = [
  { value: 'Monthly', label: 'Monthly' },
  { value: 'Weekly', label: 'Weekly' },
  { value: 'Bi-weekly', label: 'Bi-weekly' },
];

const TAX_REGIME_OPTIONS = [
  { value: 'New Tax Regime', label: 'New Tax Regime (Default Sec 115BAC)' },
  { value: 'Old Tax Regime', label: 'Old Tax Regime (With Deductions)' },
];

type BankAccount = NonNullable<Chapter06AccountsState['bankAccount']>;
type SalaryDetails = NonNullable<Chapter06AccountsState['salaryDetails']>;
type StatutoryDetails = NonNullable<Chapter06AccountsState['statutoryDetails']>;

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

const toGradeOptions = (items?: GradeOption[]) =>
  items && items.length > 0
    ? [...items.map((i) => ({ value: i.name, label: i.name })), { value: 'other', label: 'Other' }]
    : null;

export interface AccountsSectionProps {
  value?: Chapter06AccountsState;
  onChange?: (updated: Chapter06AccountsState) => void;
  /** Real Grade master data (from GET /hrms/workforce/grades); Pay Grade falls back to a static list when absent. */
  grades?: GradeOption[];
}

export function AccountsSection({ value, onChange, grades }: AccountsSectionProps = {}) {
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

  const salaryStructure = salaryDetails?.salaryStructure ?? '';
  const payGrade = salaryDetails?.payGrade ?? '';
  const annualCtc = salaryDetails?.annualCtc;
  const payrollGroup = salaryDetails?.payrollGroup ?? '';
  const salaryEffectiveDate = salaryDetails?.salaryEffectiveDate ?? '';
  const paymentFrequency = salaryDetails?.paymentFrequency ?? '';

  const isPfApplicable = statutoryDetails?.pfApplicable ?? false;
  const isEsiApplicable = statutoryDetails?.esiApplicable ?? false;
  const isPtApplicable = statutoryDetails?.ptApplicable ?? false;
  const taxRegime = statutoryDetails?.taxRegime ?? '';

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

  const updateSalaryDetails = (patch: Partial<SalaryDetails>) => {
    onChange?.({
      bankAccount,
      salaryDetails: { ...salaryDetails, ...patch },
      statutoryDetails,
    });
  };

  const updateStatutoryDetails = (patch: Partial<StatutoryDetails>) => {
    onChange?.({
      bankAccount,
      salaryDetails,
      statutoryDetails: { ...statutoryDetails, ...patch },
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

  const accountMismatchError = useMemo(() => {
    if (!reAccountNumber) return '';
    return accountNumber !== reAccountNumber ? '⚠️ Account numbers do not match.' : '';
  }, [accountNumber, reAccountNumber]);

  const config = useRegistrationConfig();

  const accountsFields = useMemo(() => {
    const fields = config.fields.filter((f) => f.section === 'accounts' && f.enabled);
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
    const { key, width, config: fConfig } = field;
    const span = width === 'full' ? 'full' : undefined;
    const configuredOptions = Array.isArray(fConfig?.options)
      ? (fConfig.options as Array<{ value: string; label: string }>)
      : undefined;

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
            <Input id="acc-bank-name" type="text" value={bankName} readOnly />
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
            <Input id="acc-branch-name" type="text" value={branchName} readOnly />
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
            helperText="Confidential · Stored securely and masked in API outputs"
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

      case 'accounts.salaryStructure':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={salaryStructure}
            htmlFor="acc-salary-structure"
            span={span}
          >
            <Select
              id="acc-salary-structure"
              value={salaryStructure}
              onChange={(e) => updateSalaryDetails({ salaryStructure: e.target.value })}
              options={configuredOptions || SALARY_STRUCTURE_OPTIONS}
            />
          </RegistrationField>
        );

      case 'accounts.payGrade':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={payGrade}
            htmlFor="acc-pay-grade"
            span={span}
          >
            <Select
              id="acc-pay-grade"
              value={payGrade}
              onChange={(e) => updateSalaryDetails({ payGrade: e.target.value })}
              options={(() => {
                const baseOptions =
                  configuredOptions || toGradeOptions(grades) || PAY_GRADE_OPTIONS;
                if (payGrade && !baseOptions.some((o) => o.value === payGrade)) {
                  return [{ value: payGrade, label: payGrade }, ...baseOptions];
                }
                return baseOptions;
              })()}
            />
          </RegistrationField>
        );

      case 'accounts.annualCtc':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={annualCtc ?? ''}
            htmlFor="acc-annual-ctc"
            span={span}
          >
            <Input
              id="acc-annual-ctc"
              type="number"
              min="0"
              value={annualCtc !== undefined ? String(annualCtc) : ''}
              onChange={(e) =>
                updateSalaryDetails({
                  annualCtc: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
            />
          </RegistrationField>
        );

      case 'accounts.payrollGroup':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={payrollGroup}
            htmlFor="acc-payroll-group"
            span={span}
          >
            <Select
              id="acc-payroll-group"
              value={payrollGroup}
              onChange={(e) => updateSalaryDetails({ payrollGroup: e.target.value })}
              options={configuredOptions || PAYROLL_GROUP_OPTIONS}
            />
          </RegistrationField>
        );

      case 'accounts.salaryEffectiveDate':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={salaryEffectiveDate}
            htmlFor="acc-salary-effective-date"
            span={span}
          >
            <LocaleDatePicker
              id="acc-salary-effective-date"
              value={salaryEffectiveDate}
              onChange={(val) => updateSalaryDetails({ salaryEffectiveDate: val })}
            />
          </RegistrationField>
        );

      case 'accounts.paymentFrequency':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={paymentFrequency}
            htmlFor="acc-payment-frequency"
            span={span}
          >
            <Select
              id="acc-payment-frequency"
              value={paymentFrequency}
              onChange={(e) => updateSalaryDetails({ paymentFrequency: e.target.value })}
              options={configuredOptions || PAYMENT_FREQUENCY_OPTIONS}
            />
          </RegistrationField>
        );

      case 'accounts.isPfApplicable':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={isPfApplicable}
            hideLabel
            orientation="vertical"
            span="full"
          >
            <Checkbox
              id="acc-pf-applicable"
              label={field.label}
              checked={isPfApplicable}
              onChange={(e) => updateStatutoryDetails({ pfApplicable: e.target.checked })}
            />
          </RegistrationField>
        );

      case 'accounts.isEsiApplicable':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={isEsiApplicable}
            hideLabel
            orientation="vertical"
            span="full"
          >
            <Checkbox
              id="acc-esi-applicable"
              label={field.label}
              checked={isEsiApplicable}
              onChange={(e) => updateStatutoryDetails({ esiApplicable: e.target.checked })}
            />
          </RegistrationField>
        );

      case 'accounts.isPtApplicable':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={isPtApplicable}
            hideLabel
            orientation="vertical"
            span="full"
          >
            <Checkbox
              id="acc-pt-applicable"
              label={field.label}
              checked={isPtApplicable}
              onChange={(e) => updateStatutoryDetails({ ptApplicable: e.target.checked })}
            />
          </RegistrationField>
        );

      case 'accounts.taxRegime':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={taxRegime}
            htmlFor="acc-tax-regime"
            span={span}
          >
            <Select
              id="acc-tax-regime"
              value={taxRegime}
              onChange={(e) => updateStatutoryDetails({ taxRegime: e.target.value })}
              options={configuredOptions || TAX_REGIME_OPTIONS}
            />
          </RegistrationField>
        );

      default:
        return null;
    }
  };

  return (
    <Stack gap="xl">
      <Alert variant="info" title="Bank Account Saved · Payroll Not Configured">
        Bank account details are saved to the employee record. Salary structure and statutory
        elections (PF/ESI/PT/Tax Regime) are not yet persisted by the Payroll module.
      </Alert>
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
