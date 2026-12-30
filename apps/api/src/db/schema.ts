import {
  mysqlTable,
  varchar,
  timestamp,
  mysqlEnum,
  index,
  boolean,
  int,
  decimal,
  uniqueIndex,
  foreignKey,
  json,
  text,
  type AnyMySqlColumn,
} from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';
import type { WeeklyOffConfig } from '../applications/hrms/shifts/utils/weeklyOff.js';

/**
 * Platform: Tenants
 * Top-level customer/account and data-isolation boundary.
 */
export const tenants = mysqlTable('tenants', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  maxCompanies: int('max_companies').notNull().default(5),
  logoUrl: varchar('logo_url', { length: 500 }),
  bannerUrl: varchar('banner_url', { length: 500 }),
  status: mysqlEnum('status', ['active', 'inactive', 'suspended', 'archived'])
    .default('active')
    .notNull(),
  suspendedReason: varchar('suspended_reason', { length: 1000 }),
  suspendedAt: timestamp('suspended_at'),
  reactivatedAt: timestamp('reactivated_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});

/**
 * Organization Masters: Companies
 */
export const companies = mysqlTable(
  'companies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    slug: varchar('slug', { length: 120 }),
    legalName: varchar('legal_name', { length: 255 }),
    businessEmail: varchar('business_email', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 50 }),
    country: varchar('country', { length: 100 }),
    timeZone: varchar('time_zone', { length: 100 }),
    displayName: varchar('display_name', { length: 255 }),
    organizationType: varchar('organization_type', { length: 100 }),
    industry: varchar('industry', { length: 100 }),
    website: varchar('website', { length: 255 }),
    logoUrl: varchar('logo_url', { length: 500 }),
    alternateEmail: varchar('alternate_email', { length: 255 }),
    alternatePhone: varchar('alternate_phone', { length: 50 }),
    addressLine1: varchar('address_line_1', { length: 255 }),
    addressLine2: varchar('address_line_2', { length: 255 }),
    state: varchar('state', { length: 100 }),
    city: varchar('city', { length: 100 }),
    postalCode: varchar('postal_code', { length: 20 }),
    registrationNumber: varchar('registration_number', { length: 100 }),
    currency: varchar('currency', { length: 10 }),
    locale: varchar('locale', { length: 20 }),
    dateFormat: varchar('date_format', { length: 30 }),
    weekStartsOn: varchar('week_starts_on', { length: 20 }),
    financialYearStart: varchar('financial_year_start', { length: 20 }),
    brandingMode: varchar('branding_mode', { length: 30 }).default('initials').notNull(),
    status: mysqlEnum('status', ['active', 'inactive', 'suspended']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_companies_tenant_id').on(table.tenantId),
    index('idx_companies_code').on(table.code),
    uniqueIndex('idx_companies_slug').on(table.slug),
  ],
);

/**
 * Platform: Media Assets
 * Metadata index for all persistent media and documents in the platform.
 */
export const mediaAssets = mysqlTable(
  'media_assets',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    ownerType: mysqlEnum('owner_type', ['tenant', 'company']).notNull(),
    ownerId: varchar('owner_id', { length: 64 }).notNull(),
    assetType: mysqlEnum('asset_type', ['tenant_logo', 'tenant_banner', 'company_logo']).notNull(),
    storageProvider: varchar('storage_provider', { length: 50 }).notNull(),
    storageKey: varchar('storage_key', { length: 500 }).notNull(),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    sizeBytes: int('size_bytes').notNull(),
    width: int('width'),
    height: int('height'),
    status: mysqlEnum('status', ['active', 'archived', 'deleted']).default('active').notNull(),
    createdBy: varchar('created_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_media_assets_tenant_id').on(table.tenantId),
    index('idx_media_assets_owner').on(table.ownerType, table.ownerId),
    index('idx_media_assets_status').on(table.status),
  ],
);

export type MediaAsset = typeof mediaAssets.$inferSelect;
export type NewMediaAsset = typeof mediaAssets.$inferInsert;

/**
 * Organization Masters: Departments
 */
export const departments = mysqlTable(
  'departments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    description: varchar('description', { length: 1000 }),
    businessUnitId: varchar('business_unit_id', { length: 64 }).references(
      (): AnyMySqlColumn => businessUnits.id,
    ),
    divisionId: varchar('division_id', { length: 64 }).references(
      (): AnyMySqlColumn => divisions.id,
    ),
    parentDepartmentId: varchar('parent_department_id', { length: 64 }).references(
      (): AnyMySqlColumn => departments.id,
    ),
    headEmployeeId: varchar('head_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_departments_tenant_company').on(table.tenantId, table.companyId),
    index('idx_departments_business_unit').on(table.businessUnitId),
    index('idx_departments_division').on(table.divisionId),
    index('idx_departments_parent').on(table.parentDepartmentId),
    index('idx_departments_company_code').on(table.companyId, table.code),
    // Functional unique index enforced via migration 0043:
    // uq_departments_company_parent_name ON departments (company_id, (COALESCE(parent_department_id, '__ROOT__')), (LOWER(TRIM(name))))
  ],
);

/**
 * Organization Masters: Designations
 */
export const designations = mysqlTable(
  'designations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    description: varchar('description', { length: 1000 }),
    departmentId: varchar('department_id', { length: 64 }).references(
      (): AnyMySqlColumn => departments.id,
    ),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_designations_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_designations_company_code').on(table.companyId, table.code),
    index('idx_designations_department').on(table.departmentId),
  ],
);

/**
 * Organization Masters: Work Locations
 */
export const locationTypeEnum = mysqlEnum('type', [
  'office',
  'branch',
  'plant_factory',
  'client_site',
  'remote',
  'other',
]);

export const locations = mysqlTable(
  'locations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    type: locationTypeEnum.default('office').notNull(),
    addressLine1: varchar('address_line_1', { length: 255 }),
    addressLine2: varchar('address_line_2', { length: 255 }),
    city: varchar('city', { length: 100 }),
    state: varchar('state', { length: 100 }),
    country: varchar('country', { length: 100 }),
    postalCode: varchar('postal_code', { length: 20 }),
    timezone: varchar('timezone', { length: 100 }),
    description: varchar('description', { length: 1000 }),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_locations_tenant_company').on(table.tenantId, table.companyId),
    index('idx_locations_company').on(table.companyId),
    uniqueIndex('idx_locations_company_code').on(table.companyId, table.code),
  ],
);

/**
 * Organization Masters: Job Levels
 * Seniority / classification tier master within Company.
 */
export const jobLevels = mysqlTable(
  'job_levels',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    rank: int('rank').notNull(),
    description: varchar('description', { length: 1000 }),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_job_levels_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_job_levels_company_code').on(table.companyId, table.code),
    uniqueIndex('idx_job_levels_company_rank').on(table.companyId, table.rank),
    index('idx_job_levels_company_status').on(table.companyId, table.status),
  ],
);

/**
 * Organization Masters: Grades
 * Employment / classification grade master within Company.
 */
export const grades = mysqlTable(
  'grades',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    rank: int('rank').notNull(),
    description: varchar('description', { length: 1000 }),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_grades_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_grades_company_code').on(table.companyId, table.code),
    uniqueIndex('idx_grades_company_rank').on(table.companyId, table.rank),
    index('idx_grades_company_status').on(table.companyId, table.status),
  ],
);

/**
 * Organization Structure: Business Units
 * Optional layer under Company in the organizational hierarchy.
 */
export const businessUnits = mysqlTable(
  'business_units',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    description: varchar('description', { length: 1000 }),
    headEmployeeId: varchar('head_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_business_units_tenant_company').on(table.tenantId, table.companyId),
    index('idx_business_units_company_code').on(table.companyId, table.code),
  ],
);

/**
 * Organization Structure: Divisions
 * Optional layer under Business Unit in the organizational hierarchy.
 */
export const divisions = mysqlTable(
  'divisions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    businessUnitId: varchar('business_unit_id', { length: 64 })
      .notNull()
      .references(() => businessUnits.id),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    description: varchar('description', { length: 1000 }),
    headEmployeeId: varchar('head_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_divisions_tenant_company').on(table.tenantId, table.companyId),
    index('idx_divisions_business_unit').on(table.businessUnitId),
    index('idx_divisions_company_code').on(table.companyId, table.code),
  ],
);

export type BusinessUnit = typeof businessUnits.$inferSelect;
export type NewBusinessUnit = typeof businessUnits.$inferInsert;
export type Division = typeof divisions.$inferSelect;
export type NewDivision = typeof divisions.$inferInsert;

/**
 * HRMS Domain: Onboarding Cases (New Hires)
 * Represents individuals in the onboarding workflow prior to employee record creation.
 * Draft is an OnboardingCase lifecycle state (status = 'draft').
 */
export const onboardingCases = mysqlTable(
  'onboarding_cases',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    departmentId: varchar('department_id', { length: 64 }).references(() => departments.id),
    designationId: varchar('designation_id', { length: 64 }).references(() => designations.id),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id),
    firstName: varchar('first_name', { length: 100 }),
    lastName: varchar('last_name', { length: 100 }),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 50 }),
    joiningDate: varchar('joining_date', { length: 10 }),
    employmentType: mysqlEnum('employment_type', ['full_time', 'part_time', 'contract', 'intern'])
      .default('full_time')
      .notNull(),
    stage: varchar('stage', { length: 50 }).default('preboarding').notNull(),
    status: mysqlEnum('status', ['draft', 'active', 'withdrawn', 'completed'])
      .default('active')
      .notNull(),
    version: int('version').default(1).notNull(),
    draftPayload: json('draft_payload').$type<Record<string, unknown>>(),
    withdrawalReason: varchar('withdrawal_reason', { length: 500 }),
    withdrawnAt: timestamp('withdrawn_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_onboarding_tenant_company').on(table.tenantId, table.companyId),
    index('idx_onboarding_email').on(table.email),
    index('idx_onboarding_stage').on(table.stage),
    index('idx_onboarding_status').on(table.status),
  ],
);

/**
 * HR Settings Domain: Onboarding General Settings
 */
export const onboardingGeneralSettings = mysqlTable(
  'onboarding_general_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    onboardingEnabled: boolean('onboarding_enabled').default(true).notNull(),
    defaultDurationDays: int('default_duration_days').default(30).notNull(),
    idPrefix: varchar('id_prefix', { length: 20 }).default('NH-').notNull(),
    defaultLocationId: varchar('default_location_id', { length: 64 }).references(
      () => locations.id,
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex('idx_onboarding_gen_tenant_company').on(table.tenantId, table.companyId)],
);

/**
 * HR Settings Domain: Onboarding Stage Configurations
 */
export const onboardingStageConfigs = mysqlTable(
  'onboarding_stage_configs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    stageKey: varchar('stage_key', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 255 }),
    displayOrder: int('display_order').default(0).notNull(),
    isRequired: boolean('is_required').default(true).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    isSystem: boolean('is_system').default(true).notNull(),
    isTerminal: boolean('is_terminal').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_onboarding_stages_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_onboarding_stages_key').on(table.tenantId, table.companyId, table.stageKey),
  ],
);

/**
 * HR Settings Domain: Onboarding Field Configurations
 */
export const onboardingFieldConfigs = mysqlTable(
  'onboarding_field_configs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    fieldKey: varchar('field_key', { length: 50 }).notNull(),
    label: varchar('label', { length: 100 }).notNull(),
    isRequired: boolean('is_required').default(false).notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    displayOrder: int('display_order').default(0).notNull(),
    isSystem: boolean('is_system').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_onboarding_fields_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_onboarding_fields_key').on(table.tenantId, table.companyId, table.fieldKey),
  ],
);

/**
 * HR Settings Domain: Onboarding Document Requirements
 */
export const onboardingDocumentRequirements = mysqlTable(
  'onboarding_document_requirements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    documentType: varchar('document_type', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 255 }),
    isRequired: boolean('is_required').default(true).notNull(),
    verificationRequired: boolean('verification_required').default(true).notNull(),
    expiryTracking: boolean('expiry_tracking').default(false).notNull(),
    displayOrder: int('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_onboarding_docs_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_onboarding_docs_type').on(table.tenantId, table.companyId, table.documentType),
  ],
);

/**
 * HR Settings Domain: Onboarding Checklist / Task Templates
 */
export const onboardingChecklistTemplates = mysqlTable(
  'onboarding_checklist_templates',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 150 }).notNull(),
    description: varchar('description', { length: 255 }),
    stageKey: varchar('stage_key', { length: 50 }).notNull(),
    assigneeType: varchar('assignee_type', { length: 50 }).default('hr').notNull(),
    dueOffsetDays: int('due_offset_days').default(0).notNull(),
    isRequired: boolean('is_required').default(true).notNull(),
    displayOrder: int('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_onboarding_checklists_company').on(table.tenantId, table.companyId),
    index('idx_onboarding_checklists_stage').on(table.stageKey),
  ],
);

/**
 * HR Settings Domain: Onboarding Employee Conversion Settings
 */
export const onboardingConversionSettings = mysqlTable(
  'onboarding_conversion_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    autoConvertOnJoining: boolean('auto_convert_on_joining').default(false).notNull(),
    requireDocumentVerification: boolean('require_document_verification').default(true).notNull(),
    requireChecklistCompletion: boolean('require_checklist_completion').default(true).notNull(),
    employeeIdPrefix: varchar('employee_id_prefix', { length: 20 }).default('EMP-').notNull(),
    defaultEmploymentStatus: varchar('default_employment_status', { length: 50 })
      .default('probation')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_onboarding_conv_tenant_company').on(table.tenantId, table.companyId),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;

export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;

export type Department = typeof departments.$inferSelect;
export type NewDepartment = typeof departments.$inferInsert;

export type Designation = typeof designations.$inferSelect;
export type NewDesignation = typeof designations.$inferInsert;

export type Location = typeof locations.$inferSelect;
export type NewLocation = typeof locations.$inferInsert;

export type JobLevel = typeof jobLevels.$inferSelect;
export type NewJobLevel = typeof jobLevels.$inferInsert;

export type Grade = typeof grades.$inferSelect;
export type NewGrade = typeof grades.$inferInsert;

export type OnboardingCase = typeof onboardingCases.$inferSelect;
export type NewOnboardingCase = typeof onboardingCases.$inferInsert;

export type OnboardingGeneralSettings = typeof onboardingGeneralSettings.$inferSelect;
export type NewOnboardingGeneralSettings = typeof onboardingGeneralSettings.$inferInsert;

export type OnboardingStageConfig = typeof onboardingStageConfigs.$inferSelect;
export type NewOnboardingStageConfig = typeof onboardingStageConfigs.$inferInsert;

export type OnboardingFieldConfig = typeof onboardingFieldConfigs.$inferSelect;
export type NewOnboardingFieldConfig = typeof onboardingFieldConfigs.$inferInsert;

export type OnboardingDocumentRequirement = typeof onboardingDocumentRequirements.$inferSelect;
export type NewOnboardingDocumentRequirement = typeof onboardingDocumentRequirements.$inferInsert;

export type OnboardingChecklistTemplate = typeof onboardingChecklistTemplates.$inferSelect;
export type NewOnboardingChecklistTemplate = typeof onboardingChecklistTemplates.$inferInsert;

export type OnboardingConversionSettings = typeof onboardingConversionSettings.$inferSelect;
export type NewOnboardingConversionSettings = typeof onboardingConversionSettings.$inferInsert;

/**
 * HRMS Domain: Onboarding Case Stage & Status History
 * Audit trail for stage progressions, reversions, withdrawals, and completions.
 */
export const onboardingCaseStageHistory = mysqlTable(
  'onboarding_case_stage_history',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    caseId: varchar('case_id', { length: 64 })
      .notNull()
      .references(() => onboardingCases.id),
    fromStage: varchar('from_stage', { length: 50 }),
    toStage: varchar('to_stage', { length: 50 }).notNull(),
    action: mysqlEnum('action', ['transition', 'revert', 'withdraw', 'complete']).notNull(),
    notes: varchar('notes', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_case_history_tenant_company').on(table.tenantId, table.companyId),
    index('idx_case_history_case_id').on(table.caseId),
    index('idx_case_history_created_at').on(table.createdAt),
  ],
);

export type OnboardingCaseStageHistory = typeof onboardingCaseStageHistory.$inferSelect;
export type NewOnboardingCaseStageHistory = typeof onboardingCaseStageHistory.$inferInsert;

/**
 * HRMS Domain: Employees
 * Canonical workforce record for employees post-conversion.
 * Invariants: Employee != User != Candidate.
 * user_id is a nullable bridge for future IAM integration.
 */
export const employees = mysqlTable(
  'employees',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeNumber: varchar('employee_number', { length: 50 }).notNull(),
    userId: varchar('user_id', { length: 64 }),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 50 }),
    departmentId: varchar('department_id', { length: 64 }).references(() => departments.id),
    designationId: varchar('designation_id', { length: 64 }).references(() => designations.id),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id),
    reportingManagerId: varchar('reporting_manager_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    joiningDate: varchar('joining_date', { length: 10 }).notNull(),
    confirmedJoiningDate: varchar('confirmed_joining_date', { length: 10 }),
    probationEndDate: varchar('probation_end_date', { length: 10 }),
    confirmationDate: varchar('confirmation_date', { length: 10 }),
    lastWorkingDate: varchar('last_working_date', { length: 10 }),
    // Employment terms captured at hire (Registration → General)
    sourceOfHire: mysqlEnum('source_of_hire', [
      'direct_applicant',
      'referral',
      'agency',
      'campus',
      'linkedin',
      'other',
    ]),
    referralCode: varchar('referral_code', { length: 50 }),
    referredByEmployeeId: varchar('referred_by_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    noticePeriodDays: int('notice_period_days'),
    contractEndDate: varchar('contract_end_date', { length: 10 }),
    employmentType: mysqlEnum('employment_type', ['full_time', 'part_time', 'contract', 'intern'])
      .default('full_time')
      .notNull(),
    employmentStatus: mysqlEnum('employment_status', [
      'pending_activation',
      'active',
      'probation',
      'notice',
      'terminated',
      'suspended',
      'resigned',
    ])
      .default('pending_activation')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_employees_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_employees_company_emp_no').on(
      table.tenantId,
      table.companyId,
      table.employeeNumber,
    ),
    uniqueIndex('idx_employees_company_ref_code').on(
      table.tenantId,
      table.companyId,
      table.referralCode,
    ),
    index('idx_employees_email').on(table.tenantId, table.companyId, table.email),
    index('idx_employees_department').on(table.departmentId),
    index('idx_employees_designation').on(table.designationId),
    index('idx_employees_location').on(table.locationId),
    index('idx_employees_user_id').on(table.userId),
    index('idx_employees_reporting_manager').on(table.reportingManagerId),
    index('idx_employees_referred_by').on(table.referredByEmployeeId),
  ],
);

export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;

/*
 * HRMS Domain: Employee record details (canonical, employee-owned).
 * Every row is tenant/company scoped and belongs to exactly one employee.
 * One-to-one details are keyed by employee_id; repeatable records have their
 * own id. These hold the employee's CURRENT HR record — not a snapshot of the
 * onboarding registration form.
 */

/** Personal details and personal contact/address (one per employee). */
export const employeePersonalDetails = mysqlTable(
  'employee_personal_details',
  {
    employeeId: varchar('employee_id', { length: 64 })
      .primaryKey()
      .references(() => employees.id),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    middleName: varchar('middle_name', { length: 100 }),
    preferredName: varchar('preferred_name', { length: 100 }),
    gender: varchar('gender', { length: 50 }),
    dateOfBirth: varchar('date_of_birth', { length: 10 }),
    maritalStatus: varchar('marital_status', { length: 50 }),
    bloodGroup: varchar('blood_group', { length: 10 }),
    nationality: varchar('nationality', { length: 100 }),
    nativeLanguage: varchar('native_language', { length: 100 }),
    fatherName: varchar('father_name', { length: 200 }),
    guardianName: varchar('guardian_name', { length: 200 }),
    personalEmail: varchar('personal_email', { length: 255 }),
    homePhone: varchar('home_phone', { length: 50 }),
    businessPhone: varchar('business_phone', { length: 50 }),
    workPhone: varchar('work_phone', { length: 50 }),
    // Current Address
    addressStreet: varchar('address_street', { length: 255 }),
    addressLine2: varchar('address_line_2', { length: 255 }),
    addressCity: varchar('address_city', { length: 100 }),
    addressDistrict: varchar('address_district', { length: 100 }),
    addressState: varchar('address_state', { length: 100 }),
    addressPostalCode: varchar('address_postal_code', { length: 20 }),
    addressCountry: varchar('address_country', { length: 100 }),
    // Permanent Address
    isPermanentSameAsCurrent: boolean('is_permanent_same_as_current').default(true).notNull(),
    permanentAddressStreet: varchar('permanent_address_street', { length: 255 }),
    permanentAddressLine2: varchar('permanent_address_line_2', { length: 255 }),
    permanentAddressCity: varchar('permanent_address_city', { length: 100 }),
    permanentAddressDistrict: varchar('permanent_address_district', { length: 100 }),
    permanentAddressState: varchar('permanent_address_state', { length: 100 }),
    permanentAddressPostalCode: varchar('permanent_address_postal_code', { length: 20 }),
    permanentAddressCountry: varchar('permanent_address_country', { length: 100 }),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_emp_personal_tenant_company').on(table.tenantId, table.companyId)],
);

/** Family members (repeatable). */
export const employeeFamilyMembers = mysqlTable(
  'employee_family_members',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    name: varchar('name', { length: 200 }).notNull(),
    relationship: varchar('relationship', { length: 50 }).notNull(),
    dateOfBirth: varchar('date_of_birth', { length: 10 }),
    phone: varchar('phone', { length: 50 }),
    sortOrder: int('sort_order').default(0).notNull(),
  },
  (table) => [
    index('idx_emp_family_tenant_company').on(table.tenantId, table.companyId),
    index('idx_emp_family_employee').on(table.employeeId),
  ],
);

/** Nominees (repeatable; shares total at most 100%). */
export const employeeNominees = mysqlTable(
  'employee_nominees',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    name: varchar('name', { length: 200 }).notNull(),
    relationship: varchar('relationship', { length: 50 }).notNull(),
    sharePercentage: int('share_percentage').notNull(),
    sortOrder: int('sort_order').default(0).notNull(),
  },
  (table) => [
    index('idx_emp_nominee_tenant_company').on(table.tenantId, table.companyId),
    index('idx_emp_nominee_employee').on(table.employeeId),
  ],
);

/** Academic qualifications / education records (repeatable). */
export const employeeEducations = mysqlTable(
  'employee_educations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    qualificationLevel: varchar('qualification_level', { length: 100 }).notNull(),
    degreeCourse: varchar('degree_course', { length: 200 }),
    specialisation: varchar('specialisation', { length: 200 }),
    institution: varchar('institution', { length: 255 }).notNull(),
    yearOfPassing: varchar('year_of_passing', { length: 10 }),
    score: varchar('score', { length: 50 }),
    sortOrder: int('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_edu_tenant_company').on(table.tenantId, table.companyId),
    index('idx_emp_edu_employee').on(table.employeeId),
  ],
);

/** Emergency contacts (primary and optional secondary). */
export const employeeEmergencyContacts = mysqlTable(
  'employee_emergency_contacts',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    priority: mysqlEnum('priority', ['primary', 'secondary']).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    relationship: varchar('relationship', { length: 50 }).notNull(),
    phone: varchar('phone', { length: 50 }).notNull(),
    email: varchar('email', { length: 255 }),
    address: varchar('address', { length: 500 }),
    isPrivate: boolean('is_private').default(false).notNull(),
  },
  (table) => [
    index('idx_emp_emergency_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_emp_emergency_employee_priority').on(table.employeeId, table.priority),
  ],
);

/** Salary bank account (one per employee). Account numbers are masked in API responses. */
export const employeeBankAccounts = mysqlTable(
  'employee_bank_accounts',
  {
    employeeId: varchar('employee_id', { length: 64 })
      .primaryKey()
      .references(() => employees.id),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    accountHolderName: varchar('account_holder_name', { length: 200 }).notNull(),
    accountNumber: varchar('account_number', { length: 34 }).notNull(),
    ifscCode: varchar('ifsc_code', { length: 11 }).notNull(),
    bankName: varchar('bank_name', { length: 200 }).notNull(),
    branchName: varchar('branch_name', { length: 200 }),
    bankLocation: varchar('bank_location', { length: 200 }),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_emp_bank_tenant_company').on(table.tenantId, table.companyId)],
);

/** Skills (repeatable). Examiner/verifier/mentor are employees of the same company. */
export const employeeSkills = mysqlTable(
  'employee_skills',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    skillName: varchar('skill_name', { length: 200 }).notNull(),
    skillType: varchar('skill_type', { length: 50 }).notNull(),
    proficiency: mysqlEnum('proficiency', [
      'Beginner',
      'Intermediate',
      'Advanced',
      'Expert',
    ]).notNull(),
    level: varchar('level', { length: 50 }),
    assessedOn: varchar('assessed_on', { length: 10 }),
    yearsOfExperience: int('years_of_experience'),
    examinerEmployeeId: varchar('examiner_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    verifiedByEmployeeId: varchar('verified_by_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    mentorEmployeeId: varchar('mentor_employee_id', { length: 64 }).references(
      (): AnyMySqlColumn => employees.id,
    ),
    sortOrder: int('sort_order').default(0).notNull(),
  },
  (table) => [
    index('idx_emp_skill_tenant_company').on(table.tenantId, table.companyId),
    index('idx_emp_skill_employee').on(table.employeeId),
  ],
);

/** Assigned working hours (one per employee; Registration → Working Hours). */
export const employeeWorkSchedules = mysqlTable(
  'employee_work_schedules',
  {
    employeeId: varchar('employee_id', { length: 64 })
      .primaryKey()
      .references(() => employees.id),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    workingCalendar: varchar('working_calendar', { length: 100 }),
    workSchedule: varchar('work_schedule', { length: 100 }),
    shiftId: varchar('shift_id', { length: 64 }),
    workingDays: json('working_days').$type<string[]>().notNull(),
    startTime: varchar('start_time', { length: 5 }).notNull(),
    endTime: varchar('end_time', { length: 5 }).notNull(),
    breakMinutes: int('break_minutes').default(0).notNull(),
    lunchMinutes: int('lunch_minutes').default(0).notNull(),
    timeZone: varchar('time_zone', { length: 64 }),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_emp_work_tenant_company').on(table.tenantId, table.companyId)],
);

export type EmployeePersonalDetails = typeof employeePersonalDetails.$inferSelect;
export type EmployeeFamilyMember = typeof employeeFamilyMembers.$inferSelect;
export type EmployeeNominee = typeof employeeNominees.$inferSelect;
export type EmployeeEducation = typeof employeeEducations.$inferSelect;
export type EmployeeEmergencyContact = typeof employeeEmergencyContacts.$inferSelect;
export type EmployeeBankAccount = typeof employeeBankAccounts.$inferSelect;
export type EmployeeSkill = typeof employeeSkills.$inferSelect;
export type EmployeeWorkSchedule = typeof employeeWorkSchedules.$inferSelect;

/**
 * HRMS Domain: Employee Administration — Employee Actions
 * Persistent employment actions (job changes, probation decisions, transfers,
 * status changes, separations) performed on existing employees.
 * Canonical employee fields change only when an action is applied; the action
 * row is preserved as employment history.
 */
export const employeeActions = mysqlTable(
  'employee_actions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    actionType: mysqlEnum('action_type', [
      'department_change',
      'designation_change',
      'reporting_manager_change',
      'employment_type_change',
      'confirm_employee',
      'extend_probation',
      'location_transfer',
      'employment_status_change',
      'resignation',
      'termination',
    ]).notNull(),
    status: mysqlEnum('status', ['pending', 'applied', 'cancelled']).default('pending').notNull(),
    effectiveDate: varchar('effective_date', { length: 10 }).notNull(),
    reason: varchar('reason', { length: 1000 }).notNull(),
    /** Typed change set (EmployeeActionChangeSet): old/new values captured at request time. */
    changeData: json('change_data').notNull(),
    /** Nullable until platform authentication supplies an authenticated actor. */
    requestedBy: varchar('requested_by', { length: 64 }),
    cancellationReason: varchar('cancellation_reason', { length: 1000 }),
    appliedAt: timestamp('applied_at'),
    cancelledAt: timestamp('cancelled_at'),
    version: int('version').default(1).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_employee_actions_tenant_company').on(table.tenantId, table.companyId),
    index('idx_employee_actions_employee').on(table.employeeId),
    index('idx_employee_actions_type_status').on(table.actionType, table.status),
  ],
);

export type EmployeeAction = typeof employeeActions.$inferSelect;
export type NewEmployeeAction = typeof employeeActions.$inferInsert;

/**
 * HRMS Domain: Employee Administration — Action History
 * Append-only audit trail of employee action lifecycle events.
 */
export const employeeActionHistory = mysqlTable(
  'employee_action_history',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    actionId: varchar('action_id', { length: 64 })
      .notNull()
      .references(() => employeeActions.id),
    event: mysqlEnum('event', ['created', 'updated', 'applied', 'cancelled']).notNull(),
    fromStatus: varchar('from_status', { length: 20 }),
    toStatus: varchar('to_status', { length: 20 }).notNull(),
    notes: varchar('notes', { length: 1000 }),
    /** Nullable until platform authentication supplies an authenticated actor. */
    actor: varchar('actor', { length: 64 }),
    createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_employee_action_history_tenant_company').on(table.tenantId, table.companyId),
    index('idx_employee_action_history_action').on(table.actionId),
  ],
);

export type EmployeeActionHistory = typeof employeeActionHistory.$inferSelect;
export type NewEmployeeActionHistory = typeof employeeActionHistory.$inferInsert;

/**
 * HRMS Domain: Documents — Employee Documents
 * The ONE canonical store for employee documents across the employee
 * lifecycle (Administration → Documents). Onboarding-collected documents are
 * expected to feed into this table. Supports optional binary file storage via
 * the platform storage provider (`attachment_*` columns).
 */
export const employeeDocuments = mysqlTable(
  'employee_documents',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    category: mysqlEnum('category', [
      'personal_identity',
      'address_proof',
      'education',
      'previous_employment',
      'bank_payroll',
      'tax_other',
    ]).notNull(),
    documentName: varchar('document_name', { length: 150 }).notNull(),
    documentNumber: varchar('document_number', { length: 100 }),
    attachmentName: varchar('attachment_name', { length: 255 }),
    attachmentMimeType: varchar('attachment_mime_type', { length: 100 }),
    attachmentSizeBytes: int('attachment_size_bytes'),
    attachmentStorageKey: varchar('attachment_storage_key', { length: 500 }),
    status: mysqlEnum('status', [
      'pending',
      'under_review',
      'verified',
      'rejected',
      'resubmission_required',
      'expired',
    ])
      .default('pending')
      .notNull(),
    expiryDate: varchar('expiry_date', { length: 10 }),
    verificationRemarks: varchar('verification_remarks', { length: 1000 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_employee_documents_tenant_company').on(table.tenantId, table.companyId),
    index('idx_employee_documents_employee').on(table.employeeId),
    index('idx_employee_documents_status').on(table.status),
    index('idx_employee_documents_expiry').on(table.expiryDate),
    index('idx_employee_documents_attachment_key').on(table.attachmentStorageKey),
  ],
);

export type EmployeeDocument = typeof employeeDocuments.$inferSelect;
export type NewEmployeeDocument = typeof employeeDocuments.$inferInsert;

/**
 * HR Settings Domain: Form Engine — company customisation of a system form.
 *
 * System form definitions (forms, sections, fields, defaults) ship in code.
 * A company's customisation is stored in three tables, keyed by the stable
 * form / section / field keys, and resolved on read:
 *   resolved form = system definition + field overrides + custom fields
 * (see docs/architecture/FORM-ENGINE.md). The system form is never copied.
 *
 * No created_by / updated_by yet: requests carry no authenticated user
 * (development context only). Add them with authentication.
 */

/**
 * One row per (company, system form) once the company first saves the form.
 * `version` is the optimistic-concurrency token for editor saves: a save
 * must present the version it was based on (0 = never saved) and increments it.
 * Hard delete only (nothing references it; losing it = "never customised").
 */
export const formCustomizations = mysqlTable(
  'form_customizations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    formKey: varchar('form_key', { length: 100 }).notNull(),
    version: int('version').default(1).notNull(),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_form_customizations_key').on(table.tenantId, table.companyId, table.formKey),
  ],
);

export type FormCustomization = typeof formCustomizations.$inferSelect;

/**
 * A company's overrides of one SYSTEM field of a system form.
 *
 * - A row exists only while at least one property differs from the system
 *   definition.
 * - Every override column is nullable: NULL = inherit the system default, so a
 *   later BEZENT change to that default still reaches the company.
 * - `sort_order` positions the field within its (fixed) section; it is set for
 *   every field of a section whose layout the company changed, NULL otherwise.
 * - Hard delete (no soft delete): removing a row returns the field to the
 *   system default; nothing references these rows.
 */
export const formFieldOverrides = mysqlTable(
  'form_field_overrides',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    formKey: varchar('form_key', { length: 100 }).notNull(),
    fieldKey: varchar('field_key', { length: 100 }).notNull(),
    isEnabled: boolean('is_enabled'),
    isRequired: boolean('is_required'),
    label: varchar('label', { length: 100 }),
    description: varchar('description', { length: 500 }),
    width: mysqlEnum('width', ['half', 'full']),
    sortOrder: int('sort_order'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_form_field_overrides_key').on(
      table.tenantId,
      table.companyId,
      table.formKey,
      table.fieldKey,
    ),
  ],
);

export type FormFieldOverride = typeof formFieldOverrides.$inferSelect;
export type NewFormFieldOverride = typeof formFieldOverrides.$inferInsert;

/**
 * Company-owned CUSTOM field definitions added to a system form.
 *
 * - `field_key` is a generated, permanent key (`custom.<32 hex>`).
 * - Definitions only: values are NOT stored here and never as columns on
 *   `employees` (value storage is a separate, later table — see FORM-ENGINE.md).
 * - Hard delete while no values exist; once value storage lands, deletion of a
 *   field with values must become an archive (status) instead.
 */
export const formCustomFields = mysqlTable(
  'form_custom_fields',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    formKey: varchar('form_key', { length: 100 }).notNull(),
    fieldKey: varchar('field_key', { length: 100 }).notNull(),
    sectionKey: varchar('section_key', { length: 100 }).notNull(),
    fieldType: mysqlEnum('field_type', [
      'single_line',
      'multi_line',
      'email',
      'phone',
      'number',
      'decimal',
      'dropdown',
      'radio',
      'checkbox',
      'multi_select',
      'date',
      'time',
      'datetime',
      'file_upload',
    ]).notNull(),
    label: varchar('label', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    isEnabled: boolean('is_enabled').notNull(),
    isRequired: boolean('is_required').notNull(),
    width: mysqlEnum('width', ['half', 'full']).notNull(),
    sortOrder: int('sort_order').notNull(),
    config: json('config').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_form_custom_fields_key').on(
      table.tenantId,
      table.companyId,
      table.formKey,
      table.fieldKey,
    ),
  ],
);

export type FormCustomField = typeof formCustomFields.$inferSelect;
export type NewFormCustomField = typeof formCustomFields.$inferInsert;

/**
 * A company-owned, fully custom form (e.g. "Contractor Intake"), distinct from
 * BEZENT's system forms (Employee Registration, Candidate Intake). Only its
 * identity lives here — its sections and fields live entirely in
 * `form_customizations.metadata.customSections` and `form_custom_fields`,
 * the same place a system form's own additions already live, keyed by this
 * row's `form_key`.
 * Hard delete only (nothing references it beyond those two, formKey-keyed
 * tables, which are cleaned up alongside it).
 */
export const customForms = mysqlTable(
  'custom_forms',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    formKey: varchar('form_key', { length: 100 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    status: mysqlEnum('status', ['active', 'archived']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_custom_forms_key').on(table.tenantId, table.companyId, table.formKey),
    index('idx_custom_forms_company').on(table.tenantId, table.companyId, table.status),
  ],
);

export type CustomForm = typeof customForms.$inferSelect;
export type NewCustomForm = typeof customForms.$inferInsert;

/**
 * Platform: Tenant Details (Extension of canonical Tenants table)
 * Stores extended profile information: code, contact email, contact phone.
 */
export const tenantDetails = mysqlTable(
  'tenant_details',
  {
    tenantId: varchar('tenant_id', { length: 64 })
      .primaryKey()
      .references(() => tenants.id),
    code: varchar('code', { length: 50 }).notNull(),
    contactEmail: varchar('contact_email', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 50 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex('idx_tenant_details_code').on(table.code)],
);

export type TenantDetail = typeof tenantDetails.$inferSelect;
export type NewTenantDetail = typeof tenantDetails.$inferInsert;

/**
 * Platform: Users (ADR-009 User != Employee)
 * Authentication identity and platform access credentials.
 */
export const users = mysqlTable(
  'users',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    salt: varchar('salt', { length: 64 }).notNull(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    phone: varchar('phone', { length: 50 }),
    status: mysqlEnum('status', ['active', 'inactive', 'suspended']).default('active').notNull(),
    isSuperAdmin: boolean('is_super_admin').default(false).notNull(),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_users_email').on(table.email),
    index('idx_users_status').on(table.status),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

/**
 * Platform: Company Memberships & Role Assignments
 * Associates users with tenants and legal company entities with explicit roles.
 */
export const memberships = mysqlTable(
  'memberships',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    userId: varchar('user_id', { length: 64 })
      .notNull()
      .references(() => users.id),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    role: mysqlEnum('role', ['company_admin', 'hr_manager', 'employee', 'user']).notNull(),
    status: mysqlEnum('status', ['active', 'inactive', 'revoked']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_memberships_user').on(table.userId),
    index('idx_memberships_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_memberships_user_company_role').on(table.userId, table.companyId, table.role),
  ],
);

export type Membership = typeof memberships.$inferSelect;
export type NewMembership = typeof memberships.$inferInsert;

/**
 * Platform: Tenant Administrators
 * Represents explicit, tenant-level administrative authority.
 * A Tenant Admin has authority over the tenant and all companies within it
 * without requiring individual company_admin memberships.
 */
export const tenantAdmins = mysqlTable(
  'tenant_admins',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: mysqlEnum('status', ['active', 'inactive', 'revoked']).default('active').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    jobTitle: varchar('job_title', { length: 100 }),
    primaryTenantScope: varchar('primary_tenant_scope', { length: 64 }).generatedAlwaysAs(
      sql`(CASE WHEN \`is_primary\` = 1 AND \`status\` = 'active' THEN \`tenant_id\` ELSE NULL END)`,
      { mode: 'virtual' },
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_tenant_admins_tenant').on(table.tenantId),
    index('idx_tenant_admins_user').on(table.userId),
    index('idx_tenant_admins_status').on(table.status),
    uniqueIndex('idx_tenant_admins_tenant_user').on(table.tenantId, table.userId),
    uniqueIndex('idx_tenant_admins_single_primary').on(table.primaryTenantScope),
  ],
);

export type TenantAdmin = typeof tenantAdmins.$inferSelect;
export type NewTenantAdmin = typeof tenantAdmins.$inferInsert;

/**
 * Platform: Roles (ADR-017)
 * A role is a named collection of permissions. System roles ship with BEZENT
 * (tenant_id / company_id NULL, is_system = true, permissions defined in code);
 * custom roles belong to one company and keep their permissions in
 * `role_permissions`. `code` is the stable internal identifier.
 * No hard delete while assigned: roles are deactivated through `status`.
 */
export const roles = mysqlTable(
  'roles',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }),
    companyId: varchar('company_id', { length: 64 }).references(() => companies.id),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    /** Business application the role belongs to; NULL = company administration. */
    moduleCode: mysqlEnum('module_code', ['hrms', 'crm', 'project_management']),
    isSystem: boolean('is_system').default(false).notNull(),
    status: mysqlEnum('status', ['active', 'inactive']).default('active').notNull(),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_roles_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_roles_company_code').on(table.tenantId, table.companyId, table.code),
  ],
);

export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;

/**
 * Platform: Custom Role Permissions (ADR-017)
 * Maps a company custom role to permission identifiers from the code-defined
 * catalog. Hard delete: rows are replaced as a set when a role is edited;
 * the change itself is recorded in audit_logs.
 */
export const rolePermissions = mysqlTable(
  'role_permissions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    roleId: varchar('role_id', { length: 64 })
      .notNull()
      .references(() => roles.id),
    permissionId: varchar('permission_id', { length: 100 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_role_permissions_tenant_company').on(table.tenantId, table.companyId),
    uniqueIndex('idx_role_permissions_role_perm').on(table.roleId, table.permissionId),
  ],
);

export type RolePermission = typeof rolePermissions.$inferSelect;
export type NewRolePermission = typeof rolePermissions.$inferInsert;

/**
 * Platform: Role Assignments (ADR-017)
 * Grants a role to a User within exactly one company. A User may hold many
 * roles per company; a role held in one company never applies to another.
 * Revocation is a status change (kept as access history).
 */
export const roleAssignments = mysqlTable(
  'role_assignments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    userId: varchar('user_id', { length: 64 })
      .notNull()
      .references(() => users.id),
    roleId: varchar('role_id', { length: 64 })
      .notNull()
      .references(() => roles.id),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    status: mysqlEnum('status', ['active', 'revoked']).default('active').notNull(),
    assignedBy: varchar('assigned_by', { length: 64 }),
    revokedBy: varchar('revoked_by', { length: 64 }),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_role_assignments_tenant_company').on(table.tenantId, table.companyId),
    index('idx_role_assignments_user').on(table.userId),
    index('idx_role_assignments_role').on(table.roleId),
    uniqueIndex('idx_role_assignments_user_company_role').on(
      table.userId,
      table.companyId,
      table.roleId,
    ),
  ],
);

export type RoleAssignment = typeof roleAssignments.$inferSelect;
export type NewRoleAssignment = typeof roleAssignments.$inferInsert;

/**
 * Platform: Company User Invitations
 * Manages secure, expiring tokens for inviting users to specific companies.
 */
export const invitations = mysqlTable(
  'invitations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    role: mysqlEnum('role', ['company_admin', 'hr_manager', 'employee', 'user']).notNull(),
    authorityType: mysqlEnum('authority_type', ['tenant_admin', 'company_role'])
      .default('company_role')
      .notNull(),
    isPrimaryAdmin: boolean('is_primary_admin').default(false).notNull(),
    token: varchar('token', { length: 255 }).notNull(),
    invitedByUserId: varchar('invited_by_user_id', { length: 64 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    status: mysqlEnum('status', ['pending', 'accepted', 'expired', 'cancelled'])
      .default('pending')
      .notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    acceptedAt: timestamp('accepted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_invitations_token').on(table.token),
    index('idx_invitations_tenant_company').on(table.tenantId, table.companyId),
    index('idx_invitations_email').on(table.email),
    index('idx_invitations_status').on(table.status),
  ],
);

export type Invitation = typeof invitations.$inferSelect;
export type NewInvitation = typeof invitations.$inferInsert;

/**
 * Platform: Sessions & Auth Tokens
 * Persisted sessions with explicit expiration and revocation.
 * `token` holds the SHA-256 hex digest of the bearer token (ADR-018); the raw
 * token is only ever held by the client. Sessions created before ADR-018 hold
 * the raw token and remain valid until they expire.
 */
export const sessions = mysqlTable(
  'sessions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    token: varchar('token', { length: 255 }).notNull(),
    userId: varchar('user_id', { length: 64 })
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_sessions_token').on(table.token),
    index('idx_sessions_user').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ],
);

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;

/**
 * Platform: Email OTP login challenges (ADR-018)
 * One row per code request. The code itself is never stored, only an HMAC
 * digest. `user_id` and `code_digest` are NULL when the email matched no
 * active account: the row still exists, counts attempts and locks exactly like
 * a real challenge, so responses never reveal whether an account exists.
 * Rows are kept (status) as security history; no hard delete.
 */
export const authOtpChallenges = mysqlTable(
  'auth_otp_challenges',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    userId: varchar('user_id', { length: 64 }).references(() => users.id),
    email: varchar('email', { length: 255 }).notNull(),
    codeDigest: varchar('code_digest', { length: 64 }),
    status: mysqlEnum('status', ['pending', 'consumed', 'locked', 'expired'])
      .default('pending')
      .notNull(),
    attempts: int('attempts').default(0).notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    requestIp: varchar('request_ip', { length: 64 }),
    createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_otp_email_created').on(table.email, table.createdAt),
    index('idx_otp_ip_created').on(table.requestIp, table.createdAt),
    index('idx_otp_user').on(table.userId),
  ],
);

export type AuthOtpChallenge = typeof authOtpChallenges.$inferSelect;

/**
 * Platform: Development email outbox (ADR-018)
 * Written only by the `outbox` email transport (development and tests); the
 * API refuses to start in production unless SMTP is configured. Hard delete is
 * acceptable: nothing references these rows.
 */
export const emailOutbox = mysqlTable(
  'email_outbox',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    recipient: varchar('recipient', { length: 255 }).notNull(),
    subject: varchar('subject', { length: 255 }).notNull(),
    bodyText: varchar('body_text', { length: 4000 }).notNull(),
    createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_email_outbox_recipient').on(table.recipient, table.createdAt)],
);

export type EmailOutboxMessage = typeof emailOutbox.$inferSelect;

/**
 * Platform: Tenant Module Entitlements
 * Configures application module access (HRMS, CRM, Project Management) per customer.
 */
export const tenantModules = mysqlTable(
  'tenant_modules',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }),
    moduleCode: mysqlEnum('module_code', ['hrms', 'crm', 'project_management']).notNull(),
    status: mysqlEnum('status', ['enabled', 'disabled']).default('enabled').notNull(),
    enabledAt: timestamp('enabled_at').defaultNow().notNull(),
    disabledAt: timestamp('disabled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_tenant_modules_tenant').on(table.tenantId),
    uniqueIndex('idx_tenant_modules_tenant_company_module').on(
      table.tenantId,
      table.companyId,
      table.moduleCode,
    ),
  ],
);

export type TenantModule = typeof tenantModules.$inferSelect;
export type NewTenantModule = typeof tenantModules.$inferInsert;

/**
 * Platform: Commercial Subscription Plans
 * Application-specific subscription plans (HRMS, CRM, PM) with seat constraints and tier metadata.
 */
export const plans = mysqlTable(
  'plans',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    applicationCode: mysqlEnum('application_code', ['hrms', 'crm', 'project_management']).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    tier: varchar('tier', { length: 50 }).notNull(),
    status: mysqlEnum('status', ['active', 'deprecated', 'draft']).default('active').notNull(),
    version: int('version').default(1).notNull(),
    defaultSeats: int('default_seats').default(10).notNull(),
    minSeats: int('min_seats').default(1).notNull(),
    maxSeats: int('max_seats'),
    trialEligible: boolean('trial_eligible').default(true).notNull(),
    trialDurationDays: int('trial_duration_days').default(14).notNull(),
    isCustom: boolean('is_custom').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_plans_app_code').on(table.applicationCode, table.code),
    index('idx_plans_app_status').on(table.applicationCode, table.status),
  ],
);

export type Plan = typeof plans.$inferSelect;
export type NewPlan = typeof plans.$inferInsert;

/**
 * Platform: Plan Commercial Prices
 * Price per seat/interval kept separate from entitlement definitions.
 */
export const planPrices = mysqlTable(
  'plan_prices',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    planId: varchar('plan_id', { length: 64 })
      .notNull()
      .references(() => plans.id),
    currency: varchar('currency', { length: 10 }).notNull(),
    billingInterval: mysqlEnum('billing_interval', ['monthly', 'annual', 'quarterly', 'custom'])
      .default('monthly')
      .notNull(),
    amountMinorUnits: int('amount_minor_units').notNull(),
    effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
    effectiveTo: timestamp('effective_to'),
    status: mysqlEnum('status', ['active', 'deprecated']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_plan_prices_plan_curr_interval').on(
      table.planId,
      table.currency,
      table.billingInterval,
      table.status,
    ),
  ],
);

export type PlanPrice = typeof planPrices.$inferSelect;
export type NewPlanPrice = typeof planPrices.$inferInsert;

/**
 * Platform: Plan-Derived Entitlements
 * Defines which functional modules or capability limits are included in a plan.
 */
export const planEntitlements = mysqlTable(
  'plan_entitlements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    planId: varchar('plan_id', { length: 64 })
      .notNull()
      .references(() => plans.id),
    applicationCode: mysqlEnum('application_code', ['hrms', 'crm', 'project_management']).notNull(),
    moduleCode: varchar('module_code', { length: 100 }).notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    limits: json('limits').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_plan_entitlements_plan_mod').on(table.planId, table.moduleCode),
    index('idx_plan_entitlements_app').on(table.applicationCode),
  ],
);

export type PlanEntitlement = typeof planEntitlements.$inferSelect;
export type NewPlanEntitlement = typeof planEntitlements.$inferInsert;

/**
 * Platform: Tenant Subscriptions
 * Tracks active and historical commercial subscriptions per tenant and application.
 * Prevents conflicting simultaneously active subscriptions while preserving historical records.
 */
export const tenantSubscriptions = mysqlTable(
  'tenant_subscriptions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id),
    companyId: varchar('company_id', { length: 64 }).references(() => companies.id),
    applicationCode: mysqlEnum('application_code', ['hrms', 'crm', 'project_management']).notNull(),
    planId: varchar('plan_id', { length: 64 })
      .notNull()
      .references(() => plans.id),
    status: mysqlEnum('status', [
      'pending_activation',
      'active',
      'trial',
      'past_due',
      'suspended',
      'cancelled',
      'expired',
    ])
      .default('active')
      .notNull(),
    accessMode: mysqlEnum('access_mode', ['trial', 'paid']).default('paid').notNull(),
    billingCycle: mysqlEnum('billing_cycle', ['monthly', 'annual', 'quarterly', 'custom'])
      .default('monthly')
      .notNull(),
    licensedSeats: int('licensed_seats').default(10).notNull(),
    scheduledActivationAt: timestamp('scheduled_activation_at'),
    activatedAt: timestamp('activated_at'),
    trialStartsAt: timestamp('trial_starts_at'),
    trialEndsAt: timestamp('trial_ends_at'),
    currentPeriodStartsAt: timestamp('current_period_starts_at'),
    currentPeriodEndsAt: timestamp('current_period_ends_at'),
    cancelledAt: timestamp('cancelled_at'),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    renewsAt: timestamp('renews_at'),
    autoRenew: boolean('auto_renew').default(true).notNull(),
    version: int('version').default(1).notNull(),
    activeSubscriptionScope: varchar('active_subscription_scope', {
      length: 128,
    }).generatedAlwaysAs(
      sql`(CASE WHEN \`status\` IN ('active', 'trial') THEN CONCAT(\`tenant_id\`, ':', \`application_code\`) ELSE NULL END)`,
      { mode: 'stored' },
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_tenant_subscriptions_active_scope').on(table.activeSubscriptionScope),
    index('idx_tenant_subscriptions_tenant_app').on(table.tenantId, table.applicationCode),
    index('idx_tenant_subscriptions_plan').on(table.planId),
    index('idx_tenant_subscriptions_status').on(table.status),
  ],
);

export type TenantSubscription = typeof tenantSubscriptions.$inferSelect;
export type NewTenantSubscription = typeof tenantSubscriptions.$inferInsert;

/**
 * Platform: Tenant Entitlement Overrides
 * Auditable, time-bounded Super Admin overrides for specific capabilities.
 */
export const tenantEntitlementOverrides = mysqlTable(
  'tenant_entitlement_overrides',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id),
    companyId: varchar('company_id', { length: 64 }).references(() => companies.id),
    applicationCode: mysqlEnum('application_code', ['hrms', 'crm', 'project_management']).notNull(),
    moduleCode: varchar('module_code', { length: 100 }).notNull(),
    overrideType: mysqlEnum('override_type', ['enable', 'disable', 'limit'])
      .default('enable')
      .notNull(),
    overrideValue: json('override_value').$type<Record<string, unknown>>(),
    reason: varchar('reason', { length: 500 }).notNull(),
    authorizedByUserId: varchar('authorized_by_user_id', { length: 64 })
      .notNull()
      .references(() => users.id),
    validFrom: timestamp('valid_from').defaultNow().notNull(),
    validUntil: timestamp('valid_until'),
    revokedAt: timestamp('revoked_at'),
    revokedByUserId: varchar('revoked_by_user_id', { length: 64 }).references(() => users.id),
    revocationReason: varchar('revocation_reason', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_entitlement_overrides_tenant_mod').on(
      table.tenantId,
      table.applicationCode,
      table.moduleCode,
    ),
    index('idx_entitlement_overrides_valid').on(table.tenantId, table.validUntil),
  ],
);

export type TenantEntitlementOverride = typeof tenantEntitlementOverrides.$inferSelect;
export type NewTenantEntitlementOverride = typeof tenantEntitlementOverrides.$inferInsert;

/**
 * Platform: Tenant Lifecycle Events
 * Audit trail of tenant lifecycle state transitions with reasons and actors.
 */
export const tenantLifecycleEvents = mysqlTable(
  'tenant_lifecycle_events',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id),
    eventType: mysqlEnum('event_type', [
      'created',
      'activated',
      'suspended',
      'reactivated',
      'terminated',
      'status_changed',
    ]).notNull(),
    previousStatus: varchar('previous_status', { length: 50 }),
    newStatus: varchar('new_status', { length: 50 }).notNull(),
    reason: varchar('reason', { length: 1000 }),
    actorUserId: varchar('actor_user_id', { length: 64 }).references(() => users.id),
    actorEmail: varchar('actor_email', { length: 255 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_lifecycle_tenant_created').on(table.tenantId, table.createdAt),
    index('idx_lifecycle_event_type').on(table.eventType),
  ],
);

export type TenantLifecycleEvent = typeof tenantLifecycleEvents.$inferSelect;
export type NewTenantLifecycleEvent = typeof tenantLifecycleEvents.$inferInsert;

/**
 * Platform: Provisioning Jobs
 * Persistent step-by-step state tracking for customer onboarding and asynchronous retries.
 */
export const provisioningJobs = mysqlTable(
  'provisioning_jobs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 })
      .notNull()
      .references(() => tenants.id),
    companyId: varchar('company_id', { length: 64 }).references(() => companies.id),
    jobType: mysqlEnum('job_type', [
      'tenant_creation',
      'subscription_activation',
      'module_provisioning',
      'admin_handoff',
    ])
      .default('tenant_creation')
      .notNull(),
    status: mysqlEnum('status', ['pending', 'in_progress', 'completed', 'failed'])
      .default('pending')
      .notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    attemptCount: int('attempt_count').default(1).notNull(),
    maxAttempts: int('max_attempts').default(3).notNull(),
    retryEligible: boolean('retry_eligible').default(true).notNull(),
    nextAttemptAt: timestamp('next_attempt_at'),
    stepState: json('step_state').$type<Record<string, unknown>>().notNull(),
    errorCode: varchar('error_code', { length: 100 }),
    lastError: varchar('last_error', { length: 2000 }),
    workerId: varchar('worker_id', { length: 100 }),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_prov_jobs_idempotency').on(table.idempotencyKey),
    index('idx_prov_jobs_tenant').on(table.tenantId),
    index('idx_prov_jobs_status').on(table.status),
  ],
);

export type ProvisioningJob = typeof provisioningJobs.$inferSelect;
export type NewProvisioningJob = typeof provisioningJobs.$inferInsert;

/**
 * Platform: Transactional Outbox
 * Guarantees reliable publishing of business events post-commit.
 */
export const transactionalOutbox = mysqlTable(
  'transactional_outbox',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    aggregateType: varchar('aggregate_type', { length: 50 }).notNull(),
    aggregateId: varchar('aggregate_id', { length: 64 }).notNull(),
    eventType: varchar('event_type', { length: 100 }).notNull(),
    payload: json('payload').$type<Record<string, unknown>>().notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    status: mysqlEnum('status', ['pending', 'published', 'failed', 'dead_letter'])
      .default('pending')
      .notNull(),
    attemptCount: int('attempt_count').default(0).notNull(),
    maxAttempts: int('max_attempts').default(5).notNull(),
    nextAttemptAt: timestamp('next_attempt_at'),
    lastError: varchar('last_error', { length: 2000 }),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_outbox_idempotency').on(table.idempotencyKey),
    index('idx_outbox_status_next').on(table.status, table.nextAttemptAt),
    index('idx_outbox_aggregate').on(table.aggregateType, table.aggregateId),
  ],
);

export type TransactionalOutboxMessage = typeof transactionalOutbox.$inferSelect;
export type NewTransactionalOutboxMessage = typeof transactionalOutbox.$inferInsert;

/**
 * Platform: Administrative Audit Logs
 * Comprehensive administrative audit trail with actor, action, target, and change metadata.
 */
export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    actorEmail: varchar('actor_email', { length: 255 }),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 50 }).notNull(),
    targetId: varchar('target_id', { length: 64 }).notNull(),
    tenantId: varchar('tenant_id', { length: 64 }),
    companyId: varchar('company_id', { length: 64 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_actor').on(table.actorUserId),
    index('idx_audit_logs_target').on(table.targetType, table.targetId),
    index('idx_audit_logs_tenant_company').on(table.tenantId, table.companyId),
    index('idx_audit_logs_action').on(table.action),
    index('idx_audit_logs_created_at').on(table.createdAt),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Attendance
 */
export const employeeAttendance = mysqlTable(
  'employee_attendance',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    date: varchar('date', { length: 10 }).notNull(),
    checkInTime: varchar('check_in_time', { length: 10 }),
    checkOutTime: varchar('check_out_time', { length: 10 }),
    status: mysqlEnum('status', [
      'present',
      'absent',
      'half_day',
      'on_leave',
      'holiday',
      'incomplete',
      'weekly_off',
    ])
      .default('present')
      .notNull(),
    processingState: mysqlEnum('processing_state', [
      'incomplete',
      'pending_review',
      'provisional',
      'finalized',
      'locked',
    ])
      .default('finalized')
      .notNull(),
    workLocation: varchar('work_location', { length: 100 }).default('office').notNull(),
    notes: varchar('notes', { length: 500 }),
    workedMinutes: int('worked_minutes').default(0).notNull(),
    lateMinutes: int('late_minutes').default(0).notNull(),
    earlyMinutes: int('early_minutes').default(0).notNull(),
    isLate: boolean('is_late').default(false).notNull(),
    isEarlyExit: boolean('is_early_exit').default(false).notNull(),
    isMissingPunch: boolean('is_missing_punch').default(false).notNull(),
    isRegularized: boolean('is_regularized').default(false).notNull(),
    shiftScheduleRef: varchar('shift_schedule_ref', { length: 100 }),
    calculationMetadata: json('calculation_metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_att_tenant_company').on(table.tenantId, table.companyId),
    index('idx_emp_att_employee').on(table.employeeId),
    index('idx_emp_att_date').on(table.date),
    uniqueIndex('idx_emp_att_emp_date').on(
      table.tenantId,
      table.companyId,
      table.employeeId,
      table.date,
    ),
  ],
);

export type EmployeeAttendance = typeof employeeAttendance.$inferSelect;
export type NewEmployeeAttendance = typeof employeeAttendance.$inferInsert;

/**
 * HRMS Domain: Attendance — Punch Event History (Raw Logs)
 */
export const attendancePunches = mysqlTable(
  'attendance_punches',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 }).references(() => employees.id),
    rawIdentifier: varchar('raw_identifier', { length: 100 }),
    punchTime: timestamp('punch_time').notNull(),
    workday: varchar('workday', { length: 10 }),
    punchType: mysqlEnum('punch_type', ['in', 'out', 'break_in', 'break_out', 'auto', 'unknown'])
      .default('in')
      .notNull(),
    source: mysqlEnum('source', ['web', 'mobile', 'biometric', 'manual', 'api', 'kiosk', 'import'])
      .default('web')
      .notNull(),
    deviceMetadata: json('device_metadata').$type<Record<string, unknown>>(),
    workLocation: varchar('work_location', { length: 100 }).default('office').notNull(),
    notes: varchar('notes', { length: 500 }),
    isDuplicate: boolean('is_duplicate').default(false).notNull(),
    validationStatus: mysqlEnum('validation_status', [
      'pending',
      'valid',
      'duplicate',
      'invalid',
      'needs_review',
      'unmatched',
    ])
      .default('valid')
      .notNull(),
    validationReason: varchar('validation_reason', { length: 255 }),
    processingState: mysqlEnum('processing_state', [
      'received',
      'processing',
      'processed',
      'failed',
      'retry_pending',
    ])
      .default('processed')
      .notNull(),
    processingError: varchar('processing_error', { length: 500 }),
    retryCount: int('retry_count').default(0).notNull(),
    investigationStatus: mysqlEnum('investigation_status', [
      'none',
      'open',
      'assigned',
      'in_review',
      'resolved',
      'closed',
    ])
      .default('none')
      .notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    investigationNotes: varchar('investigation_notes', { length: 1000 }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_punches_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_punches_employee').on(table.employeeId),
    index('idx_att_punches_time').on(table.punchTime),
    index('idx_att_punches_workday').on(table.workday),
    index('idx_att_punches_validation').on(table.validationStatus),
    index('idx_att_punches_processing').on(table.processingState),
  ],
);

export type AttendancePunch = typeof attendancePunches.$inferSelect;
export type NewAttendancePunch = typeof attendancePunches.$inferInsert;

/**
 * HRMS Domain: Attendance — Punch Event Lifecycle & Investigation Audit Log
 */
export const attendancePunchAudits = mysqlTable(
  'attendance_punch_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    punchId: varchar('punch_id', { length: 64 }).notNull(),
    action: mysqlEnum('action', [
      'ingested',
      'validated',
      'processed',
      'retry_attempted',
      'investigation_opened',
      'investigation_assigned',
      'investigation_resolved',
      'identity_mapped',
    ]).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    details: json('details').$type<Record<string, unknown>>(),
    notes: varchar('notes', { length: 1000 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_punch_audits_tenant_punch').on(table.tenantId, table.punchId),
    index('idx_att_punch_audits_created').on(table.createdAt),
  ],
);

export type AttendancePunchAudit = typeof attendancePunchAudits.$inferSelect;
export type NewAttendancePunchAudit = typeof attendancePunchAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — Exceptions & Anomalies Case Management
 */
export const attendanceExceptions = mysqlTable(
  'attendance_exceptions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    employeeId: varchar('employee_id', { length: 64 }),
    workday: varchar('workday', { length: 10 }),
    exceptionType: mysqlEnum('exception_type', [
      'missing_in',
      'missing_out',
      'late_arrival',
      'early_exit',
      'insufficient_hours',
      'shift_mismatch',
      'duplicate_punch',
      'unmatched_employee',
      'invalid_punch',
      'device_sync_failure',
      'leave_conflict',
      'on_duty_conflict',
      'regularization_conflict',
    ]).notNull(),
    severity: mysqlEnum('severity', ['critical', 'high', 'medium', 'low'])
      .default('medium')
      .notNull(),
    source: mysqlEnum('source', [
      'biometric',
      'web',
      'mobile',
      'kiosk',
      'import',
      'engine',
      'leave_system',
      'od_system',
      'regularization_system',
      'system',
    ])
      .default('engine')
      .notNull(),
    sourceRecordType: varchar('source_record_type', { length: 50 }).notNull(),
    sourceRecordId: varchar('source_record_id', { length: 64 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    status: mysqlEnum('status', [
      'open',
      'assigned',
      'in_review',
      'pending_action',
      'resolved',
      'closed',
    ])
      .default('open')
      .notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    assignedQueue: varchar('assigned_queue', { length: 64 }),
    pendingActionReason: varchar('pending_action_reason', { length: 255 }),
    pendingActionAwaitedFrom: varchar('pending_action_awaited_from', { length: 64 }),
    resolutionType: varchar('resolution_type', { length: 64 }),
    resolutionNotes: text('resolution_notes'),
    resolutionEvidence: json('resolution_evidence').$type<Record<string, unknown>>(),
    resolvedAt: timestamp('resolved_at'),
    resolvedByUserId: varchar('resolved_by_user_id', { length: 64 }),
    closedAt: timestamp('closed_at'),
    closedByUserId: varchar('closed_by_user_id', { length: 64 }),
    detectedAt: timestamp('detected_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_exc_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_exc_employee').on(table.employeeId),
    index('idx_att_exc_workday').on(table.workday),
    index('idx_att_exc_status').on(table.status),
    index('idx_att_exc_severity').on(table.severity),
    index('idx_att_exc_type').on(table.exceptionType),
    index('idx_att_exc_detected').on(table.detectedAt),
    index('idx_att_exc_assigned').on(table.assignedTo),
    uniqueIndex('idx_att_exc_dedup').on(
      table.tenantId,
      table.companyId,
      table.sourceRecordType,
      table.sourceRecordId,
      table.exceptionType,
    ),
  ],
);

export type AttendanceException = typeof attendanceExceptions.$inferSelect;
export type NewAttendanceException = typeof attendanceExceptions.$inferInsert;

/**
 * HRMS Domain: Attendance — Exception Case Audit History
 */
export const attendanceExceptionAudits = mysqlTable(
  'attendance_exception_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    exceptionId: varchar('exception_id', { length: 64 }).notNull(),
    action: mysqlEnum('action', [
      'detected',
      'assigned',
      'reassigned',
      'status_transitioned',
      'severity_overridden',
      'pending_action_marked',
      'note_added',
      'resolution_verified',
      'resolved',
      'closed',
      'reopened',
    ]).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    oldState: json('old_state').$type<Record<string, unknown>>(),
    newState: json('new_state').$type<Record<string, unknown>>(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_exc_aud_tenant_comp_exc').on(table.tenantId, table.companyId, table.exceptionId),
    index('idx_att_exc_aud_created').on(table.createdAt),
  ],
);

export type AttendanceExceptionAudit = typeof attendanceExceptionAudits.$inferSelect;
export type NewAttendanceExceptionAudit = typeof attendanceExceptionAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — Attendance Policies
 */
export const attendancePolicies = mysqlTable(
  'attendance_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    policyName: varchar('policy_name', { length: 100 }).notNull(),
    version: int('version').default(1).notNull(),
    status: mysqlEnum('status', ['draft', 'published', 'archived']).default('published').notNull(),
    description: varchar('description', { length: 500 }),
    scope: mysqlEnum('scope', ['company', 'department', 'employee']).default('company').notNull(),
    scopeId: varchar('scope_id', { length: 64 }),
    overridesPriority: int('overrides_priority').default(0).notNull(),
    captureMethods: json('capture_methods').$type<string[]>().notNull(),
    breakDeductionMethod: mysqlEnum('break_deduction_method', ['scheduled', 'actual', 'none'])
      .default('scheduled')
      .notNull(),
    enableLateTracking: boolean('enable_late_tracking').default(true).notNull(),
    gracePeriodMinutes: int('grace_period_minutes').default(15).notNull(),
    enableEarlyExitTracking: boolean('enable_early_exit_tracking').default(true).notNull(),
    halfDayThresholdHours: decimal('half_day_threshold_hours', { precision: 4, scale: 2 })
      .default('4.00')
      .notNull(),
    fullDayThresholdHours: decimal('full_day_threshold_hours', { precision: 4, scale: 2 })
      .default('8.00')
      .notNull(),
    missingPunchPolicy: mysqlEnum('missing_punch_policy', [
      'mark_absent',
      'half_day',
      'flag_exception',
      'none',
    ])
      .default('flag_exception')
      .notNull(),
    allowRegularization: boolean('allow_regularization').default(true).notNull(),
    regularizationCutoffDays: int('regularization_cutoff_days').default(7).notNull(),
    requiresApproval: boolean('requires_approval').default(true).notNull(),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    penaltyRules: json('penalty_rules').$type<Record<string, unknown>>(),
    odRules: json('od_rules').$type<Record<string, unknown>>(),
    classificationRules: json('classification_rules').$type<Record<string, unknown>>(),
    /**
     * Department and employee overrides: the inheritable fields this override
     * sets; every other field is inherited. Null means every field (rows saved
     * before the list existed). Unused on company policies (audit ATT-09).
     */
    overriddenFields: json('overridden_fields').$type<string[]>(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_policy_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_policy_active').on(table.isActive),
    index('idx_att_policy_scope').on(table.scope, table.scopeId),
  ],
);

export type AttendancePolicy = typeof attendancePolicies.$inferSelect;
export type NewAttendancePolicy = typeof attendancePolicies.$inferInsert;

/**
 * HRMS Domain: Attendance — General Settings
 */
export const attendanceGeneralSettings = mysqlTable(
  'attendance_general_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    timezone: varchar('timezone', { length: 100 }).default('UTC').notNull(),
    dayBoundaryTime: varchar('day_boundary_time', { length: 8 }).default('00:00:00').notNull(),
    trackingStartDate: varchar('tracking_start_date', { length: 10 })
      .default('2026-01-01')
      .notNull(),
    processingMode: mysqlEnum('processing_mode', ['realtime', 'daily_batch', 'manual'])
      .default('realtime')
      .notNull(),
    manualEntryAllowed: boolean('manual_entry_allowed').default(true).notNull(),
    employeeVisibility: mysqlEnum('employee_visibility', ['self_only', 'department', 'company'])
      .default('self_only')
      .notNull(),
    defaultHistoryViewDays: int('default_history_view_days').default(30).notNull(),
    alertPreferences: json('alert_preferences').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_gen_settings_company').on(table.companyId),
    index('idx_att_gen_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceGeneralSettings = typeof attendanceGeneralSettings.$inferSelect;
export type NewAttendanceGeneralSettings = typeof attendanceGeneralSettings.$inferInsert;

/**
 * HRMS Domain: Attendance — Regularization Settings
 */
export const attendanceRegularizationSettings = mysqlTable(
  'attendance_regularization_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    allowedCorrectionTypes: json('allowed_correction_types').$type<string[]>(),
    submissionWindowDays: int('submission_window_days').default(7).notNull(),
    maxRequestsPerMonth: int('max_requests_per_month').default(3).notNull(),
    requireReason: boolean('require_reason').default(true).notNull(),
    requireEvidence: boolean('require_evidence').default(false).notNull(),
    approvalHierarchy: mysqlEnum('approval_hierarchy', [
      'manager_only',
      'hr_only',
      'manager_then_hr',
      'auto_approve',
    ])
      .default('manager_then_hr')
      .notNull(),
    autoApproveGraceMinutes: int('auto_approve_grace_minutes').default(0).notNull(),
    blockOnPayrollLock: boolean('block_on_payroll_lock').default(true).notNull(),
    allowWithdrawal: boolean('allow_withdrawal').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_reg_settings_company').on(table.companyId),
    index('idx_att_reg_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceRegularizationSettings = typeof attendanceRegularizationSettings.$inferSelect;
export type NewAttendanceRegularizationSettings =
  typeof attendanceRegularizationSettings.$inferInsert;

/**
 * HRMS Domain: Attendance — Regularization Requests V1.0
 */
export const attendanceRegularizations = mysqlTable(
  'attendance_regularizations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    requestNumber: varchar('request_number', { length: 32 }).notNull(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    workday: varchar('workday', { length: 10 }).notNull(),
    requestType: mysqlEnum('request_type', [
      'missing_in',
      'missing_out',
      'incorrect_time',
      'status_correction',
      'worked_hours',
      'both_missing',
      'wrong_direction',
    ]).notNull(),
    approvalStatus: mysqlEnum('approval_status', [
      'draft',
      'submitted',
      'under_review',
      'awaiting_info',
      'approved',
      'rejected',
      'cancelled',
    ])
      .default('submitted')
      .notNull(),
    applicationStatus: mysqlEnum('application_status', [
      'not_applicable',
      'pending_application',
      'applied',
      'failed',
      'blocked',
    ])
      .default('not_applicable')
      .notNull(),
    source: mysqlEnum('source', ['web', 'ess', 'mobile', 'system', 'biometric', 'kiosk', 'import'])
      .default('web')
      .notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    assignedQueue: varchar('assigned_queue', { length: 64 }),
    assignedAt: timestamp('assigned_at'),
    relatedExceptionId: varchar('related_exception_id', { length: 64 }),
    targetPunchId: varchar('target_punch_id', { length: 64 }),
    targetPunchDirection: varchar('target_punch_direction', { length: 20 }),
    recordedCheckIn: varchar('recorded_check_in', { length: 19 }),
    recordedCheckOut: varchar('recorded_check_out', { length: 19 }),
    recordedStatus: varchar('recorded_status', { length: 50 }),
    proposedCheckIn: varchar('proposed_check_in', { length: 19 }),
    proposedCheckOut: varchar('proposed_check_out', { length: 19 }),
    proposedStatus: varchar('proposed_status', { length: 50 }),
    claimedHours: decimal('claimed_hours', { precision: 4, scale: 2 }),
    reason: varchar('reason', { length: 500 }).notNull(),
    evidenceUrls: json('evidence_urls').$type<string[]>(),
    evidenceAttachments:
      json('evidence_attachments').$type<Array<{ name: string; size: string; url?: string }>>(),
    clarificationRequestedAt: timestamp('clarification_requested_at'),
    clarificationNotes: text('clarification_notes'),
    clarificationProvidedAt: timestamp('clarification_provided_at'),
    clarificationResponse: text('clarification_response'),
    decisionReason: varchar('decision_reason', { length: 500 }),
    decidedByUserId: varchar('decided_by_user_id', { length: 64 }),
    decidedAt: timestamp('decided_at'),
    /** Stage-1 (reporting manager) approver, for two-stage `manager_then_hr` workflows. */
    stage1ApproverUserId: varchar('stage1_approver_user_id', { length: 64 }),
    /** Stage-2 (HR) approver, for two-stage `manager_then_hr` workflows. */
    stage2ApproverUserId: varchar('stage2_approver_user_id', { length: 64 }),
    appliedAt: timestamp('applied_at'),
    applicationError: varchar('application_error', { length: 500 }),
    applicationBlockedReason: varchar('application_blocked_reason', { length: 500 }),
    appliedAdjustmentId: varchar('applied_adjustment_id', { length: 64 }),
    isHighRisk: boolean('is_high_risk').default(false).notNull(),
    riskFactors: json('risk_factors').$type<string[]>(),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_reg_request_num').on(table.companyId, table.requestNumber),
    index('idx_att_reg_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_reg_employee').on(table.employeeId),
    index('idx_att_reg_workday').on(table.workday),
    index('idx_att_reg_appr_status').on(table.approvalStatus),
    index('idx_att_reg_appl_status').on(table.applicationStatus),
    index('idx_att_reg_type').on(table.requestType),
    index('idx_att_reg_assigned').on(table.assignedTo),
    index('idx_att_reg_submitted').on(table.submittedAt),
  ],
);

export type AttendanceRegularization = typeof attendanceRegularizations.$inferSelect;
export type NewAttendanceRegularization = typeof attendanceRegularizations.$inferInsert;

/**
 * HRMS Domain: Attendance — Approved Attendance Adjustments (Audit & Application Ledger)
 */
export const attendanceAdjustments = mysqlTable(
  'attendance_adjustments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    workday: varchar('workday', { length: 10 }).notNull(),
    regularizationId: varchar('regularization_id', { length: 64 }),
    adjustmentType: varchar('adjustment_type', { length: 50 }).notNull(),
    originalCheckIn: varchar('original_check_in', { length: 19 }),
    originalCheckOut: varchar('original_check_out', { length: 19 }),
    originalStatus: varchar('original_status', { length: 50 }),
    originalWorkedMinutes: int('original_worked_minutes').default(0).notNull(),
    adjustedCheckIn: varchar('adjusted_check_in', { length: 19 }),
    adjustedCheckOut: varchar('adjusted_check_out', { length: 19 }),
    adjustedStatus: varchar('adjusted_status', { length: 50 }),
    adjustedWorkedMinutes: int('adjusted_worked_minutes').default(0).notNull(),
    approvedByUserId: varchar('approved_by_user_id', { length: 64 }).notNull(),
    appliedByUserId: varchar('applied_by_user_id', { length: 64 }).notNull(),
    status: mysqlEnum('status', ['applied', 'reverted']).default('applied').notNull(),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_adj_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_adj_employee').on(table.employeeId),
    index('idx_att_adj_workday').on(table.workday),
    index('idx_att_adj_reg_id').on(table.regularizationId),
  ],
);

export type AttendanceAdjustment = typeof attendanceAdjustments.$inferSelect;
export type NewAttendanceAdjustment = typeof attendanceAdjustments.$inferInsert;

/**
 * HRMS Domain: Attendance — Regularization Request Lifecycle & Audit Trail
 */
export const attendanceRegularizationAudits = mysqlTable(
  'attendance_regularization_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    regularizationId: varchar('regularization_id', { length: 64 }).notNull(),
    action: mysqlEnum('action', [
      'created',
      'submitted',
      'assigned',
      'reassigned',
      'review_started',
      'info_requested',
      'info_provided',
      'approved',
      'rejected',
      'cancelled',
      'applied',
      'apply_failed',
      'apply_blocked',
      'recalculated',
    ]).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    oldState: json('old_state').$type<Record<string, unknown>>(),
    newState: json('new_state').$type<Record<string, unknown>>(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_regaud_tenant_comp_reg').on(
      table.tenantId,
      table.companyId,
      table.regularizationId,
    ),
    index('idx_att_regaud_created').on(table.createdAt),
  ],
);

export type AttendanceRegularizationAudit = typeof attendanceRegularizationAudits.$inferSelect;
export type NewAttendanceRegularizationAudit = typeof attendanceRegularizationAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — On-Duty (OD) Requests V1.0
 */
export const attendanceOnDutyRequests = mysqlTable(
  'attendance_on_duty_requests',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    requestNumber: varchar('request_number', { length: 32 }).notNull().default(''),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    odTypeId: varchar('od_type_id', { length: 64 }).notNull(),
    odTypeName: varchar('od_type_name', { length: 100 }).notNull(),
    startDate: varchar('start_date', { length: 10 }).notNull(),
    endDate: varchar('end_date', { length: 10 }).notNull(),
    startTime: varchar('start_time', { length: 8 }),
    endTime: varchar('end_time', { length: 8 }),
    durationType: mysqlEnum('duration_type', ['full_day', 'half_day', 'hourly', 'multi_day'])
      .default('full_day')
      .notNull(),
    halfDaySession: mysqlEnum('half_day_session', ['first_half', 'second_half']),
    durationHours: decimal('duration_hours', { precision: 4, scale: 2 }).default('8.00'),
    reason: varchar('reason', { length: 500 }).notNull(),
    locationOrSite: varchar('location_or_site', { length: 255 }),
    projectReference: varchar('project_reference', { length: 100 }),
    attachmentUrl: varchar('attachment_url', { length: 500 }),
    evidenceAttachments:
      json('evidence_attachments').$type<Array<{ name: string; size: string; url?: string }>>(),
    status: mysqlEnum('status', [
      'draft',
      'submitted',
      'under_review',
      'awaiting_info',
      'approved',
      'rejected',
      'withdrawn',
      'cancelled',
    ])
      .default('submitted')
      .notNull(),
    processingStatus: mysqlEnum('processing_status', [
      'not_applicable',
      'pending',
      'applied',
      'partially_applied',
      'processing_issues',
      'blocked',
      'failed',
    ])
      .default('not_applicable')
      .notNull(),
    currentStage: varchar('current_stage', { length: 50 }).default('pending_manager').notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    assignedAt: timestamp('assigned_at'),
    assignedRole: varchar('assigned_role', { length: 50 }),
    submittedAt: timestamp('submitted_at'),
    submittedByUserId: varchar('submitted_by_user_id', { length: 64 }),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    decisionReason: varchar('decision_reason', { length: 500 }),
    withdrawnAt: timestamp('withdrawn_at'),
    withdrawnReason: varchar('withdrawn_reason', { length: 500 }),
    cancelledAt: timestamp('cancelled_at'),
    cancelledReason: varchar('cancelled_reason', { length: 500 }),
    clarificationRequestedAt: timestamp('clarification_requested_at'),
    clarificationNotes: text('clarification_notes'),
    clarificationProvidedAt: timestamp('clarification_provided_at'),
    clarificationResponse: text('clarification_response'),
    appliedAt: timestamp('applied_at'),
    appliedByUserId: varchar('applied_by_user_id', { length: 64 }),
    processingError: varchar('processing_error', { length: 500 }),
    processingBlockedReason: varchar('processing_blocked_reason', { length: 500 }),
    isHighRisk: boolean('is_high_risk').default(false).notNull(),
    riskFactors: json('risk_factors').$type<string[]>(),
    effectivePolicyVersion: int('effective_policy_version').default(1).notNull(),
    auditMetadata: json('audit_metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_od_tenant_company').on(table.tenantId, table.companyId),
    index('idx_att_od_employee').on(table.employeeId),
    index('idx_att_od_dates').on(table.startDate, table.endDate),
    index('idx_att_od_status').on(table.status),
    index('idx_att_od_processing').on(table.processingStatus),
    index('idx_att_od_assigned').on(table.assignedTo),
    index('idx_att_od_req_num').on(table.companyId, table.requestNumber),
  ],
);

export type AttendanceOnDutyRequest = typeof attendanceOnDutyRequests.$inferSelect;
export type NewAttendanceOnDutyRequest = typeof attendanceOnDutyRequests.$inferInsert;
export type AttendanceOnDutyRequestRecord = AttendanceOnDutyRequest;
export type NewAttendanceOnDutyRequestRecord = NewAttendanceOnDutyRequest;

/**
 * HRMS Domain: Attendance — On-Duty (OD) Per-Workday Tracking
 */
export const attendanceOnDutyWorkdays = mysqlTable(
  'attendance_on_duty_workdays',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    onDutyRequestId: varchar('on_duty_request_id', { length: 64 })
      .notNull()
      .references(() => attendanceOnDutyRequests.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 64 }).notNull(),
    workday: varchar('workday', { length: 10 }).notNull(),
    durationType: mysqlEnum('duration_type', ['full_day', 'half_day', 'hourly'])
      .default('full_day')
      .notNull(),
    durationHours: decimal('duration_hours', { precision: 4, scale: 2 }).default('8.00'),
    halfDaySession: mysqlEnum('half_day_session', ['first_half', 'second_half']),
    creditedStatus: mysqlEnum('credited_status', ['present', 'half_day'])
      .default('present')
      .notNull(),
    creditedWorkedMinutes: int('credited_worked_minutes').default(480).notNull(),
    processingStatus: mysqlEnum('processing_status', [
      'not_applicable',
      'pending',
      'applied',
      'blocked',
      'failed',
    ])
      .default('pending')
      .notNull(),
    appliedAttendanceId: varchar('applied_attendance_id', { length: 64 }),
    errorMessage: varchar('error_message', { length: 500 }),
    blockedReason: varchar('blocked_reason', { length: 500 }),
    appliedAt: timestamp('applied_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_od_workday_lookup').on(table.tenantId, table.companyId, table.workday),
    index('idx_att_od_workday_req').on(table.onDutyRequestId),
    index('idx_att_od_workday_emp').on(table.employeeId),
  ],
);

export type AttendanceOnDutyWorkdayRecord = typeof attendanceOnDutyWorkdays.$inferSelect;
export type NewAttendanceOnDutyWorkdayRecord = typeof attendanceOnDutyWorkdays.$inferInsert;

/**
 * HRMS Domain: Attendance — On-Duty (OD) Audit History
 */
export const attendanceOnDutyAudits = mysqlTable(
  'attendance_on_duty_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    onDutyRequestId: varchar('on_duty_request_id', { length: 64 })
      .notNull()
      .references(() => attendanceOnDutyRequests.id, { onDelete: 'cascade' }),
    action: mysqlEnum('action', [
      'created',
      'submitted',
      'assigned',
      'reassigned',
      'review_started',
      'info_requested',
      'info_provided',
      'approved',
      'rejected',
      'cancelled',
      'withdrawn',
      'applied',
      'apply_failed',
      'apply_blocked',
      'recalculated',
    ]).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    oldState: json('old_state').$type<Record<string, unknown>>(),
    newState: json('new_state').$type<Record<string, unknown>>(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_od_audit_req').on(table.onDutyRequestId),
    index('idx_att_od_audit_created').on(table.createdAt),
  ],
);

export type AttendanceOnDutyAuditRecord = typeof attendanceOnDutyAudits.$inferSelect;
export type NewAttendanceOnDutyAuditRecord = typeof attendanceOnDutyAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — Devices & Hardware Terminals
 */
export const attendanceDevices = mysqlTable(
  'attendance_devices',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id),
    deviceName: varchar('device_name', { length: 100 }).notNull(),
    deviceCode: varchar('device_code', { length: 50 }).notNull(),
    deviceType: mysqlEnum('device_type', [
      'biometric_fingerprint',
      'biometric_facial',
      'rfid_card',
      'mobile_kiosk',
      'web_terminal',
    ])
      .default('biometric_fingerprint')
      .notNull(),
    serialNumber: varchar('serial_number', { length: 100 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    port: int('port'),
    status: mysqlEnum('status', ['online', 'offline', 'disabled', 'testing'])
      .default('offline')
      .notNull(),
    lastHeartbeatAt: timestamp('last_heartbeat_at'),
    firmwareVersion: varchar('firmware_version', { length: 50 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_devices_company_code').on(table.companyId, table.deviceCode),
    index('idx_att_devices_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceDevice = typeof attendanceDevices.$inferSelect;
export type NewAttendanceDevice = typeof attendanceDevices.$inferInsert;

/**
 * HRMS Domain: Attendance — Import & Migration Batches
 */
export const attendanceImportBatches = mysqlTable(
  'attendance_import_batches',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    batchType: mysqlEnum('batch_type', ['raw_punches', 'historical_summary'])
      .default('raw_punches')
      .notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    totalRows: int('total_rows').default(0).notNull(),
    successRows: int('success_rows').default(0).notNull(),
    failedRows: int('failed_rows').default(0).notNull(),
    duplicateRows: int('duplicate_rows').default(0).notNull(),
    status: mysqlEnum('status', ['pending', 'processing', 'completed', 'reversed', 'failed'])
      .default('completed')
      .notNull(),
    importedByUserId: varchar('imported_by_user_id', { length: 64 }),
    columnMapping: json('column_mapping').$type<Record<string, string>>(),
    errorLog: json('error_log').$type<Array<{ row: number; reason: string }>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_att_import_tenant_comp').on(table.tenantId, table.companyId)],
);

export type AttendanceImportBatch = typeof attendanceImportBatches.$inferSelect;
export type NewAttendanceImportBatch = typeof attendanceImportBatches.$inferInsert;

/**
 * HRMS Domain: Attendance — Location & Security Settings
 */
export const attendanceSecuritySettings = mysqlTable(
  'attendance_security_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    enableGps: boolean('enable_gps').default(true).notNull(),
    geofenceConfigs: json('geofence_configs').$type<
      Array<{
        locationId: string;
        name: string;
        latitude: number;
        longitude: number;
        radiusMeters: number;
        enforceStrict: boolean;
      }>
    >(),
    ipAllowlist: json('ip_allowlist').$type<string[]>(),
    enforceIpRestriction: boolean('enforce_ip_restriction').default(false).notNull(),
    enforceDeviceBinding: boolean('enforce_device_binding').default(false).notNull(),
    maxDevicesPerEmployee: int('max_devices_per_employee').default(2).notNull(),
    allowSharedKiosk: boolean('allow_shared_kiosk').default(true).notNull(),
    detectMockLocation: boolean('detect_mock_location').default(true).notNull(),
    detectImpossibleTravel: boolean('detect_impossible_travel').default(true).notNull(),
    rapidPunchThrottlingSeconds: int('rapid_punch_throttling_seconds').default(60).notNull(),
    flagVpnProxy: boolean('flag_vpn_proxy').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_sec_settings_company').on(table.companyId),
    index('idx_att_sec_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceSecuritySettings = typeof attendanceSecuritySettings.$inferSelect;
export type NewAttendanceSecuritySettings = typeof attendanceSecuritySettings.$inferInsert;

/**
 * HRMS Domain: Attendance — Employee Registered Devices (1:1 Device Binding)
 */
export const employeeRegisteredDevices = mysqlTable(
  'employee_registered_devices',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    deviceTokenHash: varchar('device_token_hash', { length: 128 }).notNull(),
    deviceLabel: varchar('device_label', { length: 255 }).notNull(),
    userAgent: varchar('user_agent', { length: 512 }),
    platform: varchar('platform', { length: 64 }),
    status: varchar('status', { length: 32 }).default('active').notNull(),
    registeredAt: timestamp('registered_at').defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
    revokedBy: varchar('revoked_by', { length: 64 }),
    revokeReason: varchar('revoke_reason', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_reg_devices_emp').on(
      table.tenantId,
      table.companyId,
      table.employeeId,
      table.status,
    ),
    index('idx_emp_reg_devices_token').on(table.companyId, table.deviceTokenHash, table.status),
  ],
);

export type EmployeeRegisteredDevice = typeof employeeRegisteredDevices.$inferSelect;
export type NewEmployeeRegisteredDevice = typeof employeeRegisteredDevices.$inferInsert;

/**
 * HRMS Domain: Attendance — Payroll Integration & Period Locking Settings
 */
export const attendancePayrollSettings = mysqlTable(
  'attendance_payroll_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    cycleType: mysqlEnum('cycle_type', ['calendar_month', 'custom_cutoff'])
      .default('calendar_month')
      .notNull(),
    cutoffDay: int('cutoff_day').default(30).notNull(),
    requireApprovalBeforeLock: boolean('require_approval_before_lock').default(true).notNull(),
    autoLockOnCutoff: boolean('auto_lock_on_cutoff').default(false).notNull(),
    blockingSeverity: mysqlEnum('blocking_severity', ['hard_block', 'warning_only'])
      .default('warning_only')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_pay_settings_company').on(table.companyId),
    index('idx_att_pay_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendancePayrollSettings = typeof attendancePayrollSettings.$inferSelect;
export type NewAttendancePayrollSettings = typeof attendancePayrollSettings.$inferInsert;

/**
 * HRMS Domain: Attendance — Attendance Cutoff Periods & Lock Registry
 */
export const attendancePeriods = mysqlTable(
  'attendance_periods',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    periodCode: varchar('period_code', { length: 20 }).notNull(),
    startDate: varchar('start_date', { length: 10 }).notNull(),
    endDate: varchar('end_date', { length: 10 }).notNull(),
    status: mysqlEnum('status', ['open', 'locked', 'finalized']).default('open').notNull(),
    lockedAt: timestamp('locked_at'),
    lockedByUserId: varchar('locked_by_user_id', { length: 64 }),
    finalizedAt: timestamp('finalized_at'),
    finalizedByUserId: varchar('finalized_by_user_id', { length: 64 }),
    unlockedAt: timestamp('unlocked_at'),
    unlockedByUserId: varchar('unlocked_by_user_id', { length: 64 }),
    unlockReason: varchar('unlock_reason', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_periods_comp_code').on(table.companyId, table.periodCode),
    index('idx_att_periods_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendancePeriod = typeof attendancePeriods.$inferSelect;
export type NewAttendancePeriod = typeof attendancePeriods.$inferInsert;

/**
 * HRMS Domain: Attendance — Payroll Handover Export Batches
 */
export const attendancePayrollHandoverBatches = mysqlTable(
  'attendance_payroll_handover_batches',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    periodId: varchar('period_id', { length: 64 })
      .notNull()
      .references(() => attendancePeriods.id),
    batchNumber: varchar('batch_number', { length: 50 }).notNull(),
    totalEmployees: int('total_employees').default(0).notNull(),
    totalPayableDays: decimal('total_payable_days', { precision: 8, scale: 2 })
      .default('0.00')
      .notNull(),
    totalDeductionUnits: decimal('total_deduction_units', { precision: 8, scale: 2 })
      .default('0.00')
      .notNull(),
    exportedFormat: mysqlEnum('exported_format', ['csv', 'json', 'api_push'])
      .default('csv')
      .notNull(),
    status: mysqlEnum('status', ['generated', 'transferred', 'reconciled'])
      .default('generated')
      .notNull(),
    generatedByUserId: varchar('generated_by_user_id', { length: 64 }),
    summarySnapshot: json('summary_snapshot').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_att_handover_tenant_comp').on(table.tenantId, table.companyId)],
);

export type AttendancePayrollHandoverBatch = typeof attendancePayrollHandoverBatches.$inferSelect;
export type NewAttendancePayrollHandoverBatch =
  typeof attendancePayrollHandoverBatches.$inferInsert;

/**
 * HRMS Domain: Attendance — Configuration & Operational Audit Logs
 */
export const attendanceSettingsAuditLogs = mysqlTable(
  'attendance_settings_audit_logs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    category: mysqlEnum('category', [
      'general',
      'policy',
      'regularization',
      'capture_device',
      'location_security',
      'payroll_locking',
    ]).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }),
    entityType: varchar('entity_type', { length: 50 }),
    previousValues: json('previous_values').$type<Record<string, unknown>>(),
    newValues: json('new_values').$type<Record<string, unknown>>(),
    changedByUserId: varchar('changed_by_user_id', { length: 64 }),
    clientIp: varchar('client_ip', { length: 45 }),
    userAgent: varchar('user_agent', { length: 255 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_audit_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_audit_cat').on(table.category),
    index('idx_att_audit_created').on(table.createdAt),
  ],
);

export type AttendanceSettingsAuditLog = typeof attendanceSettingsAuditLogs.$inferSelect;
export type NewAttendanceSettingsAuditLog = typeof attendanceSettingsAuditLogs.$inferInsert;

/**
 * HRMS Domain: Leave — General Settings V1
 */
export interface LeaveGeneralSettingsSnapshot {
  leaveYearCycle: 'calendar_year' | 'financial_year' | 'custom';
  customYearStartDate: string | null;
  goLiveDate: string;
  dayCountingMethod: 'working_days' | 'calendar_days';
  balancePrecision: 'whole_numbers' | 'half' | 'two_decimals';
  balanceRoundingRule: 'nearest' | 'round_up' | 'round_down';
  maxBackdatedDays: number;
  maxAdvanceBookingDays: number;
}

export const leaveGeneralSettings = mysqlTable(
  'leave_general_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    leaveYearCycle: mysqlEnum('leave_year_cycle', ['calendar_year', 'financial_year', 'custom'])
      .default('calendar_year')
      .notNull(),
    customYearStartDate: varchar('custom_year_start_date', { length: 5 }), // 'MM-DD', null if not custom
    goLiveDate: varchar('go_live_date', { length: 10 }).notNull(), // 'YYYY-MM-DD'
    dayCountingMethod: mysqlEnum('day_counting_method', ['working_days', 'calendar_days'])
      .default('working_days')
      .notNull(),
    balancePrecision: mysqlEnum('balance_precision', ['whole_numbers', 'half', 'two_decimals'])
      .default('two_decimals')
      .notNull(),
    balanceRoundingRule: mysqlEnum('balance_rounding_rule', ['nearest', 'round_up', 'round_down'])
      .default('nearest')
      .notNull(),
    maxBackdatedDays: int('max_backdated_days').default(7).notNull(),
    maxAdvanceBookingDays: int('max_advance_booking_days').default(180).notNull(),
    currentVersionNumber: int('current_version_number').default(1).notNull(),
    status: mysqlEnum('status', ['pre_activation', 'activated'])
      .default('pre_activation')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_gen_settings_company').on(table.companyId),
    index('idx_leave_gen_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type LeaveGeneralSettings = typeof leaveGeneralSettings.$inferSelect;
export type NewLeaveGeneralSettings = typeof leaveGeneralSettings.$inferInsert;

/**
 * HRMS Domain: Leave — General Settings Versions V1 (Immutable Append-Only Snapshots)
 */
export const leaveGeneralSettingsVersions = mysqlTable(
  'leave_general_settings_versions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    versionNumber: int('version_number').notNull(),
    effectiveFrom: timestamp('effective_from').notNull(),
    changeReason: varchar('change_reason', { length: 500 }).notNull(),
    settingsPayload: json('settings_payload').$type<LeaveGeneralSettingsSnapshot>().notNull(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_gen_versions_comp_ver').on(table.companyId, table.versionNumber),
    index('idx_leave_gen_versions_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_gen_versions_effective').on(table.companyId, table.effectiveFrom),
  ],
);

export type LeaveGeneralSettingsVersion = typeof leaveGeneralSettingsVersions.$inferSelect;
export type NewLeaveGeneralSettingsVersion = typeof leaveGeneralSettingsVersions.$inferInsert;

/**
 * HRMS Domain: Leave — Leave Types (Production Schema matching MySQL leave_types table)
 */
export const leaveTypes = mysqlTable(
  'leave_types',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 100 }).notNull(),
    code: varchar('code', { length: 20 }).notNull(),
    shortLabel: varchar('short_label', { length: 50 }).notNull(),
    colorToken: varchar('color_token', { length: 30 }).default('warning').notNull(),
    description: text('description'),
    instructions: text('instructions'),
    category: mysqlEnum('category', [
      'paid',
      'unpaid',
      'statutory',
      'special_event',
      'compensatory',
      'optional_holiday',
      'loss_of_pay',
    ])
      .default('paid')
      .notNull(),
    visibleToEmployee: boolean('visible_to_employee').default(true).notNull(),
    isTracked: boolean('is_tracked').default(true).notNull(),
    grantMethod: mysqlEnum('grant_method', [
      'fixed_annual',
      'periodic_accrual',
      'per_days_worked',
      'anniversary',
      'event_based',
      'auto_date',
      'manual_only',
      'formula',
    ])
      .default('fixed_annual')
      .notNull(),
    unit: mysqlEnum('unit', ['days', 'half_days', 'hours']).default('days').notNull(),
    allowHalfDay: boolean('allow_half_day').default(true).notNull(),
    minPerRequest: decimal('min_per_request', { precision: 5, scale: 2 }).default('1.00').notNull(),
    maxPerRequest: decimal('max_per_request', { precision: 5, scale: 2 }),
    maxPerYear: decimal('max_per_year', { precision: 5, scale: 2 }),
    maxConsecutiveDays: int('max_consecutive_days'),
    countWeeklyOff: boolean('count_weekly_off').default(false).notNull(),
    countHolidays: boolean('count_holidays').default(false).notNull(),
    sandwichRuleEnabled: boolean('sandwich_rule_enabled').default(false).notNull(),
    documentRequirement: mysqlEnum('document_requirement', [
      'none',
      'optional',
      'mandatory',
      'mandatory_after_n_days',
    ])
      .default('none')
      .notNull(),
    documentThresholdDays: int('document_threshold_days'),
    certificateType: varchar('certificate_type', { length: 100 }),
    carryForwardEnabled: boolean('carry_forward_enabled').default(false).notNull(),
    encashmentEnabled: boolean('encashment_enabled').default(false).notNull(),
    negativeBalanceEnabled: boolean('negative_balance_enabled').default(false).notNull(),
    negativeBalanceLimit: decimal('negative_balance_limit', { precision: 5, scale: 2 }),
    countsTowardService: boolean('counts_toward_service').default(true).notNull(),
    allowedInProbation: boolean('allowed_in_probation').default(true).notNull(),
    allowedInNoticePeriod: boolean('allowed_in_notice_period').default(false).notNull(),
    genderEligibility: mysqlEnum('gender_eligibility', ['all', 'female', 'male'])
      .default('all')
      .notNull(),
    attendanceStatusCode: varchar('attendance_status_code', { length: 20 }).default('L').notNull(),
    countsAsPresent: boolean('counts_as_present').default(false).notNull(),
    payrollImpact: mysqlEnum('payroll_impact', ['paid', 'unpaid', 'partly_paid'])
      .default('paid')
      .notNull(),
    teamCalendarVisibility: mysqlEnum('team_calendar_visibility', [
      'leave_type',
      'generic_leave',
      'none',
    ])
      .default('generic_leave')
      .notNull(),
    workflowId: varchar('workflow_id', { length: 64 }),
    isActive: boolean('is_active').default(true).notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    effectiveTo: varchar('effective_to', { length: 10 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    weeklyOffTreatment: varchar('weekly_off_treatment', { length: 20 })
      .default('inherit')
      .notNull(),
    holidayTreatment: varchar('holiday_treatment', { length: 20 }).default('inherit').notNull(),
    maxPerMonth: decimal('max_per_month', { precision: 5, scale: 2 }),
  },
  (table) => [
    uniqueIndex('idx_leave_types_company_code').on(table.companyId, table.code),
    index('idx_leave_types_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_types_category').on(table.category),
    index('idx_leave_types_active').on(table.isActive, table.isArchived),
  ],
);

export type LeaveTypeRecord = typeof leaveTypes.$inferSelect;
export type NewLeaveTypeRecord = typeof leaveTypes.$inferInsert;

/**
 * HRMS Domain: Leave — Leave Policies V1
 * Defines organizational leave policies, applicability scopes, effective periods,
 * and associations with supported leave configurations / types.
 */
export const leavePolicies = mysqlTable(
  'leave_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 100 }).notNull(),
    code: varchar('code', { length: 20 }).notNull(),
    description: text('description'),
    status: mysqlEnum('status', ['draft', 'active', 'scheduled', 'archived'])
      .default('draft')
      .notNull(),
    scope: mysqlEnum('scope', ['company', 'department', 'location', 'employment_type', 'custom'])
      .default('company')
      .notNull(),
    scopeId: varchar('scope_id', { length: 64 }),
    scopeName: varchar('scope_name', { length: 100 }),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    effectiveTo: varchar('effective_to', { length: 10 }),
    linkedLeaveTypeIds: json('linked_leave_type_ids').$type<string[]>().notNull(),
    priority: int('priority').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_policies_company_code').on(table.companyId, table.code),
    index('idx_leave_policies_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_policies_status').on(table.status),
    index('idx_leave_policies_scope').on(table.scope, table.scopeId),
    index('idx_leave_policies_effective').on(table.effectiveFrom, table.effectiveTo),
  ],
);

export type LeavePolicyRecord = typeof leavePolicies.$inferSelect;
export type NewLeavePolicyRecord = typeof leavePolicies.$inferInsert;

/**
 * HRMS Domain: Leave — Policy Entitlements V1
 * Authoritative link between a policy and the leave types it grants, with the annual quota.
 * `leave_policies.linked_leave_type_ids` is kept as a read-compatible mirror until P2.
 */
export const leavePolicyEntitlements = mysqlTable(
  'leave_policy_entitlements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    policyId: varchar('policy_id', { length: 64 })
      .notNull()
      .references(() => leavePolicies.id, { onDelete: 'cascade' }),
    leaveTypeId: varchar('leave_type_id', { length: 64 })
      .notNull()
      .references(() => leaveTypes.id),
    annualQuota: decimal('annual_quota', { precision: 6, scale: 2 }), // null = unlimited (untracked types)
    maxPerYearOverride: decimal('max_per_year_override', { precision: 6, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_pol_ent_policy_type').on(table.policyId, table.leaveTypeId),
    index('idx_leave_pol_ent_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_pol_ent_type').on(table.leaveTypeId),
  ],
);

export type LeavePolicyEntitlementRecord = typeof leavePolicyEntitlements.$inferSelect;
export type NewLeavePolicyEntitlementRecord = typeof leavePolicyEntitlements.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Leave Balances
 */
export const employeeLeaveBalances = mysqlTable(
  'employee_leave_balances',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    leaveTypeId: varchar('leave_type_id', { length: 64 })
      .notNull()
      .references(() => leaveTypes.id),
    /** Legacy pre-V1 type; read-only, not written for new balances. */
    leaveType: mysqlEnum('leave_type', ['annual', 'sick', 'casual', 'unpaid']),
    totalDays: decimal('total_days', { precision: 6, scale: 2 }).default('0.00').notNull(),
    usedDays: decimal('used_days', { precision: 6, scale: 2 }).default('0.00').notNull(),
    pendingDays: decimal('pending_days', { precision: 6, scale: 2 }).default('0.00').notNull(),
    /** Portion of totalDays carried in from the previous cycle (may expire). */
    carriedForwardDays: decimal('carried_forward_days', { precision: 6, scale: 2 })
      .default('0.00')
      .notNull(),
    carryForwardExpiresOn: varchar('carry_forward_expires_on', { length: 10 }),
    /** Calendar year in which the leave cycle starts. */
    year: int('year').notNull(),
    cycleStartDate: varchar('cycle_start_date', { length: 10 }).notNull(),
    cycleEndDate: varchar('cycle_end_date', { length: 10 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_leave_bal_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_leave_bal_employee').on(table.employeeId),
    uniqueIndex('idx_emp_leave_bal_type_cycle').on(
      table.companyId,
      table.employeeId,
      table.leaveTypeId,
      table.cycleStartDate,
    ),
  ],
);

export type EmployeeLeaveBalance = typeof employeeLeaveBalances.$inferSelect;
export type NewEmployeeLeaveBalance = typeof employeeLeaveBalances.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Leave Requests
 */
export const employeeLeaveRequests = mysqlTable(
  'employee_leave_requests',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    leaveTypeId: varchar('leave_type_id', { length: 64 })
      .notNull()
      .references(() => leaveTypes.id),
    policyId: varchar('policy_id', { length: 64 }),
    settingsVersionId: varchar('settings_version_id', { length: 64 }),
    workflowId: varchar('workflow_id', { length: 64 }),
    /** Approval level currently awaiting action (null once decided). */
    currentLevel: int('current_level'),
    submittedByUserId: varchar('submitted_by_user_id', { length: 64 }),
    /** Legacy pre-V1 type; read-only, not written for new requests. */
    leaveType: mysqlEnum('leave_type', ['annual', 'sick', 'casual', 'unpaid']),
    startDate: varchar('start_date', { length: 10 }).notNull(),
    endDate: varchar('end_date', { length: 10 }).notNull(),
    totalDays: decimal('total_days', { precision: 5, scale: 2 }).notNull(),
    session: mysqlEnum('session', ['first_half', 'second_half']),
    calculationSnapshot: json('calculation_snapshot').$type<Record<string, unknown>>(),
    reason: varchar('reason', { length: 500 }).notNull(),
    attachmentName: varchar('attachment_name', { length: 255 }),
    attachmentMimeType: varchar('attachment_mime_type', { length: 100 }),
    attachmentSizeBytes: int('attachment_size_bytes'),
    attachmentStorageKey: varchar('attachment_storage_key', { length: 500 }),
    status: mysqlEnum('status', [
      'pending',
      'approved',
      'rejected',
      'cancelled',
      'cancellation_pending',
    ])
      .default('pending')
      .notNull(),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    rejectionReason: varchar('rejection_reason', { length: 500 }),
    cancelledByUserId: varchar('cancelled_by_user_id', { length: 64 }),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    cancelledAt: timestamp('cancelled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_leave_req_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_leave_req_employee').on(table.employeeId),
    index('idx_emp_leave_req_status').on(table.status),
    index('idx_emp_leave_req_dates').on(table.startDate, table.endDate),
    index('idx_emp_leave_req_type').on(table.leaveTypeId),
  ],
);

export type EmployeeLeaveRequest = typeof employeeLeaveRequests.$inferSelect;
export type NewEmployeeLeaveRequest = typeof employeeLeaveRequests.$inferInsert;

/**
 * HRMS Domain: Leave — Balance Ledger V1 (append-only)
 * Every movement of a balance is a transaction; balance rows are the materialised result.
 */
export const leaveBalanceTransactions = mysqlTable(
  'leave_balance_transactions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    employeeId: varchar('employee_id', { length: 64 }).notNull(),
    leaveTypeId: varchar('leave_type_id', { length: 64 }).notNull(),
    balanceId: varchar('balance_id', { length: 64 })
      .notNull()
      .references(() => employeeLeaveBalances.id, { onDelete: 'cascade' }),
    cycleStartDate: varchar('cycle_start_date', { length: 10 }).notNull(),
    txnType: mysqlEnum('txn_type', [
      'opening',
      'accrual',
      'usage_reserve',
      'usage_release',
      'usage_confirm',
      'usage_reversal',
      'adjustment',
      'carry_forward_in',
      'lapse',
      'encashment',
    ]).notNull(),
    days: decimal('days', { precision: 6, scale: 2 }).notNull(),
    referenceType: varchar('reference_type', { length: 30 }),
    referenceId: varchar('reference_id', { length: 64 }),
    reason: varchar('reason', { length: 500 }),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_leave_bal_txn_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_bal_txn_balance').on(table.balanceId),
    index('idx_leave_bal_txn_employee_type').on(
      table.employeeId,
      table.leaveTypeId,
      table.cycleStartDate,
    ),
    index('idx_leave_bal_txn_reference').on(table.referenceType, table.referenceId),
  ],
);

export type LeaveBalanceTransaction = typeof leaveBalanceTransactions.$inferSelect;
export type NewLeaveBalanceTransaction = typeof leaveBalanceTransactions.$inferInsert;

/**
 * HRMS Domain: Leave — Holiday Calendars V1 (Tab 6)
 * A calendar covers one leave year (`year` = calendar year in which the cycle starts) and applies
 * to its mapped locations; employees without a mapped location use the company default calendar.
 */
export const holidayCalendars = mysqlTable(
  'holiday_calendars',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 100 }).notNull(),
    year: int('year').notNull(),
    status: mysqlEnum('status', ['draft', 'published']).default('draft').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    optionalHolidayQuota: int('optional_holiday_quota').default(0).notNull(),
    /** Incremented on every change after publication. */
    revision: int('revision').default(0).notNull(),
    publishedAt: timestamp('published_at'),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_holiday_cal_company_name_year').on(table.companyId, table.name, table.year),
    index('idx_holiday_cal_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_holiday_cal_year_status').on(table.companyId, table.year, table.status),
  ],
);

export type HolidayCalendarRecord = typeof holidayCalendars.$inferSelect;
export type NewHolidayCalendarRecord = typeof holidayCalendars.$inferInsert;

export const holidayCalendarLocations = mysqlTable(
  'holiday_calendar_locations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    calendarId: varchar('calendar_id', { length: 64 })
      .notNull()
      .references(() => holidayCalendars.id, { onDelete: 'cascade' }),
    locationId: varchar('location_id', { length: 64 })
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('idx_holiday_cal_loc_unique').on(table.calendarId, table.locationId),
    index('idx_holiday_cal_loc_location').on(table.companyId, table.locationId),
  ],
);

export const holidays = mysqlTable(
  'holidays',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    calendarId: varchar('calendar_id', { length: 64 })
      .notNull()
      .references(() => holidayCalendars.id, { onDelete: 'cascade' }),
    date: varchar('date', { length: 10 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    type: mysqlEnum('type', ['mandatory', 'optional']).default('mandatory').notNull(),
    description: varchar('description', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_holidays_calendar_date').on(table.calendarId, table.date),
    index('idx_holidays_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type HolidayRecord = typeof holidays.$inferSelect;
export type NewHolidayRecord = typeof holidays.$inferInsert;

/**
 * HRMS Domain: Leave — Approval Workflows V1 (Tab 7)
 */
export interface LeaveApprovalLevel {
  approverType: 'reporting_manager' | 'department_head' | 'hr_role' | 'specific_employee';
  /** Role id for hr_role, employee id for specific_employee. */
  approverRef: string | null;
  slaHours: number;
  onSlaBreach: 'escalate_to_next' | 'notify_only' | 'auto_approve';
}

export const leaveApprovalWorkflows = mysqlTable(
  'leave_approval_workflows',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    isDefault: boolean('is_default').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    levels: json('levels').$type<LeaveApprovalLevel[]>().notNull(),
    autoApproveUpToDays: decimal('auto_approve_up_to_days', { precision: 5, scale: 2 }),
    skipIfApproverIsApplicant: boolean('skip_if_approver_is_applicant').default(true).notNull(),
    fallbackApproverRoleId: varchar('fallback_approver_role_id', { length: 64 }),
    cancellationRequiresApproval: boolean('cancellation_requires_approval')
      .default(false)
      .notNull(),
    allowSelfApprovalForHr: boolean('allow_self_approval_for_hr').default(false).notNull(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_wf_company_name').on(table.companyId, table.name),
    index('idx_leave_wf_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type LeaveApprovalWorkflowRecord = typeof leaveApprovalWorkflows.$inferSelect;
export type NewLeaveApprovalWorkflowRecord = typeof leaveApprovalWorkflows.$inferInsert;

export const leaveRequestApprovals = mysqlTable(
  'leave_request_approvals',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    requestId: varchar('request_id', { length: 64 })
      .notNull()
      .references(() => employeeLeaveRequests.id, { onDelete: 'cascade' }),
    purpose: mysqlEnum('purpose', ['approval', 'cancellation']).default('approval').notNull(),
    level: int('level').notNull(),
    approverEmployeeId: varchar('approver_employee_id', { length: 64 }),
    approverRoleId: varchar('approver_role_id', { length: 64 }),
    /** waiting = a later level not yet reached; pending = awaiting this approver now. */
    action: mysqlEnum('action', [
      'pending',
      'approved',
      'rejected',
      'escalated',
      'skipped',
      'cancelled',
      'waiting',
    ])
      .default('waiting')
      .notNull(),
    actedByUserId: varchar('acted_by_user_id', { length: 64 }),
    comment: varchar('comment', { length: 500 }),
    actedAt: timestamp('acted_at'),
    slaDueAt: timestamp('sla_due_at'),
    slaBreachedAt: timestamp('sla_breached_at'),
    onSlaBreach: mysqlEnum('on_sla_breach', ['escalate_to_next', 'notify_only', 'auto_approve'])
      .default('notify_only')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_leave_req_appr_request').on(table.requestId),
    index('idx_leave_req_appr_queue').on(table.companyId, table.action, table.approverEmployeeId),
    index('idx_leave_req_appr_role').on(table.companyId, table.action, table.approverRoleId),
    index('idx_leave_req_appr_sla').on(table.action, table.slaDueAt),
  ],
);

export type LeaveRequestApprovalRecord = typeof leaveRequestApprovals.$inferSelect;
export type NewLeaveRequestApprovalRecord = typeof leaveRequestApprovals.$inferInsert;

/**
 * HRMS Domain: Leave — Restriction Rules V1 (Tab 5)
 * Append-only: an edit supersedes the current row and inserts version + 1 under the same rule_key.
 */
export const leaveRestrictionRules = mysqlTable(
  'leave_restriction_rules',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    ruleKey: varchar('rule_key', { length: 64 }).notNull(),
    version: int('version').default(1).notNull(),
    ruleType: mysqlEnum('rule_type', [
      'clubbing',
      'blackout',
      'min_notice',
      'min_gap',
      'frequency_cap',
      'team_concurrency',
    ]).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    config: json('config').$type<Record<string, unknown>>().notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    supersededAt: timestamp('superseded_at'),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_restr_key_version').on(table.ruleKey, table.version),
    index('idx_leave_restr_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_leave_restr_current').on(table.companyId, table.ruleType, table.supersededAt),
  ],
);

/**
 * HRMS Domain: Leave — an approver hands their pending leave approvals to a colleague for a date range.
 */
export const leaveApprovalDelegations = mysqlTable(
  'leave_approval_delegations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    delegatorEmployeeId: varchar('delegator_employee_id', { length: 64 }).notNull(),
    delegateEmployeeId: varchar('delegate_employee_id', { length: 64 }).notNull(),
    startDate: varchar('start_date', { length: 10 }).notNull(),
    endDate: varchar('end_date', { length: 10 }).notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_leave_deleg_delegator').on(table.companyId, table.delegatorEmployeeId),
    index('idx_leave_deleg_delegate').on(table.companyId, table.delegateEmployeeId),
  ],
);

export type LeaveApprovalDelegationRecord = typeof leaveApprovalDelegations.$inferSelect;

export type LeaveRestrictionRuleRecord = typeof leaveRestrictionRules.$inferSelect;
export type NewLeaveRestrictionRuleRecord = typeof leaveRestrictionRules.$inferInsert;

/**
 * HRMS Domain: Leave — Accrual & Carry Forward Rules V1 (Tab 4), one row per type per effective date.
 */
export const leaveAccrualRules = mysqlTable(
  'leave_accrual_rules',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    leaveTypeId: varchar('leave_type_id', { length: 64 })
      .notNull()
      .references(() => leaveTypes.id),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    grantMethod: mysqlEnum('grant_method', [
      'upfront_annual',
      'monthly',
      'quarterly',
      'half_yearly',
      'manual_only',
    ])
      .default('upfront_annual')
      .notNull(),
    accrualTiming: mysqlEnum('accrual_timing', ['cycle_start', 'period_start', 'period_end'])
      .default('period_start')
      .notNull(),
    proRataOnJoining: boolean('pro_rata_on_joining').default(true).notNull(),
    joiningCutoffDay: int('joining_cutoff_day').default(15).notNull(),
    proRataOnExit: boolean('pro_rata_on_exit').default(true).notNull(),
    accrueDuringProbation: boolean('accrue_during_probation').default(true).notNull(),
    backcreditAfterProbation: boolean('backcredit_after_probation').default(false).notNull(),
    accrueDuringLop: boolean('accrue_during_lop').default(true).notNull(),
    carryForwardEnabled: boolean('carry_forward_enabled').default(false).notNull(),
    maxCarryForwardDays: decimal('max_carry_forward_days', { precision: 6, scale: 2 }),
    maxAccumulationDays: decimal('max_accumulation_days', { precision: 6, scale: 2 }),
    carryForwardExpiryMonths: int('carry_forward_expiry_months'),
    lapseRemaining: boolean('lapse_remaining').default(true).notNull(),
    encashmentEnabled: boolean('encashment_enabled').default(false).notNull(),
    encashmentTrigger: mysqlEnum('encashment_trigger', ['cycle_end', 'exit', 'both'])
      .default('cycle_end')
      .notNull(),
    minBalanceToRetain: decimal('min_balance_to_retain', { precision: 6, scale: 2 })
      .default('0.00')
      .notNull(),
    maxEncashableDays: decimal('max_encashable_days', { precision: 6, scale: 2 }),
    encashmentBasis: mysqlEnum('encashment_basis', ['basic', 'gross']).default('basic').notNull(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_accrual_type_effective').on(table.leaveTypeId, table.effectiveFrom),
    index('idx_leave_accrual_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type LeaveAccrualRuleRecord = typeof leaveAccrualRules.$inferSelect;
export type NewLeaveAccrualRuleRecord = typeof leaveAccrualRules.$inferInsert;

export const leaveCycleCloseRuns = mysqlTable(
  'leave_cycle_close_runs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    cycleStartDate: varchar('cycle_start_date', { length: 10 }).notNull(),
    cycleEndDate: varchar('cycle_end_date', { length: 10 }).notNull(),
    status: mysqlEnum('status', ['pending', 'reviewed', 'committed'])
      .default('committed')
      .notNull(),
    summary: json('summary').$type<Record<string, unknown>>().notNull(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    committedByUserId: varchar('committed_by_user_id', { length: 64 }),
    committedAt: timestamp('committed_at'),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_cycle_close_company_cycle').on(table.companyId, table.cycleStartDate),
  ],
);
export type LeaveCycleCloseRunRecord = typeof leaveCycleCloseRuns.$inferSelect;
export type NewLeaveCycleCloseRunRecord = typeof leaveCycleCloseRuns.$inferInsert;

export const leaveEncashmentHandovers = mysqlTable(
  'leave_encashment_handovers',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    employeeId: varchar('employee_id', { length: 64 }).notNull(),
    leaveTypeId: varchar('leave_type_id', { length: 64 }).notNull(),
    cycleStartDate: varchar('cycle_start_date', { length: 10 }).notNull(),
    days: decimal('days', { precision: 6, scale: 2 }).notNull(),
    basis: mysqlEnum('basis', ['basic', 'gross']).notNull(),
    trigger: mysqlEnum('trigger', ['cycle_end', 'exit']).notNull(),
    status: mysqlEnum('status', ['pending_payroll', 'processed'])
      .default('pending_payroll')
      .notNull(),
    runId: varchar('run_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_leave_encash_unique').on(
      table.employeeId,
      table.leaveTypeId,
      table.cycleStartDate,
      table.trigger,
    ),
    index('idx_leave_encash_company_status').on(table.companyId, table.status),
  ],
);

/**
 * HRMS Domain: Employee Self-Service (ESS) — Timesheets
 */
export const employeeTimesheets = mysqlTable(
  'employee_timesheets',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    date: varchar('date', { length: 10 }).notNull(),
    projectName: varchar('project_name', { length: 150 }).notNull(),
    taskDescription: varchar('task_description', { length: 500 }).notNull(),
    hours: int('hours').notNull(),
    status: mysqlEnum('status', ['draft', 'submitted', 'approved', 'rejected'])
      .default('draft')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_timesheet_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_timesheet_employee').on(table.employeeId),
    index('idx_emp_timesheet_date').on(table.date),
    index('idx_emp_timesheet_status').on(table.status),
  ],
);

export type EmployeeTimesheet = typeof employeeTimesheets.$inferSelect;
export type NewEmployeeTimesheet = typeof employeeTimesheets.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Employee Requests
 * Handles Profile Changes, Attendance Regularizations, Document Requests, and General Requests.
 */
export const employeeRequests = mysqlTable(
  'employee_requests',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    requestType: mysqlEnum('request_type', [
      'profile_change',
      'attendance_regularization',
      'document_request',
      'general_service',
    ]).notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    details: json('details').$type<Record<string, unknown>>().notNull(),
    status: mysqlEnum('status', ['pending', 'approved', 'rejected', 'cancelled'])
      .default('pending')
      .notNull(),
    reviewerNotes: varchar('reviewer_notes', { length: 500 }),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_requests_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_requests_employee').on(table.employeeId),
    index('idx_emp_requests_type_status').on(table.requestType, table.status),
  ],
);

export type EmployeeRequest = typeof employeeRequests.$inferSelect;
export type NewEmployeeRequest = typeof employeeRequests.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Tasks
 */
export const employeeTasks = mysqlTable(
  'employee_tasks',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    title: varchar('title', { length: 200 }).notNull(),
    description: varchar('description', { length: 500 }),
    dueDate: varchar('due_date', { length: 10 }),
    priority: mysqlEnum('priority', ['low', 'medium', 'high']).default('medium').notNull(),
    status: mysqlEnum('status', ['pending', 'in_progress', 'completed'])
      .default('pending')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_tasks_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_tasks_employee').on(table.employeeId),
    index('idx_emp_tasks_status').on(table.status),
  ],
);

export type EmployeeTask = typeof employeeTasks.$inferSelect;
export type NewEmployeeTask = typeof employeeTasks.$inferInsert;

/**
 * HRMS Domain: Employee Self-Service (ESS) — Notifications
 */
export const employeeNotifications = mysqlTable(
  'employee_notifications',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    title: varchar('title', { length: 200 }).notNull(),
    message: varchar('message', { length: 500 }).notNull(),
    type: mysqlEnum('type', ['info', 'success', 'warning', 'action_required'])
      .default('info')
      .notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    link: varchar('link', { length: 200 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_emp_notif_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_notif_employee').on(table.employeeId),
    index('idx_emp_notif_read').on(table.isRead),
    index('idx_emp_notif_created').on(table.createdAt),
  ],
);

export type EmployeeNotification = typeof employeeNotifications.$inferSelect;
export type NewEmployeeNotification = typeof employeeNotifications.$inferInsert;

/**
 * HRMS Domain: Attendance — Monthly Summary V1.0
 */
export const attendanceMonthlySummaries = mysqlTable(
  'attendance_monthly_summaries',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    month: varchar('month', { length: 7 }).notNull(), // 'YYYY-MM'
    timezone: varchar('timezone', { length: 50 }).notNull().default('UTC'),
    scheduledDays: int('scheduled_days').notNull().default(0),
    scheduledMinutes: int('scheduled_minutes').notNull().default(0),
    presentDays: decimal('present_days', { precision: 4, scale: 2 }).notNull().default('0.00'),
    absentDays: decimal('absent_days', { precision: 4, scale: 2 }).notNull().default('0.00'),
    leaveDays: decimal('leave_days', { precision: 4, scale: 2 }).notNull().default('0.00'),
    onDutyDays: decimal('on_duty_days', { precision: 4, scale: 2 }).notNull().default('0.00'),
    weeklyOffDays: int('weekly_off_days').notNull().default(0),
    holidayDays: int('holiday_days').notNull().default(0),
    actualWorkedMinutes: int('actual_worked_minutes').notNull().default(0),
    policyCreditedMinutes: int('policy_credited_minutes').notNull().default(0),
    lateOccurrences: int('late_occurrences').notNull().default(0),
    lateMinutes: int('late_minutes').notNull().default(0),
    earlyExitOccurrences: int('early_exit_occurrences').notNull().default(0),
    earlyExitMinutes: int('early_exit_minutes').notNull().default(0),
    unresolvedExceptions: int('unresolved_exceptions').notNull().default(0),
    pendingCorrections: int('pending_corrections').notNull().default(0),
    processingIssues: int('processing_issues').notNull().default(0),
    calculationState: mysqlEnum('calculation_state', ['pending', 'calculated', 'stale', 'error'])
      .notNull()
      .default('calculated'),
    reviewState: mysqlEnum('review_state', [
      'not_reviewed',
      'in_review',
      'needs_correction',
      'reviewed',
      'reopened',
    ])
      .notNull()
      .default('not_reviewed'),
    payrollReadiness: mysqlEnum('payroll_readiness', [
      'calculating',
      'ready',
      'needs_review',
      'blocked',
    ])
      .notNull()
      .default('needs_review'),
    isLocked: boolean('is_locked').notNull().default(false),
    periodLockId: varchar('period_lock_id', { length: 64 }),
    version: int('version').notNull().default(1),
    sourceFingerprint: varchar('source_fingerprint', { length: 64 }).notNull().default(''),
    assignedReviewerId: varchar('assigned_reviewer_id', { length: 64 }),
    assignedAt: timestamp('assigned_at'),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    reviewedVersion: int('reviewed_version'),
    reviewNotes: text('review_notes'),
    correctionRequestNotes: text('correction_request_notes'),
    reopenReason: text('reopen_reason'),
    lastCalculatedAt: timestamp('last_calculated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_att_ms_unique').on(table.companyId, table.employeeId, table.month),
    index('idx_att_ms_tenant_comp_month').on(table.tenantId, table.companyId, table.month),
    index('idx_att_ms_emp_month').on(table.employeeId, table.month),
    index('idx_att_ms_readiness').on(
      table.tenantId,
      table.companyId,
      table.month,
      table.payrollReadiness,
    ),
    index('idx_att_ms_review').on(table.tenantId, table.companyId, table.month, table.reviewState),
  ],
);

export type AttendanceMonthlySummary = typeof attendanceMonthlySummaries.$inferSelect;
export type NewAttendanceMonthlySummary = typeof attendanceMonthlySummaries.$inferInsert;

export const attendanceMonthlyReviews = mysqlTable(
  'attendance_monthly_reviews',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    monthlySummaryId: varchar('monthly_summary_id', { length: 64 })
      .notNull()
      .references(() => attendanceMonthlySummaries.id, { onDelete: 'cascade' }),
    reviewerUserId: varchar('reviewer_user_id', { length: 64 }).notNull(),
    reviewStatus: mysqlEnum('review_status', [
      'in_review',
      'needs_correction',
      'reviewed',
      'reopened',
    ]).notNull(),
    reviewedSummaryVersion: int('reviewed_summary_version').notNull(),
    reviewNotes: text('review_notes'),
    reopenReason: text('reopen_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_mr_summary').on(table.monthlySummaryId),
    index('idx_att_mr_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceMonthlyReview = typeof attendanceMonthlyReviews.$inferSelect;
export type NewAttendanceMonthlyReview = typeof attendanceMonthlyReviews.$inferInsert;

export const attendanceMonthlyReadinessEvaluations = mysqlTable(
  'attendance_monthly_readiness_evaluations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    monthlySummaryId: varchar('monthly_summary_id', { length: 64 })
      .notNull()
      .references(() => attendanceMonthlySummaries.id, { onDelete: 'cascade' }),
    evaluationVersion: int('evaluation_version').notNull(),
    readinessStatus: mysqlEnum('readiness_status', [
      'calculating',
      'ready',
      'needs_review',
      'blocked',
    ]).notNull(),
    passedChecks:
      json('passed_checks').$type<Array<{ code: string; name: string; details?: string }>>(),
    warningChecks:
      json('warning_checks').$type<Array<{ code: string; name: string; details?: string }>>(),
    blockingChecks:
      json('blocking_checks').$type<
        Array<{ code: string; name: string; details?: string; sourceUrl?: string }>
      >(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_mre_summary').on(table.monthlySummaryId),
    index('idx_att_mre_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceMonthlyReadinessEvaluation =
  typeof attendanceMonthlyReadinessEvaluations.$inferSelect;
export type NewAttendanceMonthlyReadinessEvaluation =
  typeof attendanceMonthlyReadinessEvaluations.$inferInsert;

export const attendanceMonthlyAudits = mysqlTable(
  'attendance_monthly_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).notNull(),
    monthlySummaryId: varchar('monthly_summary_id', { length: 64 })
      .notNull()
      .references(() => attendanceMonthlySummaries.id, { onDelete: 'cascade' }),
    action: mysqlEnum('action', [
      'created',
      'recalculated',
      'assigned',
      'review_started',
      'correction_requested',
      'reviewed',
      'reopened',
      'locked',
      'unlocked',
    ]).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    oldState: json('old_state').$type<Record<string, unknown>>(),
    newState: json('new_state').$type<Record<string, unknown>>(),
    notes: text('notes'),
    summaryVersion: int('summary_version').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_ma_summary').on(table.monthlySummaryId),
    index('idx_att_ma_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type AttendanceMonthlyAudit = typeof attendanceMonthlyAudits.$inferSelect;
export type NewAttendanceMonthlyAudit = typeof attendanceMonthlyAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — Saved Report Configurations V1.0
 */
export const attendanceSavedReports = mysqlTable(
  'attendance_saved_reports',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    ownerUserId: varchar('owner_user_id', { length: 64 })
      .notNull()
      .references(() => users.id),
    reportId: varchar('report_id', { length: 64 }).notNull(),
    configurationName: varchar('configuration_name', { length: 150 }).notNull(),
    filters: json('filters').$type<Record<string, unknown>>(),
    selectedColumns: json('selected_columns').$type<string[]>(),
    sorting: json('sorting').$type<{ column: string; direction: 'asc' | 'desc' }>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_sr_tenant_comp_owner').on(table.tenantId, table.companyId, table.ownerUserId),
    index('idx_att_sr_report').on(table.reportId),
  ],
);

export type AttendanceSavedReport = typeof attendanceSavedReports.$inferSelect;
export type NewAttendanceSavedReport = typeof attendanceSavedReports.$inferInsert;

/**
 * HRMS Domain: Attendance — Report Generation & Download History V1.0
 */
export const attendanceReportGenerations = mysqlTable(
  'attendance_report_generations',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    actorUserId: varchar('actor_user_id', { length: 64 }).notNull(),
    reportId: varchar('report_id', { length: 64 }).notNull(),
    filtersSnapshot: json('filters_snapshot').$type<Record<string, unknown>>(),
    selectedColumnsSnapshot: json('selected_columns_snapshot').$type<string[]>(),
    outputFormat: mysqlEnum('output_format', ['csv', 'xlsx', 'pdf']).notNull(),
    generationStatus: mysqlEnum('generation_status', ['pending', 'completed', 'failed'])
      .notNull()
      .default('completed'),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
    reportingCutoff: varchar('reporting_cutoff', { length: 50 }),
    rowCount: int('row_count').notNull().default(0),
    fileReference: varchar('file_reference', { length: 255 }),
    expirationAt: timestamp('expiration_at'),
    errorMetadata: json('error_metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_rg_tenant_comp_actor').on(table.tenantId, table.companyId, table.actorUserId),
    index('idx_att_rg_report').on(table.reportId),
    index('idx_att_rg_created').on(table.createdAt),
  ],
);

export type AttendanceReportGeneration = typeof attendanceReportGenerations.$inferSelect;
export type NewAttendanceReportGeneration = typeof attendanceReportGenerations.$inferInsert;

/**
 * HRMS Domain: Attendance — Overtime Policies V1.0
 */
export const attendanceOvertimePolicies = mysqlTable(
  'attendance_overtime_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    policyName: varchar('policy_name', { length: 100 }).notNull(),
    version: int('version').default(1).notNull(),
    status: mysqlEnum('status', ['draft', 'published', 'archived']).default('published').notNull(),
    description: varchar('description', { length: 500 }),
    scope: mysqlEnum('scope', ['company', 'department', 'employee']).default('company').notNull(),
    scopeId: varchar('scope_id', { length: 64 }),
    overridesPriority: int('overrides_priority').default(0).notNull(),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    effectiveTo: varchar('effective_to', { length: 10 }),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    eligibleEmploymentTypes: json('eligible_employment_types').$type<string[]>(),
    eligibleDepartments: json('eligible_departments').$type<string[]>(),
    workdayEligibility: json('workday_eligibility').$type<{
      regularWorkday?: boolean;
      regular?: boolean;
      weeklyOff?: boolean;
      holiday?: boolean;
    }>(),
    minimumQualifyingMinutes: int('minimum_qualifying_minutes').default(30).notNull(),
    dailyCapMinutes: int('daily_cap_minutes').default(240).notNull(),
    weeklyCapMinutes: int('weekly_cap_minutes').default(720).notNull(),
    monthlyCapMinutes: int('monthly_cap_minutes').default(2400).notNull(),
    roundingRule: mysqlEnum('rounding_rule', [
      'exact',
      'round_down_15',
      'round_nearest_15',
      'round_down_30',
      'round_nearest_30',
    ])
      .default('round_down_15')
      .notNull(),
    requiresPreApproval: boolean('requires_pre_approval').default(false).notNull(),
    submissionWindowDays: int('submission_window_days').default(14).notNull(),
    allowPayable: boolean('allow_payable').default(true).notNull(),
    allowCompOff: boolean('allow_comp_off').default(true).notNull(),
    defaultSettlementPreference: mysqlEnum('default_settlement_preference', ['payable', 'comp_off'])
      .default('payable')
      .notNull(),
    approvalHierarchy: varchar('approval_hierarchy', { length: 50 })
      .default('manager_then_hr')
      .notNull(),
    statutoryRules: json('statutory_rules').$type<Record<string, unknown>>(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_ot_pol_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_ot_pol_scope').on(table.scope, table.scopeId),
    index('idx_att_ot_pol_effective').on(table.effectiveFrom, table.status),
  ],
);

export type AttendanceOvertimePolicy = typeof attendanceOvertimePolicies.$inferSelect;
export type NewAttendanceOvertimePolicy = typeof attendanceOvertimePolicies.$inferInsert;

/**
 * HRMS Domain: Attendance — Overtime Requests V1.0
 */
export const attendanceOvertimeRequests = mysqlTable(
  'attendance_overtime_requests',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    requestNumber: varchar('request_number', { length: 32 }).notNull().default(''),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    workDate: varchar('work_date', { length: 10 }).notNull(),
    dayType: mysqlEnum('day_type', ['regular', 'weekly_off', 'holiday'])
      .default('regular')
      .notNull(),
    sourceRecordType: varchar('source_record_type', { length: 50 })
      .default('daily_attendance')
      .notNull(),
    sourceRecordId: varchar('source_record_id', { length: 64 }),
    policyId: varchar('policy_id', { length: 64 }),
    policyVersion: int('policy_version').default(1).notNull(),
    scheduledMinutes: int('scheduled_minutes').default(480).notNull(),
    actualWorkedMinutes: int('actual_worked_minutes').default(0).notNull(),
    extraWorkedMinutes: int('extra_worked_minutes').default(0).notNull(),
    eligibleOtMinutes: int('eligible_ot_minutes').default(0).notNull(),
    requestedOtMinutes: int('requested_ot_minutes').default(0).notNull(),
    approvedOtMinutes: int('approved_ot_minutes').default(0).notNull(),
    allocatedPayableMinutes: int('allocated_payable_minutes').default(0).notNull(),
    allocatedCompOffMinutes: int('allocated_comp_off_minutes').default(0).notNull(),
    unallocatedMinutes: int('unallocated_minutes').default(0).notNull(),
    sourceIntervals: json('source_intervals').$type<
      Array<{
        startTime: string;
        endTime: string;
        durationMinutes: number;
        intervalType?: string;
      }>
    >(),
    reason: varchar('reason', { length: 500 }).notNull(),
    locationOrSite: varchar('location_or_site', { length: 255 }),
    taskOrProject: varchar('task_or_project', { length: 255 }),
    evidenceAttachments: json('evidence_attachments').$type<
      Array<{
        name: string;
        size?: string;
        sizeBytes?: number;
        url?: string;
        uploadedAt?: string;
      }>
    >(),
    status: mysqlEnum('status', [
      'draft',
      'submitted',
      'pending_approval',
      'approved',
      'rejected',
      'withdrawn',
      'cancelled',
    ])
      .default('submitted')
      .notNull(),
    settlementStatus: mysqlEnum('settlement_status', [
      'unallocated',
      'partially_allocated',
      'fully_allocated',
      'pending_handoff',
      'settled',
      'reversal_pending',
      'reversed',
    ])
      .default('unallocated')
      .notNull(),
    currentStage: varchar('current_stage', { length: 50 }).default('pending_manager').notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    assignedAt: timestamp('assigned_at'),
    assignedRole: varchar('assigned_role', { length: 50 }),
    submittedAt: timestamp('submitted_at'),
    submittedByUserId: varchar('submitted_by_user_id', { length: 64 }),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    reviewDecision: mysqlEnum('review_decision', ['approved', 'rejected']),
    reviewNotes: varchar('review_notes', { length: 500 }),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    withdrawalReason: varchar('withdrawal_reason', { length: 500 }),
    version: int('version').default(1).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_ot_req_tenant_comp_date').on(table.tenantId, table.companyId, table.workDate),
    index('idx_att_ot_req_emp_date').on(table.employeeId, table.workDate),
    index('idx_att_ot_req_status').on(table.status),
    index('idx_att_ot_req_assigned').on(table.assignedTo),
    index('idx_att_ot_req_settlement').on(table.settlementStatus),
  ],
);

export type AttendanceOvertimeRequest = typeof attendanceOvertimeRequests.$inferSelect;
export type NewAttendanceOvertimeRequest = typeof attendanceOvertimeRequests.$inferInsert;

/**
 * HRMS Domain: Attendance — Overtime Settlements V1.0
 */
export const attendanceOvertimeSettlements = mysqlTable(
  'attendance_overtime_settlements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    requestId: varchar('request_id', { length: 64 })
      .notNull()
      .references(() => attendanceOvertimeRequests.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    allocationType: mysqlEnum('allocation_type', ['payable', 'comp_off']).notNull(),
    allocatedMinutes: int('allocated_minutes').notNull(),
    status: mysqlEnum('status', [
      'pending_handoff',
      'exported_to_payroll',
      'credited_to_comp_off',
      'reversed',
      'rejected',
    ])
      .default('pending_handoff')
      .notNull(),
    batchReference: varchar('batch_reference', { length: 100 }),
    allocatedByUserId: varchar('allocated_by_user_id', { length: 64 }),
    allocatedAt: timestamp('allocated_at').defaultNow().notNull(),
    notes: varchar('notes', { length: 500 }),
    reversalReason: varchar('reversal_reason', { length: 500 }),
    reversedByUserId: varchar('reversed_by_user_id', { length: 64 }),
    reversedAt: timestamp('reversed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_ot_set_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_ot_set_req').on(table.requestId),
    index('idx_att_ot_set_emp').on(table.employeeId),
    index('idx_att_ot_set_status').on(table.status),
  ],
);

export type AttendanceOvertimeSettlement = typeof attendanceOvertimeSettlements.$inferSelect;
export type NewAttendanceOvertimeSettlement = typeof attendanceOvertimeSettlements.$inferInsert;

/**
 * HRMS Domain: Attendance — Overtime Audits V1.0
 */
export const attendanceOvertimeAudits = mysqlTable(
  'attendance_overtime_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    requestId: varchar('request_id', { length: 64 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    fromStatus: varchar('from_status', { length: 50 }),
    toStatus: varchar('to_status', { length: 50 }),
    performedByUserId: varchar('performed_by_user_id', { length: 64 }).notNull(),
    performedByRole: varchar('performed_by_role', { length: 50 }),
    details: json('details').$type<Record<string, unknown>>(),
    clientIp: varchar('client_ip', { length: 50 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_ot_aud_tenant_comp_req').on(table.tenantId, table.companyId, table.requestId),
    index('idx_att_ot_aud_created').on(table.createdAt),
  ],
);

export type AttendanceOvertimeAudit = typeof attendanceOvertimeAudits.$inferSelect;
export type NewAttendanceOvertimeAudit = typeof attendanceOvertimeAudits.$inferInsert;

/**
 * HRMS Domain: Attendance — Comp-Off Policies V1.0
 */
export const attendanceCompOffPolicies = mysqlTable(
  'attendance_comp_off_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    policyName: varchar('policy_name', { length: 100 }).notNull(),
    version: int('version').default(1).notNull(),
    status: mysqlEnum('status', ['draft', 'published', 'archived']).default('published').notNull(),
    description: varchar('description', { length: 500 }),
    scope: mysqlEnum('scope', ['company', 'department', 'employee']).default('company').notNull(),
    scopeId: varchar('scope_id', { length: 64 }),
    overridesPriority: int('overrides_priority').default(0).notNull(),
    effectiveFrom: varchar('effective_from', { length: 10 }).notNull(),
    effectiveTo: varchar('effective_to', { length: 10 }),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    eligibleEmploymentTypes: json('eligible_employment_types').$type<string[]>(),
    eligibleDepartments: json('eligible_departments').$type<string[]>(),
    eligibleWorkdayScenarios: json('eligible_workday_scenarios').$type<{
      weeklyOff?: boolean;
      holiday?: boolean;
      approvedExtraWork?: boolean;
    }>(),
    minimumQualifyingMinutes: int('minimum_qualifying_minutes').default(240).notNull(),
    halfDayThresholdMinutes: int('half_day_threshold_minutes').default(240).notNull(),
    fullDayThresholdMinutes: int('full_day_threshold_minutes').default(480).notNull(),
    conversionRate: decimal('conversion_rate', { precision: 4, scale: 2 })
      .default('1.00')
      .notNull(),
    roundingRule: mysqlEnum('rounding_rule', [
      'exact',
      'round_down_half_day',
      'round_nearest_half_day',
    ])
      .default('round_down_half_day')
      .notNull(),
    submissionDeadlineDays: int('submission_deadline_days').default(14).notNull(),
    approvalHierarchy: varchar('approval_hierarchy', { length: 50 })
      .default('manager_then_hr')
      .notNull(),
    validityDays: int('validity_days').default(60).notNull(),
    maxEarningLimitPerMonthDays: decimal('max_earning_limit_per_month_days', {
      precision: 4,
      scale: 2,
    })
      .default('2.00')
      .notNull(),
    allowCarryForward: boolean('allow_carry_forward').default(false).notNull(),
    allowOvertimeConversion: boolean('allow_overtime_conversion').default(true).notNull(),
    statutoryRules: json('statutory_rules').$type<Record<string, unknown>>(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_co_pol_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_co_pol_scope').on(table.scope, table.scopeId),
    index('idx_att_co_pol_effective').on(table.effectiveFrom, table.status),
  ],
);

export type AttendanceCompOffPolicy = typeof attendanceCompOffPolicies.$inferSelect;
export type NewAttendanceCompOffPolicy = typeof attendanceCompOffPolicies.$inferInsert;

/**
 * HRMS Domain: Attendance — Comp-Off Earning Requests V1.0
 */
export const attendanceCompOffRequests = mysqlTable(
  'attendance_comp_off_requests',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    requestNumber: varchar('request_number', { length: 32 }).default('').notNull(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    workDate: varchar('work_date', { length: 10 }).notNull(),
    dayType: mysqlEnum('day_type', ['regular', 'weekly_off', 'holiday'])
      .default('weekly_off')
      .notNull(),
    sourceRecordType: varchar('source_record_type', { length: 50 })
      .default('daily_attendance')
      .notNull(),
    sourceRecordId: varchar('source_record_id', { length: 64 }),
    policyId: varchar('policy_id', { length: 64 }),
    policyVersion: int('policy_version').default(1).notNull(),
    scheduledMinutes: int('scheduled_minutes').default(0).notNull(),
    actualWorkedMinutes: int('actual_worked_minutes').default(0).notNull(),
    qualifyingWorkedMinutes: int('qualifying_worked_minutes').default(0).notNull(),
    requestedCreditDays: decimal('requested_credit_days', { precision: 4, scale: 2 })
      .default('1.00')
      .notNull(),
    approvedCreditDays: decimal('approved_credit_days', { precision: 4, scale: 2 })
      .default('0.00')
      .notNull(),
    sourceIntervals: json('source_intervals').$type<
      Array<{
        startTime: string;
        endTime: string;
        durationMinutes: number;
      }>
    >(),
    reason: varchar('reason', { length: 500 }).notNull(),
    locationOrSite: varchar('location_or_site', { length: 255 }),
    taskOrProject: varchar('task_or_project', { length: 255 }),
    evidenceAttachments: json('evidence_attachments').$type<
      Array<{
        name: string;
        url: string;
        sizeBytes?: number;
      }>
    >(),
    status: mysqlEnum('status', [
      'draft',
      'submitted',
      'pending_approval',
      'approved',
      'rejected',
      'withdrawn',
      'cancelled',
    ])
      .default('submitted')
      .notNull(),
    currentStage: varchar('current_stage', { length: 50 }).default('pending_manager').notNull(),
    assignedTo: varchar('assigned_to', { length: 64 }),
    assignedAt: timestamp('assigned_at'),
    assignedRole: varchar('assigned_role', { length: 50 }),
    submittedAt: timestamp('submitted_at'),
    submittedByUserId: varchar('submitted_by_user_id', { length: 64 }),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    reviewDecision: mysqlEnum('review_decision', ['approved', 'rejected']),
    reviewNotes: varchar('review_notes', { length: 500 }),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    withdrawalReason: varchar('withdrawal_reason', { length: 500 }),
    version: int('version').default(1).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_co_req_tenant_comp_date').on(table.tenantId, table.companyId, table.workDate),
    index('idx_att_co_req_emp_date').on(table.employeeId, table.workDate),
    index('idx_att_co_req_status').on(table.status),
    index('idx_att_co_req_assigned').on(table.assignedTo),
  ],
);

export type AttendanceCompOffRequest = typeof attendanceCompOffRequests.$inferSelect;
export type NewAttendanceCompOffRequest = typeof attendanceCompOffRequests.$inferInsert;

/**
 * HRMS Domain: Attendance — Approved Comp-Off Entitlements Ledger V1.0
 */
export const attendanceCompOffEntitlements = mysqlTable(
  'attendance_comp_off_entitlements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    requestId: varchar('request_id', { length: 64 })
      .notNull()
      .references(() => attendanceCompOffRequests.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    workDate: varchar('work_date', { length: 10 }).notNull(),
    earnedDays: decimal('earned_days', { precision: 4, scale: 2 }).notNull(),
    earnedMinutes: int('earned_minutes').notNull(),
    validFrom: varchar('valid_from', { length: 10 }).notNull(),
    expiresAt: varchar('expires_at', { length: 10 }).notNull(),
    status: mysqlEnum('status', [
      'active',
      'pending_handoff',
      'credited_to_leave',
      'partially_utilized',
      'fully_utilized',
      'expired',
      'reversed',
    ])
      .default('pending_handoff')
      .notNull(),
    sourceOvertimeSettlementId: varchar('source_overtime_settlement_id', { length: 64 }),
    handoffId: varchar('handoff_id', { length: 64 }),
    creditedLeaveBalanceId: varchar('credited_leave_balance_id', { length: 64 }),
    reversalReason: varchar('reversal_reason', { length: 500 }),
    reversedByUserId: varchar('reversed_by_user_id', { length: 64 }),
    reversedAt: timestamp('reversed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_co_ent_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_co_ent_req').on(table.requestId),
    index('idx_att_co_ent_emp').on(table.employeeId),
    index('idx_att_co_ent_status').on(table.status),
  ],
);

export type AttendanceCompOffEntitlement = typeof attendanceCompOffEntitlements.$inferSelect;
export type NewAttendanceCompOffEntitlement = typeof attendanceCompOffEntitlements.$inferInsert;

/**
 * HRMS Domain: Attendance — Comp-Off to Leave Handoff Contract Ledger V1.0
 */
export const attendanceCompOffHandoffs = mysqlTable(
  'attendance_comp_off_handoffs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    entitlementId: varchar('entitlement_id', { length: 64 })
      .notNull()
      .references(() => attendanceCompOffEntitlements.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    idempotencyKey: varchar('idempotency_key', { length: 100 }).unique().notNull(),
    creditDays: decimal('credit_days', { precision: 4, scale: 2 }).notNull(),
    creditMinutes: int('credit_minutes').notNull(),
    leaveTypeCode: varchar('leave_type_code', { length: 32 }).default('comp_off').notNull(),
    validFrom: varchar('valid_from', { length: 10 }).notNull(),
    validUntil: varchar('valid_until', { length: 10 }).notNull(),
    status: mysqlEnum('status', [
      'pending_handoff',
      'acknowledged',
      'credited',
      'rejected',
      'failed',
      'reversed',
    ])
      .default('pending_handoff')
      .notNull(),
    payload: json('payload').$type<Record<string, unknown>>().notNull(),
    retryCount: int('retry_count').default(0).notNull(),
    lastAttemptAt: timestamp('last_attempt_at'),
    responseDetails: json('response_details').$type<Record<string, unknown>>(),
    acknowledgedAt: timestamp('acknowledged_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_att_co_han_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_att_co_han_ent').on(table.entitlementId),
    index('idx_att_co_han_emp').on(table.employeeId),
    index('idx_att_co_han_status').on(table.status),
  ],
);

export type AttendanceCompOffHandoff = typeof attendanceCompOffHandoffs.$inferSelect;
export type NewAttendanceCompOffHandoff = typeof attendanceCompOffHandoffs.$inferInsert;

/**
 * HRMS Domain: Attendance — Comp-Off Audits V1.0
 */
export const attendanceCompOffAudits = mysqlTable(
  'attendance_comp_off_audits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    requestId: varchar('request_id', { length: 64 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    fromStatus: varchar('from_status', { length: 50 }),
    toStatus: varchar('to_status', { length: 50 }),
    performedByUserId: varchar('performed_by_user_id', { length: 64 }).notNull(),
    performedByRole: varchar('performed_by_role', { length: 50 }),
    details: json('details').$type<Record<string, unknown>>(),
    clientIp: varchar('client_ip', { length: 50 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_att_co_aud_tenant_comp_req').on(table.tenantId, table.companyId, table.requestId),
    index('idx_att_co_aud_created').on(table.createdAt),
  ],
);

export type AttendanceCompOffAudit = typeof attendanceCompOffAudits.$inferSelect;
export type NewAttendanceCompOffAudit = typeof attendanceCompOffAudits.$inferInsert;

/**
 * HRMS Domain: Workforce Recognition — Milestones Configuration V1.0
 */
export const milestoneConfigs = mysqlTable(
  'milestone_configs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    milestoneKey: varchar('milestone_key', { length: 64 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    requiredHours: int('required_hours').notNull().default(100000),
    badgeIcon: varchar('badge_icon', { length: 100 }).notNull().default('award'),
    badgeLabel: varchar('badge_label', { length: 100 }).notNull().default('Centurion of Service'),
    posterTemplate: json('poster_template').$type<{
      titleTemplate?: string;
      subtitleTemplate?: string;
      primaryColor?: string;
      includePhoto?: boolean;
      includeDepartment?: boolean;
      includeJoiningDate?: boolean;
    }>(),
    approvalRequired: boolean('approval_required').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_milestone_cfg_tenant_comp').on(table.tenantId, table.companyId),
    uniqueIndex('idx_milestone_cfg_key').on(table.tenantId, table.companyId, table.milestoneKey),
  ],
);

export type MilestoneConfig = typeof milestoneConfigs.$inferSelect;
export type NewMilestoneConfig = typeof milestoneConfigs.$inferInsert;

/**
 * HRMS Domain: Workforce Recognition — Employee Milestone Achievements V1.0
 */
export const employeeMilestoneAchievements = mysqlTable(
  'employee_milestone_achievements',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    milestoneKey: varchar('milestone_key', { length: 64 }).notNull(),
    milestoneTitle: varchar('milestone_title', { length: 255 }).notNull(),
    milestoneHours: int('milestone_hours').notNull(),
    achievedHours: decimal('achieved_hours', { precision: 10, scale: 2 }).notNull(),
    status: mysqlEnum('status', ['unlocked', 'reviewed', 'published'])
      .default('unlocked')
      .notNull(),
    achievedAt: timestamp('achieved_at').defaultNow().notNull(),
    notifiedAt: timestamp('notified_at'),
    posterPublishedAt: timestamp('poster_published_at'),
    posterData: json('poster_data').$type<{
      employeeName: string;
      employeeNumber?: string;
      designation?: string;
      department?: string;
      companyName: string;
      photoUrl?: string;
      milestoneHours: number;
      milestoneTitle: string;
      achievedDate: string;
      publishedToFeed: boolean;
    }>(),
    feedPostId: varchar('feed_post_id', { length: 64 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_ms_ach_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_ms_ach_emp').on(table.employeeId),
    uniqueIndex('idx_emp_ms_ach_unique').on(
      table.tenantId,
      table.companyId,
      table.employeeId,
      table.milestoneKey,
    ),
  ],
);

export type EmployeeMilestoneAchievement = typeof employeeMilestoneAchievements.$inferSelect;
export type NewEmployeeMilestoneAchievement = typeof employeeMilestoneAchievements.$inferInsert;

/**
 * HRMS Domain: Workforce Recognition — Rewards Catalogue V1.0
 */
export const rewardsCatalogue = mysqlTable(
  'rewards_catalogue',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    milestoneKey: varchar('milestone_key', { length: 64 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    category: varchar('category', { length: 100 }).notNull().default('gift'),
    imageUrl: varchar('image_url', { length: 500 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_rew_cat_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_rew_cat_ms').on(table.milestoneKey),
  ],
);

export type RewardsCatalogueItem = typeof rewardsCatalogue.$inferSelect;
export type NewRewardsCatalogueItem = typeof rewardsCatalogue.$inferInsert;

/**
 * HRMS Domain: Workforce Recognition — Employee Reward Assignments V1.0
 */
export const employeeRewardAssignments = mysqlTable(
  'employee_reward_assignments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    achievementId: varchar('achievement_id', { length: 64 }).notNull(),
    rewardId: varchar('reward_id', { length: 64 }).notNull(),
    rewardName: varchar('reward_name', { length: 255 }).notNull(),
    status: mysqlEnum('status', [
      'eligible',
      'pending_approval',
      'approved',
      'assigned',
      'dispatched',
      'fulfilled',
      'cancelled',
    ])
      .default('eligible')
      .notNull(),
    approvedByUserId: varchar('approved_by_user_id', { length: 64 }),
    approvedAt: timestamp('approved_at'),
    fulfilledAt: timestamp('fulfilled_at'),
    notes: text('notes'),
    auditHistory: json('audit_history').$type<
      Array<{
        status: string;
        changedBy: string;
        timestamp: string;
        reason?: string;
      }>
    >(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_emp_rew_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_emp_rew_emp').on(table.employeeId),
    index('idx_emp_rew_ach').on(table.achievementId),
  ],
);

export type EmployeeRewardAssignment = typeof employeeRewardAssignments.$inferSelect;
export type NewEmployeeRewardAssignment = typeof employeeRewardAssignments.$inferInsert;

/**
 * Platform / HRMS: Company Feed Posts V1.0
 */
export const companyFeedPosts = mysqlTable(
  'company_feed_posts',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    authorId: varchar('author_id', { length: 64 }),
    type: mysqlEnum('type', [
      'birthday',
      'new_joiner',
      'anniversary',
      'holiday',
      'event',
      'announcement',
      'milestone_poster',
    ]).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }).notNull(),
    message: text('message').notNull(),
    badge: varchar('badge', { length: 100 }).notNull(),
    posterImageUrl: varchar('poster_image_url', { length: 500 }),
    likesCount: int('likes_count').notNull().default(0),
    commentsCount: int('comments_count').notNull().default(0),
    status: mysqlEnum('status', ['draft', 'published', 'archived']).default('published').notNull(),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_feed_posts_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_feed_posts_status').on(table.status),
    index('idx_feed_posts_created').on(table.createdAt),
  ],
);

export type CompanyFeedPost = typeof companyFeedPosts.$inferSelect;
export type NewCompanyFeedPost = typeof companyFeedPosts.$inferInsert;

/**
 * HRMS Domain: Workforce — General Settings & Auto-Numbering V1
 */
export const workforceGeneralSettings = mysqlTable(
  'workforce_general_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    generationMode: mysqlEnum('generation_mode', ['automatic', 'manual'])
      .default('automatic')
      .notNull(),
    idPrefix: varchar('id_prefix', { length: 32 }).default('EMP-').notNull(),
    idSuffix: varchar('id_suffix', { length: 32 }),
    sequenceLength: int('sequence_length').default(4).notNull(),
    startingNumber: int('starting_number').default(1001).notNull(),
    currentCounter: int('current_counter').default(1000).notNull(),
    resetFrequency: mysqlEnum('reset_frequency', ['never', 'calendar_year', 'financial_year'])
      .default('never')
      .notNull(),
    allowManualOverride: boolean('allow_manual_override').default(true).notNull(),
    preventIdReuse: boolean('prevent_id_reuse').default(true).notNull(),
    autoProvisionUser: boolean('auto_provision_user').default(true).notNull(),
    /** Period the counter currently belongs to ('all' | '2026' | 'FY2026'); drives reset_frequency. */
    counterPeriod: varchar('counter_period', { length: 16 }),
    activationTiming: mysqlEnum('activation_timing', ['instant', 'joining_date', 'manual'])
      .default('instant')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_workforce_general_company').on(table.companyId),
    index('idx_workforce_general_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type WorkforceGeneralSettings = typeof workforceGeneralSettings.$inferSelect;
export type NewWorkforceGeneralSettings = typeof workforceGeneralSettings.$inferInsert;

/**
 * HRMS Domain: Workforce — Employment Types V1
 */
export const workforceEmploymentTypes = mysqlTable(
  'workforce_employment_types',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 128 }).notNull(),
    description: text('description'),
    workHoursPerWeek: decimal('work_hours_per_week', { precision: 4, scale: 1 })
      .default('40.0')
      .notNull(),
    isBenefitsEligible: boolean('is_benefits_eligible').default(true).notNull(),
    defaultNoticeDays: int('default_notice_days').default(60).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_workforce_emp_type_comp_code').on(table.companyId, table.code),
    index('idx_workforce_emp_type_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type WorkforceEmploymentType = typeof workforceEmploymentTypes.$inferSelect;
export type NewWorkforceEmploymentType = typeof workforceEmploymentTypes.$inferInsert;

/**
 * HRMS Domain: Workforce — Probation Policies V1
 */
export const workforceProbationPolicies = mysqlTable(
  'workforce_probation_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    defaultProbationDays: int('default_probation_days').default(90).notNull(),
    confirmationMode: mysqlEnum('confirmation_mode', ['manager_review', 'auto_confirm'])
      .default('manager_review')
      .notNull(),
    reminderLeadDays: int('reminder_lead_days').default(14).notNull(),
    maxExtensionDays: int('max_extension_days').default(90).notNull(),
    maxExtensionsAllowed: int('max_extensions_allowed').default(1).notNull(),
    autoGenerateLetter: boolean('auto_generate_letter').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_workforce_probation_company').on(table.companyId),
    index('idx_workforce_probation_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type WorkforceProbationPolicy = typeof workforceProbationPolicies.$inferSelect;
export type NewWorkforceProbationPolicy = typeof workforceProbationPolicies.$inferInsert;

/**
 * HRMS Domain: Workforce — Lifecycle & Transfer Policies V1
 */
export const workforceLifecyclePolicies = mysqlTable(
  'workforce_lifecycle_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    requireReleasingManagerApproval: boolean('require_releasing_manager_approval')
      .default(true)
      .notNull(),
    effectiveDateAlignment: mysqlEnum('effective_date_alignment', [
      'immediate',
      'next_payroll_month',
      'custom',
    ])
      .default('next_payroll_month')
      .notNull(),
    autoReassignShifts: boolean('auto_reassign_shifts').default(true).notNull(),
    autoReassignLeaveApprover: boolean('auto_reassign_leave_approver').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_workforce_lifecycle_company').on(table.companyId),
    index('idx_workforce_lifecycle_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type WorkforceLifecyclePolicy = typeof workforceLifecyclePolicies.$inferSelect;
export type NewWorkforceLifecyclePolicy = typeof workforceLifecyclePolicies.$inferInsert;

/**
 * HRMS Domain: Workforce — Offboarding & Notice Policies V1
 */
export const workforceOffboardingPolicies = mysqlTable(
  'workforce_offboarding_policies',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    probationNoticeDays: int('probation_notice_days').default(15).notNull(),
    confirmedNoticeDays: int('confirmed_notice_days').default(60).notNull(),
    leadershipNoticeDays: int('leadership_notice_days').default(90).notNull(),
    allowNoticeBuyout: boolean('allow_notice_buyout').default(true).notNull(),
    allowLeaveOffset: boolean('allow_leave_offset').default(true).notNull(),
    resignationWithdrawalWindowDays: int('resignation_withdrawal_window_days').default(7).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_workforce_offboarding_company').on(table.companyId),
    index('idx_workforce_offboarding_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type WorkforceOffboardingPolicy = typeof workforceOffboardingPolicies.$inferSelect;
export type NewWorkforceOffboardingPolicy = typeof workforceOffboardingPolicies.$inferInsert;

/**
 * HRMS Domain: Workforce — Clearance Checklist Templates V1
 */
export const workforceClearanceChecklistTemplates = mysqlTable(
  'workforce_clearance_checklist_templates',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    department: mysqlEnum('department', ['it', 'admin', 'finance', 'hr']).notNull(),
    itemTitle: varchar('item_title', { length: 255 }).notNull(),
    description: text('description'),
    isMandatory: boolean('is_mandatory').default(true).notNull(),
    displayOrder: int('display_order').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_workforce_clearance_comp_dept').on(table.companyId, table.department)],
);

export type WorkforceClearanceChecklistTemplate =
  typeof workforceClearanceChecklistTemplates.$inferSelect;
export type NewWorkforceClearanceChecklistTemplate =
  typeof workforceClearanceChecklistTemplates.$inferInsert;

/**
 * HRMS Domain: Offboarding — per-employee clearance items.
 * Created from the Workforce Settings clearance templates when a resignation or
 * termination is requested, then cleared department by department.
 */
export const employeeClearanceItems = mysqlTable(
  'employee_clearance_items',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    employeeId: varchar('employee_id', { length: 64 })
      .notNull()
      .references(() => employees.id),
    actionId: varchar('action_id', { length: 64 })
      .notNull()
      .references(() => employeeActions.id),
    department: mysqlEnum('department', ['it', 'admin', 'finance', 'hr']).notNull(),
    itemTitle: varchar('item_title', { length: 255 }).notNull(),
    description: text('description'),
    isMandatory: boolean('is_mandatory').default(true).notNull(),
    displayOrder: int('display_order').default(0).notNull(),
    status: mysqlEnum('status', ['pending', 'cleared', 'waived']).default('pending').notNull(),
    remarks: varchar('remarks', { length: 500 }),
    clearedBy: varchar('cleared_by', { length: 64 }),
    clearedAt: timestamp('cleared_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_clearance_items_action').on(table.actionId),
    index('idx_clearance_items_employee').on(table.employeeId),
    index('idx_clearance_items_tenant_company').on(table.tenantId, table.companyId),
  ],
);

export type EmployeeClearanceItem = typeof employeeClearanceItems.$inferSelect;
export type NewEmployeeClearanceItem = typeof employeeClearanceItems.$inferInsert;

/**
 * HRMS Domain: Recruitment — Pipeline Stages
 */
export const recruitmentStages = mysqlTable(
  'recruitment_stages',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    stageOrder: int('stage_order').default(0).notNull(),
    stageType: mysqlEnum('stage_type', [
      'active',
      'terminal_success',
      'terminal_rejection',
      'terminal_withdrawal',
    ])
      .default('active')
      .notNull(),
    badgeVariant: varchar('badge_variant', { length: 30 }).default('neutral').notNull(),
    isSystem: boolean('is_system').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_recruitment_stages_company_code').on(table.companyId, table.code),
    index('idx_recruitment_stages_tenant_company').on(table.tenantId, table.companyId),
  ],
);

export type RecruitmentStage = typeof recruitmentStages.$inferSelect;
export type NewRecruitmentStage = typeof recruitmentStages.$inferInsert;

/**
 * HRMS Domain: Recruitment — Job Requisitions
 */
export const jobRequisitions = mysqlTable(
  'job_requisitions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    requisitionNumber: varchar('requisition_number', { length: 50 }).notNull(),
    jobTitle: varchar('job_title', { length: 255 }).notNull(),
    departmentId: varchar('department_id', { length: 64 }).references(() => departments.id, {
      onDelete: 'set null',
    }),
    designationId: varchar('designation_id', { length: 64 }).references(() => designations.id, {
      onDelete: 'set null',
    }),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id, {
      onDelete: 'set null',
    }),
    locationName: varchar('location_name', { length: 255 }),
    workplaceType: mysqlEnum('workplace_type', ['on_site', 'hybrid', 'remote'])
      .default('on_site')
      .notNull(),
    employmentType: mysqlEnum('employment_type', [
      'full_time',
      'part_time',
      'contract',
      'internship',
    ])
      .default('full_time')
      .notNull(),
    experienceLevel: mysqlEnum('experience_level', ['entry', 'mid', 'senior', 'lead', 'executive'])
      .default('mid')
      .notNull(),
    openings: int('openings').default(1).notNull(),
    filledCount: int('filled_count').default(0).notNull(),
    description: text('description'),
    requirements: json('requirements').$type<string[]>(),
    responsibilities: json('responsibilities').$type<string[]>(),
    skills: json('skills').$type<string[]>(),
    experienceMin: int('experience_min'),
    experienceMax: int('experience_max'),
    salaryMin: decimal('salary_min', { precision: 12, scale: 2 }),
    salaryMax: decimal('salary_max', { precision: 12, scale: 2 }),
    currency: varchar('currency', { length: 10 }).default('INR').notNull(),
    isCompensationPublic: boolean('is_compensation_public').default(false).notNull(),
    hiringManagerId: varchar('hiring_manager_id', { length: 64 }).references(() => employees.id, {
      onDelete: 'set null',
    }),
    recruiterId: varchar('recruiter_id', { length: 64 }).references(() => employees.id, {
      onDelete: 'set null',
    }),
    priority: mysqlEnum('priority', ['low', 'medium', 'high', 'urgent'])
      .default('medium')
      .notNull(),
    status: mysqlEnum('status', [
      'draft',
      'pending_approval',
      'open',
      'on_hold',
      'filled',
      'closed',
      'cancelled',
    ])
      .default('draft')
      .notNull(),
    targetCloseDate: varchar('target_close_date', { length: 10 }),
    approvedAt: timestamp('approved_at'),
    approvedByUserId: varchar('approved_by_user_id', { length: 64 }),
    closedAt: timestamp('closed_at'),
    closedReason: varchar('closed_reason', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_job_requisitions_company_req_num').on(
      table.companyId,
      table.requisitionNumber,
    ),
    index('idx_job_requisitions_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_job_requisitions_status').on(table.companyId, table.status),
    index('idx_job_requisitions_department').on(table.departmentId),
  ],
);

export type JobRequisition = typeof jobRequisitions.$inferSelect;
export type NewJobRequisition = typeof jobRequisitions.$inferInsert;

/**
 * HRMS Domain: Recruitment — Job Postings
 */
export const jobPostings = mysqlTable(
  'job_postings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    requisitionId: varchar('requisition_id', { length: 64 })
      .notNull()
      .references(() => jobRequisitions.id, { onDelete: 'cascade' }),
    postingCode: varchar('posting_code', { length: 50 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description').notNull(),
    location: varchar('location', { length: 255 }).notNull(),
    workplaceType: mysqlEnum('workplace_type', ['on_site', 'hybrid', 'remote'])
      .default('on_site')
      .notNull(),
    employmentType: mysqlEnum('employment_type', [
      'full_time',
      'part_time',
      'contract',
      'internship',
    ])
      .default('full_time')
      .notNull(),
    publishedAt: timestamp('published_at'),
    expiresAt: timestamp('expires_at'),
    status: mysqlEnum('status', ['draft', 'published', 'paused', 'closed'])
      .default('draft')
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_job_postings_company_code').on(table.companyId, table.postingCode),
    index('idx_job_postings_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_job_postings_requisition').on(table.requisitionId),
    index('idx_job_postings_status').on(table.companyId, table.status),
  ],
);

export type JobPosting = typeof jobPostings.$inferSelect;
export type NewJobPosting = typeof jobPostings.$inferInsert;

/**
 * HRMS Domain: Recruitment — Candidates
 */
export const candidates = mysqlTable(
  'candidates',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 }).references(() => companies.id, {
      onDelete: 'cascade',
    }),
    candidateNumber: varchar('candidate_number', { length: 50 }).notNull(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    normalizedEmail: varchar('normalized_email', { length: 255 }),
    phone: varchar('phone', { length: 50 }),
    normalizedPhone: varchar('normalized_phone', { length: 50 }),
    location: varchar('location', { length: 255 }),
    currentCompany: varchar('current_company', { length: 255 }),
    currentDesignation: varchar('current_designation', { length: 255 }),
    totalExperienceYears: decimal('total_experience_years', { precision: 4, scale: 1 }).default(
      '0.0',
    ),
    relevantExperienceYears: decimal('relevant_experience_years', {
      precision: 4,
      scale: 1,
    }).default('0.0'),
    noticePeriodDays: int('notice_period_days').default(0),
    currentCtcLpa: decimal('current_ctc_lpa', { precision: 10, scale: 2 }),
    expectedCtcLpa: decimal('expected_ctc_lpa', { precision: 10, scale: 2 }),
    skills: json('skills').$type<string[]>(),
    tags: json('tags').$type<string[]>(),
    source: mysqlEnum('source', [
      'linkedin',
      'career_page',
      'referral',
      'agency',
      'naukri',
      'campus',
      'direct',
      'other',
    ])
      .default('direct')
      .notNull(),
    referredBy: varchar('referred_by', { length: 255 }),
    resumeUrl: varchar('resume_url', { length: 500 }),
    resumeFileName: varchar('resume_file_name', { length: 255 }),
    resumeStorageKey: varchar('resume_storage_key', { length: 500 }),
    resumeMimeType: varchar('resume_mime_type', { length: 120 }),
    resumeSizeBytes: int('resume_size_bytes'),
    resumeUploadedAt: timestamp('resume_uploaded_at'),
    scanStatus: mysqlEnum('scan_status', ['pending', 'clean', 'infected', 'scan_failed'])
      .default('pending')
      .notNull(),
    scanRetryCount: int('scan_retry_count').default(0).notNull(),
    parseStatus: mysqlEnum('parse_status', [
      'pending',
      'processing',
      'done',
      'failed',
      'failed_no_text',
      'skipped',
    ])
      .default('pending')
      .notNull(),
    retryCount: int('retry_count').default(0).notNull(),
    maxRetries: int('max_retries').default(3).notNull(),
    lastParseError: varchar('last_parse_error', { length: 500 }),
    parsedAt: timestamp('parsed_at'),
    parsedResumeData: json('parsed_resume_data').$type<{
      email?: string | null;
      phone?: string | null;
      linkedinUrl?: string | null;
      experienceYears?: number | null;
      skills?: string[];
      education?: string[];
      summary?: string | null;
    }>(),
    needsReview: boolean('needs_review').default(false).notNull(),
    legalHold: boolean('legal_hold').default(false).notNull(),
    anonymizedAt: timestamp('anonymized_at'),
    summary: text('summary'),
    status: mysqlEnum('status', ['active', 'archived', 'blacklisted']).default('active').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_candidates_tenant_number').on(table.tenantId, table.candidateNumber),
    uniqueIndex('idx_candidates_company_norm_email').on(table.companyId, table.normalizedEmail),
    index('idx_candidates_tenant').on(table.tenantId),
    index('idx_candidates_tenant_email').on(table.tenantId, table.email),
    index('idx_candidates_tenant_name').on(table.tenantId, table.lastName, table.firstName),
  ],
);

export type Candidate = typeof candidates.$inferSelect;
export type NewCandidate = typeof candidates.$inferInsert;

/**
 * HRMS Domain: Recruitment — Candidate Applications
 */
export const candidateApplications = mysqlTable(
  'candidate_applications',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    requisitionId: varchar('requisition_id', { length: 64 })
      .notNull()
      .references(() => jobRequisitions.id, { onDelete: 'cascade' }),
    jobPostingId: varchar('job_posting_id', { length: 64 }).references(() => jobPostings.id, {
      onDelete: 'set null',
    }),
    currentStageId: varchar('current_stage_id', { length: 64 }).references(
      () => recruitmentStages.id,
      { onDelete: 'set null' },
    ),
    stage: varchar('stage', { length: 50 }).default('applied').notNull(),
    status: mysqlEnum('status', ['active', 'hired', 'rejected', 'withdrawn'])
      .default('active')
      .notNull(),
    appliedAt: timestamp('applied_at').defaultNow().notNull(),
    assignedRecruiterId: varchar('assigned_recruiter_id', { length: 64 }).references(
      () => employees.id,
      { onDelete: 'set null' },
    ),
    rating: int('rating').default(0),
    rejectionReason: varchar('rejection_reason', { length: 500 }),
    rejectedAt: timestamp('rejected_at'),
    withdrawnAt: timestamp('withdrawn_at'),
    withdrawalReason: varchar('withdrawal_reason', { length: 500 }),
    hiredAt: timestamp('hired_at'),
    cooldownFlagged: boolean('cooldown_flagged').default(false).notNull(),
    cooldownFlagReason: varchar('cooldown_flag_reason', { length: 255 }),
    jdMatchScore: int('jd_match_score'),
    matchedSkills: json('matched_skills').$type<string[]>(),
    missingSkills: json('missing_skills').$type<string[]>(),
    matchReasons: json('match_reasons').$type<string[]>(),
    scoreSource: mysqlEnum('score_source', ['local', 'gemini']),
    consentAcceptedAt: timestamp('consent_accepted_at'),
    consentVersion: varchar('consent_version', { length: 40 }),
    aiConsentAccepted: boolean('ai_consent_accepted').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_candidate_apps_cand_req').on(table.candidateId, table.requisitionId),
    index('idx_candidate_apps_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_candidate_apps_candidate').on(table.candidateId),
    index('idx_candidate_apps_requisition').on(table.requisitionId),
    index('idx_candidate_apps_stage').on(table.companyId, table.stage),
    index('idx_candidate_apps_status').on(table.companyId, table.status),
  ],
);

export type CandidateApplication = typeof candidateApplications.$inferSelect;
export type NewCandidateApplication = typeof candidateApplications.$inferInsert;

/**
 * HRMS Domain: Recruitment — Staged Resume Uploads (tmp/ TTL tracking)
 */
export const recruitmentStagedResumes = mysqlTable(
  'recruitment_staged_resumes',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    storageKey: varchar('storage_key', { length: 500 }).notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 120 }).notNull(),
    sizeBytes: int('size_bytes').notNull(),
    scanStatus: mysqlEnum('scan_status', ['pending', 'clean', 'infected', 'scan_failed'])
      .default('pending')
      .notNull(),
    attachedCandidateId: varchar('attached_candidate_id', { length: 64 }),
    stagingToken: varchar('staging_token', { length: 128 }),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_staged_resumes_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_staged_resumes_orphan').on(table.attachedCandidateId, table.createdAt),
  ],
);

export type RecruitmentStagedResume = typeof recruitmentStagedResumes.$inferSelect;
export type NewRecruitmentStagedResume = typeof recruitmentStagedResumes.$inferInsert;

/**
 * HRMS Domain: Recruitment — Atomic Per-Tenant Candidate Number Counter
 */
export const recruitmentCandidateCounters = mysqlTable('recruitment_candidate_counters', {
  tenantId: varchar('tenant_id', { length: 64 }).primaryKey(),
  lastNumber: int('last_number').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});

/**
 * Platform Security: DB-backed Sliding/Fixed-Window Rate Limit Buckets
 */
export const rateLimitBuckets = mysqlTable('rate_limit_buckets', {
  bucketKey: varchar('bucket_key', { length: 255 }).primaryKey(),
  hits: int('hits').notNull().default(0),
  windowResetAt: timestamp('window_reset_at').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});

/**
 * HRMS Domain: Recruitment — Candidate Activity & Notes
 */
export const recruitmentActivities = mysqlTable(
  'recruitment_activities',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 64 })
      .notNull()
      .references(() => candidateApplications.id, { onDelete: 'cascade' }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    actorUserId: varchar('actor_user_id', { length: 64 }),
    actorName: varchar('actor_name', { length: 255 }),
    type: mysqlEnum('type', [
      'note',
      'stage_change',
      'status_change',
      'recruiter_assigned',
      'interview_scheduled',
      'interview_rescheduled',
      'interview_cancelled',
      'interview_completed',
      'rejection',
      'withdrawal',
    ]).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    content: text('content'),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_recruitment_act_app').on(table.applicationId, table.createdAt),
    index('idx_recruitment_act_candidate').on(table.candidateId),
    index('idx_recruitment_act_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type RecruitmentActivity = typeof recruitmentActivities.$inferSelect;
export type NewRecruitmentActivity = typeof recruitmentActivities.$inferInsert;

/**
 * HRMS Domain: Recruitment — Interviews
 */
export const recruitmentInterviews = mysqlTable(
  'recruitment_interviews',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 64 })
      .notNull()
      .references(() => candidateApplications.id, { onDelete: 'cascade' }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    roundName: varchar('round_name', { length: 100 }).notNull(),
    interviewType: mysqlEnum('interview_type', [
      'screening',
      'technical',
      'system_design',
      'managerial',
      'cultural_fit',
      'hr',
    ])
      .default('technical')
      .notNull(),
    scheduledDate: varchar('scheduled_date', { length: 10 }).notNull(), // YYYY-MM-DD
    startTime: varchar('start_time', { length: 5 }).notNull(), // HH:MM
    endTime: varchar('end_time', { length: 5 }).notNull(), // HH:MM
    durationMinutes: int('duration_minutes').default(60).notNull(),
    timezone: varchar('timezone', { length: 50 }).default('Asia/Kolkata').notNull(),
    locationOrLink: varchar('location_or_link', { length: 500 }),
    status: mysqlEnum('status', [
      'scheduled',
      'in_progress',
      'completed',
      'rescheduled',
      'cancelled',
    ])
      .default('scheduled')
      .notNull(),
    rescheduleReason: varchar('reschedule_reason', { length: 500 }),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    feedbackStatus: mysqlEnum('feedback_status', ['pending', 'submitted'])
      .default('pending')
      .notNull(),
    feedbackRecommendation: mysqlEnum('feedback_recommendation', [
      'strong_hire',
      'hire',
      'lean_hire',
      'lean_no_hire',
      'no_hire',
    ]),
    feedbackScore: int('feedback_score'),
    feedbackNotes: text('feedback_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_recruitment_int_app').on(table.applicationId),
    index('idx_recruitment_int_candidate').on(table.candidateId),
    index('idx_recruitment_int_comp_date').on(table.companyId, table.scheduledDate),
    index('idx_recruitment_int_status').on(table.companyId, table.status),
  ],
);

export type RecruitmentInterview = typeof recruitmentInterviews.$inferSelect;
export type NewRecruitmentInterview = typeof recruitmentInterviews.$inferInsert;

/**
 * HRMS Domain: Recruitment — Interview Panel Members
 */
export const recruitmentInterviewInterviewers = mysqlTable(
  'recruitment_interview_interviewers',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    interviewId: varchar('interview_id', { length: 64 })
      .notNull()
      .references(() => recruitmentInterviews.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 64 }).references(() => employees.id, {
      onDelete: 'set null',
    }),
    interviewerName: varchar('interviewer_name', { length: 255 }).notNull(),
    interviewerEmail: varchar('interviewer_email', { length: 255 }),
    interviewerRole: varchar('interviewer_role', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_recruitment_panel_int').on(table.interviewId),
    index('idx_recruitment_panel_emp').on(table.employeeId),
  ],
);

export type RecruitmentInterviewInterviewer = typeof recruitmentInterviewInterviewers.$inferSelect;
export type NewRecruitmentInterviewInterviewer =
  typeof recruitmentInterviewInterviewers.$inferInsert;

/**
 * HRMS Domain: Recruitment — Workforce Onboarding Handoff
 * Represents the bridge between a hired candidate application and the creation of a Workforce Employee record.
 */
export const recruitmentOnboardings = mysqlTable(
  'recruitment_onboardings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 64 })
      .notNull()
      .references(() => candidateApplications.id, { onDelete: 'cascade' }),
    createdEmployeeId: varchar('created_employee_id', { length: 64 }).references(
      () => employees.id,
      { onDelete: 'set null' },
    ),
    status: mysqlEnum('status', [
      'pending_review',
      'ready_for_confirmation',
      'completed',
      'cancelled',
    ])
      .default('pending_review')
      .notNull(),
    targetJoiningDate: varchar('target_joining_date', { length: 10 }),
    departmentId: varchar('department_id', { length: 64 }).references(() => departments.id, {
      onDelete: 'set null',
    }),
    designationId: varchar('designation_id', { length: 64 }).references(() => designations.id, {
      onDelete: 'set null',
    }),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id, {
      onDelete: 'set null',
    }),
    reportingManagerId: varchar('reporting_manager_id', { length: 64 }).references(
      () => employees.id,
      { onDelete: 'set null' },
    ),
    employmentType: mysqlEnum('employment_type', ['full_time', 'part_time', 'contract', 'intern'])
      .default('full_time')
      .notNull(),
    workflowTemplate: varchar('workflow_template', { length: 150 }),
    assignedPartner: varchar('assigned_partner', { length: 255 }),
    notes: text('notes'),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 64 }),
    reviewedAt: timestamp('reviewed_at'),
    confirmedByUserId: varchar('confirmed_by_user_id', { length: 64 }),
    confirmedAt: timestamp('confirmed_at'),
    cancelledByUserId: varchar('cancelled_by_user_id', { length: 64 }),
    cancelledAt: timestamp('cancelled_at'),
    cancellationReason: varchar('cancellation_reason', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_recruitment_onb_comp_app').on(table.companyId, table.applicationId),
    uniqueIndex('idx_recruitment_onb_comp_emp').on(table.companyId, table.createdEmployeeId),
    index('idx_recruitment_onb_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_recruitment_onb_candidate').on(table.candidateId),
    index('idx_recruitment_onb_status').on(table.companyId, table.status),
  ],
);

export type RecruitmentOnboarding = typeof recruitmentOnboardings.$inferSelect;
export type NewRecruitmentOnboarding = typeof recruitmentOnboardings.$inferInsert;

/**
 * HRMS Domain: Recruitment — Job Offers & Approval Workflow
 */
export const recruitmentOffers = mysqlTable(
  'recruitment_offers',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    offerNumber: varchar('offer_number', { length: 50 }).notNull(),
    applicationId: varchar('application_id', { length: 64 }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    jobRequisitionId: varchar('job_requisition_id', { length: 64 }),
    jobTitle: varchar('job_title', { length: 255 }).notNull(),
    department: varchar('department', { length: 150 }).default('General').notNull(),
    designationLevel: varchar('designation_level', { length: 100 }),
    workLocation: varchar('work_location', { length: 255 }),
    employmentType: varchar('employment_type', { length: 50 }).default('full_time').notNull(),
    currency: varchar('currency', { length: 10 }).default('INR').notNull(),
    compensation: json('compensation')
      .$type<{
        basePay: number;
        hra?: number;
        specialAllowance?: number;
        performanceBonus?: number;
        signingBonus?: number;
        equityGrantValue?: number;
        totalCtc: number;
      }>()
      .notNull(),
    approvalChain: json('approval_chain')
      .$type<
        Array<{
          id: string;
          approverName: string;
          approverRole: string;
          status: 'pending' | 'approved' | 'rejected';
          actionDate?: string;
          comments?: string;
          /** Who actually acted on the step (separation of duties is enforced on it). */
          approverUserId?: string | null;
          approverEmail?: string | null;
        }>
      >()
      .notNull(),
    status: mysqlEnum('status', [
      'draft',
      'pending_approval',
      'approved',
      'sent',
      'accepted',
      'declined',
      'expired',
      'revoked',
    ])
      .default('draft')
      .notNull(),
    offeredDate: varchar('offered_date', { length: 20 }),
    expiryDate: varchar('expiry_date', { length: 20 }).notNull(),
    targetJoiningDate: varchar('target_joining_date', { length: 20 }).notNull(),
    acceptedDate: varchar('accepted_date', { length: 20 }),
    declinedReason: text('declined_reason'),
    notes: text('notes'),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_recruitment_offers_comp_num').on(table.companyId, table.offerNumber),
    index('idx_recruitment_offers_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_recruitment_offers_cand').on(table.candidateId),
    index('idx_recruitment_offers_status').on(table.companyId, table.status),
    foreignKey({
      name: 'fk_rec_offers_app',
      columns: [table.applicationId],
      foreignColumns: [candidateApplications.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_rec_offers_req',
      columns: [table.jobRequisitionId],
      foreignColumns: [jobRequisitions.id],
    }).onDelete('set null'),
  ],
);

export type RecruitmentOffer = typeof recruitmentOffers.$inferSelect;
export type NewRecruitmentOffer = typeof recruitmentOffers.$inferInsert;

/**
 * HRMS Domain: Recruitment — Practical & Technical Assessments
 */
export const recruitmentAssessments = mysqlTable(
  'recruitment_assessments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    applicationId: varchar('application_id', { length: 64 }),
    candidateId: varchar('candidate_id', { length: 64 })
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    jobRequisitionId: varchar('job_requisition_id', { length: 64 }),
    title: varchar('title', { length: 255 }).notNull(),
    type: mysqlEnum('type', [
      'coding_challenge',
      'design_project',
      'take_home_assignment',
      'aptitude_cognitive',
      'domain_case_study',
    ]).notNull(),
    status: mysqlEnum('status', [
      'assigned',
      'in_progress',
      'submitted',
      'under_review',
      'evaluated',
      'expired',
    ])
      .default('assigned')
      .notNull(),
    platform: varchar('platform', { length: 120 }).notNull(),
    testLink: varchar('test_link', { length: 500 }),
    instructions: text('instructions'),
    assignedDate: varchar('assigned_date', { length: 20 }).notNull(),
    dueDate: varchar('due_date', { length: 20 }).notNull(),
    submittedDate: varchar('submitted_date', { length: 20 }),
    submissionUrl: varchar('submission_url', { length: 500 }),
    submissionNotes: text('submission_notes'),
    evaluatorName: varchar('evaluator_name', { length: 150 }),
    evaluatorRole: varchar('evaluator_role', { length: 150 }),
    score: int('score'),
    maxScore: int('max_score').default(100).notNull(),
    decision: mysqlEnum('decision', ['passed', 'failed', 'needs_follow_up']),
    criteriaScores: json('criteria_scores').$type<
      Array<{
        id: string;
        name: string;
        score: number;
        maxScore: number;
        notes?: string;
      }>
    >(),
    evaluatorFeedback: text('evaluator_feedback'),
    evaluatedDate: varchar('evaluated_date', { length: 20 }),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_recruitment_asmt_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_recruitment_asmt_cand').on(table.candidateId),
    index('idx_recruitment_asmt_status').on(table.companyId, table.status),
    foreignKey({
      name: 'fk_rec_asmt_app',
      columns: [table.applicationId],
      foreignColumns: [candidateApplications.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_rec_asmt_req',
      columns: [table.jobRequisitionId],
      foreignColumns: [jobRequisitions.id],
    }).onDelete('set null'),
  ],
);

export type RecruitmentAssessment = typeof recruitmentAssessments.$inferSelect;
export type NewRecruitmentAssessment = typeof recruitmentAssessments.$inferInsert;

/**
 * HRMS Domain: Recruitment — Talent Pool & DPDP Consent Tracking
 */
export const recruitmentTalentPool = mysqlTable(
  'recruitment_talent_pool',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    talentNumber: varchar('talent_number', { length: 50 }).notNull(),
    candidateId: varchar('candidate_id', { length: 64 }).references(() => candidates.id, {
      onDelete: 'set null',
    }),
    fullName: varchar('full_name', { length: 200 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 50 }),
    currentTitle: varchar('current_title', { length: 200 }),
    currentCompany: varchar('current_company', { length: 200 }),
    location: varchar('location', { length: 200 }),
    experienceYears: int('experience_years').default(0).notNull(),
    source: mysqlEnum('source', [
      'silver_medalist',
      'past_applicant',
      'referral',
      'sourced',
      'executive_network',
    ])
      .default('past_applicant')
      .notNull(),
    status: mysqlEnum('status', ['available', 'passive', 're_engaged', 'do_not_contact'])
      .default('available')
      .notNull(),
    primaryRole: varchar('primary_role', { length: 200 }).notNull(),
    skills: json('skills').$type<string[]>().notNull(),
    tags: json('tags').$type<string[]>().notNull(),
    previousApplication: json('previous_application').$type<{
      jobId: string;
      jobTitle: string;
      jobCode: string;
      appliedDate: string;
      lastStageReached: string;
      rejectionReason?: string;
    }>(),
    consentStatus: mysqlEnum('consent_status', [
      'active_consent',
      'consent_expiring_soon',
      'consent_expired',
      'revoked',
    ])
      .default('active_consent')
      .notNull(),
    consentGrantedDate: varchar('consent_granted_date', { length: 20 }).notNull(),
    consentExpiryDate: varchar('consent_expiry_date', { length: 20 }).notNull(),
    consentSource: varchar('consent_source', { length: 120 }).default('Candidate Portal'),
    engagementHistory: json('engagement_history')
      .$type<
        Array<{
          id: string;
          date: string;
          type: 'email' | 'call' | 'linkedin' | 'note';
          summary: string;
          contactedBy: string;
        }>
      >()
      .notNull(),
    notes: text('notes'),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_recruitment_talent_comp_num').on(table.companyId, table.talentNumber),
    index('idx_recruitment_talent_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_recruitment_talent_status').on(table.companyId, table.status),
  ],
);

export type RecruitmentTalentPoolRecord = typeof recruitmentTalentPool.$inferSelect;
export type NewRecruitmentTalentPoolRecord = typeof recruitmentTalentPool.$inferInsert;

/**
 * HRMS Domain: Shifts — Database-backed Shift Management
 * Defines reusable company work shift templates with timing rules, break allowance, and grace periods.
 */
export const hrmsShifts = mysqlTable(
  'hrms_shifts',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    description: text('description'),
    startTime: varchar('start_time', { length: 5 }).notNull(), // 'HH:mm'
    endTime: varchar('end_time', { length: 5 }).notNull(), // 'HH:mm'
    workingDays: json('working_days').$type<string[]>().notNull(),
    weeklyOffConfig: json('weekly_off_config').$type<WeeklyOffConfig | null>(),
    breakMinutes: int('break_minutes').default(60).notNull(),
    lunchMinutes: int('lunch_minutes').default(30).notNull(),
    graceMinutes: int('grace_minutes').default(15).notNull(),
    isOvernight: boolean('is_overnight').default(false).notNull(),
    color: varchar('color', { length: 20 }).default('#2563EB'),
    isActive: boolean('is_active').default(true).notNull(),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_hrms_shifts_comp_code').on(table.companyId, table.code),
    index('idx_hrms_shifts_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_hrms_shifts_comp_active').on(table.companyId, table.isActive),
  ],
);

export type HrmsShift = typeof hrmsShifts.$inferSelect;
export type NewHrmsShift = typeof hrmsShifts.$inferInsert;

/**
 * HRMS Domain: Shifts — Shift Assignments
 * Maps shifts to individual employees, departments, or work locations with effective date windows.
 */
export const hrmsShiftAssignments = mysqlTable(
  'hrms_shift_assignments',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    shiftId: varchar('shift_id', { length: 64 })
      .notNull()
      .references(() => hrmsShifts.id, { onDelete: 'cascade' }),
    assignmentScope: mysqlEnum('assignment_scope', [
      'employee',
      'department',
      'location',
    ]).notNull(),
    employeeId: varchar('employee_id', { length: 64 }).references(() => employees.id, {
      onDelete: 'cascade',
    }),
    departmentId: varchar('department_id', { length: 64 }).references(() => departments.id, {
      onDelete: 'cascade',
    }),
    locationId: varchar('location_id', { length: 64 }).references(() => locations.id, {
      onDelete: 'cascade',
    }),
    effectiveStartDate: varchar('effective_start_date', { length: 10 }).notNull(), // 'YYYY-MM-DD'
    effectiveEndDate: varchar('effective_end_date', { length: 10 }), // 'YYYY-MM-DD', null if indefinite
    isActive: boolean('is_active').default(true).notNull(),
    notes: text('notes'),
    createdBy: varchar('created_by', { length: 64 }),
    updatedBy: varchar('updated_by', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_hrms_shift_asgn_tenant_comp').on(table.tenantId, table.companyId),
    index('idx_hrms_shift_asgn_shift').on(table.shiftId),
    index('idx_hrms_shift_asgn_emp').on(table.companyId, table.assignmentScope, table.employeeId),
    index('idx_hrms_shift_asgn_dept').on(
      table.companyId,
      table.assignmentScope,
      table.departmentId,
    ),
    index('idx_hrms_shift_asgn_loc').on(table.companyId, table.assignmentScope, table.locationId),
    index('idx_hrms_shift_asgn_dates').on(table.effectiveStartDate, table.effectiveEndDate),
  ],
);

export type HrmsShiftAssignment = typeof hrmsShiftAssignments.$inferSelect;
export type NewHrmsShiftAssignment = typeof hrmsShiftAssignments.$inferInsert;

/**
 * Workforce: Employee Bulk Imports
 * Tracks import batches, file metadata, counts, options, and status.
 */
export const employeeImports = mysqlTable(
  'employee_imports',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileFormat: mysqlEnum('file_format', ['xlsx', 'csv']).notNull(),
    fileSize: int('file_size').notNull(),
    totalRecords: int('total_records').default(0).notNull(),
    validRecords: int('valid_records').default(0).notNull(),
    errorRecords: int('error_records').default(0).notNull(),
    duplicateRecords: int('duplicate_records').default(0).notNull(),
    importedRecords: int('imported_records').default(0).notNull(),
    status: mysqlEnum('status', [
      'pending',
      'validating',
      'validated',
      'processing',
      'completed',
      'completed_with_errors',
      'failed',
      'cancelled',
    ])
      .default('pending')
      .notNull(),
    options: json('options').$type<{
      skipDuplicates?: boolean;
      sendInvitations?: boolean;
      autoGenerateId?: boolean;
    }>(),
    createdByUserId: varchar('created_by_user_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('idx_employee_imports_tenant_company').on(table.tenantId, table.companyId),
    index('idx_employee_imports_status').on(table.status),
    index('idx_employee_imports_created_at').on(table.createdAt),
  ],
);

export type EmployeeImport = typeof employeeImports.$inferSelect;
export type NewEmployeeImport = typeof employeeImports.$inferInsert;

/**
 * Workforce: Employee Bulk Import Rows & Error Audit Details
 * Tracks row-level validation results, error categories, and raw payload.
 */
export const employeeImportRows = mysqlTable(
  'employee_import_rows',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    importId: varchar('import_id', { length: 64 })
      .notNull()
      .references(() => employeeImports.id, { onDelete: 'cascade' }),
    rowNumber: int('row_number').notNull(),
    employeeName: varchar('employee_name', { length: 255 }),
    employeeNumber: varchar('employee_number', { length: 100 }),
    workEmail: varchar('work_email', { length: 255 }),
    status: mysqlEnum('status', ['valid', 'error', 'duplicate', 'imported', 'skipped']).notNull(),
    issues: json('issues').$type<
      Array<{
        category: 'required' | 'format' | 'duplicate' | 'reference';
        field: string;
        message: string;
      }>
    >(),
    rawData: json('raw_data').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_import_rows_import_id').on(table.importId),
    index('idx_import_rows_status').on(table.status),
    index('idx_import_rows_row_number').on(table.importId, table.rowNumber),
  ],
);

export type EmployeeImportRow = typeof employeeImportRows.$inferSelect;
export type NewEmployeeImportRow = typeof employeeImportRows.$inferInsert;

/**
 * Platform Capability: Company AI Configuration & Privacy Guardrails (ADR-022).
 */
export const companyAiSettings = mysqlTable(
  'company_ai_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').default(false).notNull(),
    strictLocalOnly: boolean('strict_local_only').default(true).notNull(),
    provider: varchar('provider', { length: 32 }).default('gemini').notNull(),
    model: varchar('model', { length: 64 }).default('gemini-2.5-flash').notNull(),
    encryptedApiKey: text('encrypted_api_key'),
    features: json('features')
      .$type<{
        smartEmployeeImport: boolean;
      }>()
      .notNull(),
    updatedByUserId: varchar('updated_by_user_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (t) => ({
    companyUniqueIdx: uniqueIndex('company_ai_settings_company_idx').on(t.tenantId, t.companyId),
  }),
);

export type CompanyAiSettingsRow = typeof companyAiSettings.$inferSelect;
export type NewCompanyAiSettingsRow = typeof companyAiSettings.$inferInsert;

/**
 * Platform Capability: settings plans BEZENT AI built from a company's policies (ADR-033).
 * Holds the plan with short quotes, never the policy files, and what applying it changed.
 */
export const aiSetupPlans = mysqlTable(
  'ai_setup_plans',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    /** Only this person can approve, retry or undo the plan. */
    createdByUserId: varchar('created_by_user_id', { length: 64 }).notNull(),
    status: mysqlEnum('status', ['ready', 'applying', 'applied', 'undoing'])
      .default('ready')
      .notNull(),
    plan: json('plan').$type<Record<string, unknown>>().notNull(),
    /** Per group: the approved values, the values they replaced and what happened. */
    results: json('results').$type<Record<string, unknown>[]>(),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_ai_setup_plans_company').on(table.tenantId, table.companyId, table.createdByUserId),
  ],
);

export type AiSetupPlanRow = typeof aiSetupPlans.$inferSelect;

/**
 * HRMS Domain: Recruitment / Hiring Settings V1.
 * Company-scoped configuration governing requisitions, pipeline SLAs, interviews,
 * assessments, offers, talent pool DPDP privacy, and onboarding handoff.
 */
export const recruitmentSettings = mysqlTable(
  'recruitment_settings',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    tenantId: varchar('tenant_id', { length: 64 }).notNull(),
    companyId: varchar('company_id', { length: 64 })
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    requisitionCodePrefix: varchar('requisition_code_prefix', { length: 16 })
      .default('REQ-')
      .notNull(),
    requisitionSlaDays: int('requisition_sla_days').default(30).notNull(),
    duplicateWindowDays: int('duplicate_window_days').default(90).notNull(),
    defaultCurrency: varchar('default_currency', { length: 8 }).default('INR').notNull(),
    publicCareersEnabled: boolean('public_careers_enabled').default(true).notNull(),
    publicDailyApplicationCap: int('public_daily_application_cap').default(100).notNull(),
    dailyCapNotifiedDate: varchar('daily_cap_notified_date', { length: 10 }),
    stageInactivityDays: int('stage_inactivity_days').default(7).notNull(),
    requireScorecardBeforeMove: boolean('require_scorecard_before_move').default(false).notNull(),
    requireRejectionReason: boolean('require_rejection_reason').default(true).notNull(),
    requisitionApprovalRequired: boolean('requisition_approval_required').default(true).notNull(),
    requireSalaryBandOnRequisition: boolean('require_salary_band_on_requisition')
      .default(false)
      .notNull(),
    autoCloseFilledRequisition: boolean('auto_close_filled_requisition').default(true).notNull(),
    interviewFeedbackSlaHours: int('interview_feedback_sla_hours').default(24).notNull(),
    defaultInterviewDurationMins: int('default_interview_duration_mins').default(45).notNull(),
    defaultInterviewMode: varchar('default_interview_mode', { length: 32 })
      .default('video')
      .notNull(),
    blindFeedbackEnabled: boolean('blind_feedback_enabled').default(true).notNull(),
    assessmentExpiryDays: int('assessment_expiry_days').default(7).notNull(),
    assessmentPassScorePct: int('assessment_pass_score_pct').default(70).notNull(),
    assessmentAutoReminder: boolean('assessment_auto_reminder').default(true).notNull(),
    offerCodePrefix: varchar('offer_code_prefix', { length: 16 }).default('OFR-').notNull(),
    offerValidityDays: int('offer_validity_days').default(7).notNull(),
    offerApprovalRequired: boolean('offer_approval_required').default(true).notNull(),
    offerEsignRequired: boolean('offer_esign_required').default(true).notNull(),
    talentPoolConsentMonths: int('talent_pool_consent_months').default(12).notNull(),
    consentRenewalReminderDays: int('consent_renewal_reminder_days').default(30).notNull(),
    reapplicationCooldownDays: int('reapplication_cooldown_days').default(90).notNull(),
    autoSuggestSilverMedalists: boolean('auto_suggest_silver_medalists').default(true).notNull(),
    autoCreateOnboardingOnOfferAccept: boolean('auto_create_onboarding_on_offer_accept')
      .default(true)
      .notNull(),
    notifyOnNewApplication: boolean('notify_on_new_application').default(true).notNull(),
    notifyOnInterviewScheduled: boolean('notify_on_interview_scheduled').default(true).notNull(),
    notifyOnFeedbackOverdue: boolean('notify_on_feedback_overdue').default(true).notNull(),
    notifyOnOfferStatusChange: boolean('notify_on_offer_status_change').default(true).notNull(),
    updatedByUserId: varchar('updated_by_user_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_recruitment_settings_company').on(table.companyId),
    index('idx_recruitment_settings_tenant_comp').on(table.tenantId, table.companyId),
  ],
);

export type RecruitmentSettingsRow = typeof recruitmentSettings.$inferSelect;
export type NewRecruitmentSettingsRow = typeof recruitmentSettings.$inferInsert;
