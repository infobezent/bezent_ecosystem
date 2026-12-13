// GENERATED FILE: do not edit. Source: the web navigation catalogs (ADR-023).
// Regenerate: npm run test --workspace=apps/web -- -u src/app/config/aiNavigationManifest.test.ts
import type { AiNavigationEntry } from '../types/ai.types.js';

export const AI_NAVIGATION_ENTRIES: readonly AiNavigationEntry[] = [
  {
    "id": "hrms.dashboard.overview",
    "workspace": "hrms",
    "area": "Dashboard",
    "label": "Overview",
    "keywords": [
      "dashboard",
      "overview"
    ],
    "path": "/hrms/dashboard/overview",
    "permissionGroups": [
      [
        "hrms.dashboard.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.dashboard.analytics",
    "workspace": "hrms",
    "area": "Dashboard",
    "label": "Analytics",
    "keywords": [
      "dashboard",
      "analytics"
    ],
    "path": "/hrms/dashboard/analytics",
    "permissionGroups": [
      [
        "hrms.dashboard.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.dashboard.activity",
    "workspace": "hrms",
    "area": "Dashboard",
    "label": "Activity",
    "keywords": [
      "dashboard",
      "activity"
    ],
    "path": "/hrms/dashboard/activity",
    "permissionGroups": [
      [
        "hrms.dashboard.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.attendance.overview",
    "workspace": "hrms",
    "area": "Attendance",
    "label": "Overview",
    "description": "Track check-ins, fix attendance, approve on-duty, overtime and comp-off, and get the month ready for payroll.",
    "keywords": [
      "attendance",
      "check in",
      "late",
      "regularization",
      "punch",
      "missing punch",
      "overtime",
      "comp-off",
      "on-duty",
      "od",
      "lop",
      "payroll lock",
      "requests",
      "overview"
    ],
    "path": "/hrms/attendance/overview",
    "permissionGroups": [
      [
        "hrms.attendance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.attendance.daily-log",
    "workspace": "hrms",
    "area": "Attendance",
    "label": "Attendance",
    "description": "Track check-ins, fix attendance, approve on-duty, overtime and comp-off, and get the month ready for payroll.",
    "keywords": [
      "attendance",
      "check in",
      "late",
      "regularization",
      "punch",
      "missing punch",
      "overtime",
      "comp-off",
      "on-duty",
      "od",
      "lop",
      "payroll lock",
      "requests",
      "daily log"
    ],
    "path": "/hrms/attendance/daily-log",
    "permissionGroups": [
      [
        "hrms.attendance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.attendance.regularization",
    "workspace": "hrms",
    "area": "Attendance",
    "label": "Requests",
    "description": "Track check-ins, fix attendance, approve on-duty, overtime and comp-off, and get the month ready for payroll.",
    "keywords": [
      "attendance",
      "check in",
      "late",
      "regularization",
      "punch",
      "missing punch",
      "overtime",
      "comp-off",
      "on-duty",
      "od",
      "lop",
      "payroll lock",
      "requests"
    ],
    "path": "/hrms/attendance/regularization",
    "permissionGroups": [
      [
        "hrms.attendance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.attendance.exceptions",
    "workspace": "hrms",
    "area": "Attendance",
    "label": "Exceptions",
    "description": "Track check-ins, fix attendance, approve on-duty, overtime and comp-off, and get the month ready for payroll.",
    "keywords": [
      "attendance",
      "check in",
      "late",
      "regularization",
      "punch",
      "missing punch",
      "overtime",
      "comp-off",
      "on-duty",
      "od",
      "lop",
      "payroll lock",
      "requests",
      "exceptions"
    ],
    "path": "/hrms/attendance/exceptions",
    "permissionGroups": [
      [
        "hrms.attendance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.attendance.reports",
    "workspace": "hrms",
    "area": "Attendance",
    "label": "Reports",
    "description": "Track check-ins, fix attendance, approve on-duty, overtime and comp-off, and get the month ready for payroll.",
    "keywords": [
      "attendance",
      "check in",
      "late",
      "regularization",
      "punch",
      "missing punch",
      "overtime",
      "comp-off",
      "on-duty",
      "od",
      "lop",
      "payroll lock",
      "requests",
      "reports"
    ],
    "path": "/hrms/attendance/reports",
    "permissionGroups": [
      [
        "hrms.attendance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.leave.overview",
    "workspace": "hrms",
    "area": "Leave",
    "label": "Overview",
    "description": "Manage time-off requests, balances, and holidays",
    "keywords": [
      "leave",
      "time off",
      "holiday",
      "vacation",
      "overview"
    ],
    "path": "/hrms/leave/overview",
    "permissionGroups": [
      [
        "hrms.leave.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.leave.requests",
    "workspace": "hrms",
    "area": "Leave",
    "label": "Requests",
    "description": "Manage time-off requests, balances, and holidays",
    "keywords": [
      "leave",
      "time off",
      "holiday",
      "vacation",
      "requests"
    ],
    "path": "/hrms/leave/requests",
    "permissionGroups": [
      [
        "hrms.leave.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.leave.balances",
    "workspace": "hrms",
    "area": "Leave",
    "label": "Balances",
    "description": "Manage time-off requests, balances, and holidays",
    "keywords": [
      "leave",
      "time off",
      "holiday",
      "vacation",
      "balances"
    ],
    "path": "/hrms/leave/balances",
    "permissionGroups": [
      [
        "hrms.leave.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.leave.calendar",
    "workspace": "hrms",
    "area": "Leave",
    "label": "Calendar",
    "description": "Manage time-off requests, balances, and holidays",
    "keywords": [
      "leave",
      "time off",
      "holiday",
      "vacation",
      "calendar"
    ],
    "path": "/hrms/leave/calendar",
    "permissionGroups": [
      [
        "hrms.leave.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.leave.reports",
    "workspace": "hrms",
    "area": "Leave",
    "label": "Reports",
    "description": "Manage time-off requests, balances, and holidays",
    "keywords": [
      "leave",
      "time off",
      "holiday",
      "vacation",
      "reports"
    ],
    "path": "/hrms/leave/reports",
    "permissionGroups": [
      [
        "hrms.leave.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.overview",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Overview",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "overview"
    ],
    "path": "/hrms/recruitment/overview",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.job-openings",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Job Openings",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "job openings"
    ],
    "path": "/hrms/recruitment/job-openings",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.candidates",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Candidates",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "candidates"
    ],
    "path": "/hrms/recruitment/candidates",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.interviews",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Interviews",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "interviews"
    ],
    "path": "/hrms/recruitment/interviews",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.offers",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Offers",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "offers"
    ],
    "path": "/hrms/recruitment/offers",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.recruitment.reports",
    "workspace": "hrms",
    "area": "Hiring",
    "label": "Hiring Reports",
    "description": "Manage hiring workflows and candidate pipelines",
    "keywords": [
      "hiring",
      "recruitment",
      "hire",
      "talent",
      "jobs",
      "applicants",
      "openings",
      "hiring reports",
      "reports"
    ],
    "path": "/hrms/recruitment/reports",
    "permissionGroups": [
      [
        "hrms.recruitment.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.overview",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Overview",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration",
      "overview"
    ],
    "path": "/hrms/workforce/overview",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.employees",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Employees",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/employees",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.onboarding",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Onboarding",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/onboarding",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.transfers",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Transfers",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/transfers",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.promotions",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Promotions",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/promotions",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.offboarding",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Offboarding",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/offboarding",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.workforce.records",
    "workspace": "hrms",
    "area": "Workforce",
    "label": "Records",
    "description": "Workforce directory, onboarding, employment lifecycle actions, and employee records",
    "keywords": [
      "workforce",
      "employees",
      "directory",
      "onboarding",
      "transfers",
      "promotions",
      "offboarding",
      "records",
      "admin",
      "administration"
    ],
    "path": "/hrms/workforce/records",
    "permissionGroups": [
      [
        "hrms.administration.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.payroll",
    "workspace": "hrms",
    "area": "Payroll",
    "label": "Payroll",
    "description": "Manage payroll processing and employee pay",
    "keywords": [
      "payroll",
      "salary",
      "payslip",
      "pay run"
    ],
    "path": "/hrms/payroll",
    "permissionGroups": [
      [
        "hrms.payroll.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.performance.goals",
    "workspace": "hrms",
    "area": "Performance",
    "label": "Goals & OKRs",
    "description": "Appraisals, reviews, and 360 feedback cycles",
    "keywords": [
      "performance",
      "appraisal",
      "review",
      "goals",
      "okr",
      "goals & okrs",
      "okrs"
    ],
    "path": "/hrms/performance/goals",
    "permissionGroups": [
      [
        "hrms.performance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.performance.appraisals",
    "workspace": "hrms",
    "area": "Performance",
    "label": "Appraisals",
    "description": "Appraisals, reviews, and 360 feedback cycles",
    "keywords": [
      "performance",
      "appraisal",
      "review",
      "goals",
      "okr",
      "appraisals"
    ],
    "path": "/hrms/performance/appraisals",
    "permissionGroups": [
      [
        "hrms.performance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.performance.feedback",
    "workspace": "hrms",
    "area": "Performance",
    "label": "360 Feedback",
    "description": "Appraisals, reviews, and 360 feedback cycles",
    "keywords": [
      "performance",
      "appraisal",
      "review",
      "goals",
      "okr",
      "360 feedback",
      "feedback"
    ],
    "path": "/hrms/performance/feedback",
    "permissionGroups": [
      [
        "hrms.performance.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.learning",
    "workspace": "hrms",
    "area": "Learning",
    "label": "Learning",
    "description": "Courses, training programs, and skill development",
    "keywords": [
      "learning",
      "training",
      "courses",
      "skills"
    ],
    "path": "/hrms/learning",
    "permissionGroups": [
      [
        "hrms.learning.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.timesheets.time-log",
    "workspace": "hrms",
    "area": "Timesheets",
    "label": "Timer & Log",
    "description": "Live timer, weekly time cards and project hours",
    "keywords": [
      "timesheets",
      "time tracker",
      "timer",
      "hours",
      "time card",
      "timer & log",
      "log",
      "time log"
    ],
    "path": "/hrms/timesheets/time-log",
    "permissionGroups": [
      [
        "hrms.timesheets.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.timesheets.weekly",
    "workspace": "hrms",
    "area": "Timesheets",
    "label": "Weekly Timesheets",
    "description": "Live timer, weekly time cards and project hours",
    "keywords": [
      "timesheets",
      "time tracker",
      "timer",
      "hours",
      "time card",
      "weekly timesheets",
      "weekly"
    ],
    "path": "/hrms/timesheets/weekly",
    "permissionGroups": [
      [
        "hrms.timesheets.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.timesheets.project-hours",
    "workspace": "hrms",
    "area": "Timesheets",
    "label": "Project Hours",
    "description": "Live timer, weekly time cards and project hours",
    "keywords": [
      "timesheets",
      "time tracker",
      "timer",
      "hours",
      "time card",
      "project hours"
    ],
    "path": "/hrms/timesheets/project-hours",
    "permissionGroups": [
      [
        "hrms.timesheets.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.timesheets.approvals",
    "workspace": "hrms",
    "area": "Timesheets",
    "label": "Approvals",
    "description": "Live timer, weekly time cards and project hours",
    "keywords": [
      "timesheets",
      "time tracker",
      "timer",
      "hours",
      "time card",
      "approvals"
    ],
    "path": "/hrms/timesheets/approvals",
    "permissionGroups": [
      [
        "hrms.timesheets.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.organization.departments",
    "workspace": "hrms",
    "area": "Organization",
    "label": "Departments",
    "description": "Company structure, departments, and reporting hierarchy",
    "keywords": [
      "organization",
      "departments",
      "hierarchy",
      "teams",
      "structure"
    ],
    "path": "/hrms/organization/departments",
    "permissionGroups": [
      [
        "hrms.organization.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.organization.org-chart",
    "workspace": "hrms",
    "area": "Organization",
    "label": "Org Chart",
    "description": "Company structure, departments, and reporting hierarchy",
    "keywords": [
      "organization",
      "departments",
      "hierarchy",
      "teams",
      "structure",
      "org chart"
    ],
    "path": "/hrms/organization/org-chart",
    "permissionGroups": [
      [
        "hrms.organization.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.shifts",
    "workspace": "hrms",
    "area": "Shifts",
    "label": "Shifts",
    "description": "Schedule work shifts, rotations, and rosters",
    "keywords": [
      "shifts",
      "roster",
      "rotation",
      "schedule"
    ],
    "path": "/hrms/shifts",
    "permissionGroups": [
      [
        "hrms.shifts.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.career",
    "workspace": "hrms",
    "area": "Career Paths",
    "label": "Career Paths",
    "description": "Career progression, competencies, and promotion tracks",
    "keywords": [
      "career paths",
      "career",
      "promotion",
      "competency"
    ],
    "path": "/hrms/career",
    "permissionGroups": [
      [
        "hrms.career.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.compensation",
    "workspace": "hrms",
    "area": "Compensation",
    "label": "Compensation",
    "description": "Salary structures, bonuses, and compensation bands",
    "keywords": [
      "compensation",
      "bonus",
      "bands",
      "salary structure"
    ],
    "path": "/hrms/compensation",
    "permissionGroups": [
      [
        "hrms.compensation.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.benefits",
    "workspace": "hrms",
    "area": "Benefits",
    "label": "Benefits",
    "description": "Health insurance, employee perks, and allowances",
    "keywords": [
      "benefits",
      "insurance",
      "perks",
      "allowance"
    ],
    "path": "/hrms/benefits",
    "permissionGroups": [
      [
        "hrms.benefits.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.documents",
    "workspace": "hrms",
    "area": "Documents",
    "label": "Documents",
    "description": "Store and manage HR documents, letters, and policies",
    "keywords": [
      "documents",
      "letters",
      "policies",
      "files"
    ],
    "path": "/hrms/documents",
    "permissionGroups": [
      [
        "hrms.documents.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.assets",
    "workspace": "hrms",
    "area": "Assets",
    "label": "Assets",
    "description": "Track company equipment, laptops, and hardware licenses",
    "keywords": [
      "assets",
      "equipment",
      "laptop",
      "hardware"
    ],
    "path": "/hrms/assets",
    "permissionGroups": [
      [
        "hrms.assets.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.requests",
    "workspace": "hrms",
    "area": "Employee Requests",
    "label": "Employee Requests",
    "description": "Helpdesk, letter requests, and workplace services",
    "keywords": [
      "employee requests",
      "requests",
      "helpdesk",
      "service desk",
      "letters"
    ],
    "path": "/hrms/requests",
    "permissionGroups": [
      [
        "hrms.requests.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.sop",
    "workspace": "hrms",
    "area": "Standard Operations",
    "label": "Standard Operations",
    "description": "Standard operating procedures, policies, and operational workflows",
    "keywords": [
      "standard operations",
      "sop",
      "procedures",
      "policies"
    ],
    "path": "/hrms/sop",
    "permissionGroups": [
      [
        "hrms.sop.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.reports",
    "workspace": "hrms",
    "area": "Reports",
    "label": "Reports",
    "description": "HR reports and analytics across every module",
    "keywords": [
      "reports",
      "analytics",
      "insights",
      "export"
    ],
    "path": "/hrms/reports",
    "permissionGroups": [
      [
        "hrms.reports.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "hrms.settings",
    "workspace": "hrms",
    "area": "HR Settings",
    "label": "HR Settings",
    "keywords": [
      "hr settings",
      "settings"
    ],
    "path": "/hrms/settings",
    "permissionGroups": [
      [
        "hrms.settings.view",
        "hrms.administration.view"
      ]
    ]
  },
  {
    "id": "super-admin.overview.dashboard",
    "workspace": "super_admin",
    "area": "Overview",
    "label": "Dashboard",
    "description": "Executive overview of tenants, companies, users, and platform activities.",
    "keywords": [
      "overview",
      "dashboard"
    ],
    "path": "/super-admin/dashboard",
    "permissionGroups": []
  },
  {
    "id": "super-admin.tenants",
    "workspace": "super_admin",
    "area": "Tenants",
    "label": "Tenants",
    "description": "Manage customer organizations and tenant access.",
    "keywords": [
      "tenants"
    ],
    "path": "/super-admin/tenants",
    "permissionGroups": []
  },
  {
    "id": "super-admin.subscriptions.plans",
    "workspace": "super_admin",
    "area": "Billing",
    "label": "Plans",
    "description": "Commercial subscription plans, customer subscriptions, and application entitlements.",
    "keywords": [
      "billing",
      "subscriptions",
      "plans"
    ],
    "path": "/super-admin/subscriptions/plans",
    "permissionGroups": []
  },
  {
    "id": "super-admin.subscriptions.tenant-subscriptions",
    "workspace": "super_admin",
    "area": "Billing",
    "label": "Tenant Subscriptions",
    "description": "Commercial subscription plans, customer subscriptions, and application entitlements.",
    "keywords": [
      "billing",
      "subscriptions",
      "tenant subscriptions"
    ],
    "path": "/super-admin/subscriptions/tenants",
    "permissionGroups": []
  },
  {
    "id": "super-admin.subscriptions.entitlements",
    "workspace": "super_admin",
    "area": "Billing",
    "label": "Entitlements",
    "description": "Commercial subscription plans, customer subscriptions, and application entitlements.",
    "keywords": [
      "billing",
      "subscriptions",
      "entitlements"
    ],
    "path": "/super-admin/subscriptions/entitlements",
    "permissionGroups": []
  },
  {
    "id": "super-admin.applications.app-catalog",
    "workspace": "super_admin",
    "area": "Applications",
    "label": "Application Catalog",
    "description": "Platform application catalog and business module registry.",
    "keywords": [
      "applications",
      "application catalog",
      "app catalog"
    ],
    "path": "/super-admin/applications/catalog",
    "permissionGroups": []
  },
  {
    "id": "super-admin.applications.module-catalog",
    "workspace": "super_admin",
    "area": "Applications",
    "label": "Module Catalog",
    "description": "Platform application catalog and business module registry.",
    "keywords": [
      "applications",
      "module catalog"
    ],
    "path": "/super-admin/applications/modules",
    "permissionGroups": []
  },
  {
    "id": "super-admin.governance.audit-logs",
    "workspace": "super_admin",
    "area": "Governance",
    "label": "Audit Logs",
    "description": "Immutable administrative audit logging and platform administrator directory.",
    "keywords": [
      "governance",
      "audit logs"
    ],
    "path": "/super-admin/audit-logs",
    "permissionGroups": []
  },
  {
    "id": "super-admin.governance.platform-admins",
    "workspace": "super_admin",
    "area": "Governance",
    "label": "Platform Administrators",
    "description": "Immutable administrative audit logging and platform administrator directory.",
    "keywords": [
      "governance",
      "platform administrators",
      "platform admins"
    ],
    "path": "/super-admin/platform-admins",
    "permissionGroups": []
  },
  {
    "id": "super-admin.operations.tenant-health",
    "workspace": "super_admin",
    "area": "Operations",
    "label": "Tenant Health",
    "description": "Platform operational health and background provisioning execution.",
    "keywords": [
      "operations",
      "tenant health"
    ],
    "path": "/super-admin/operations/health",
    "permissionGroups": []
  },
  {
    "id": "super-admin.operations.provisioning-jobs",
    "workspace": "super_admin",
    "area": "Operations",
    "label": "Provisioning Jobs",
    "description": "Platform operational health and background provisioning execution.",
    "keywords": [
      "operations",
      "provisioning jobs"
    ],
    "path": "/super-admin/operations/jobs",
    "permissionGroups": []
  },
  {
    "id": "super-admin.support.support-cases",
    "workspace": "super_admin",
    "area": "Support",
    "label": "Support Cases",
    "description": "Customer support tickets and time-bound controlled support access.",
    "keywords": [
      "support",
      "support cases"
    ],
    "path": "/super-admin/support/cases",
    "permissionGroups": []
  },
  {
    "id": "super-admin.support.controlled-access",
    "workspace": "super_admin",
    "area": "Support",
    "label": "Controlled Support Access",
    "description": "Customer support tickets and time-bound controlled support access.",
    "keywords": [
      "support",
      "controlled support access",
      "controlled access"
    ],
    "path": "/super-admin/support/access",
    "permissionGroups": []
  },
  {
    "id": "company-admin.overview.dashboard",
    "workspace": "company_admin",
    "area": "Overview",
    "label": "Dashboard",
    "description": "Overview of company users, assigned roles, provisioned applications and recent activities.",
    "keywords": [
      "overview",
      "dashboard"
    ],
    "path": "/company-admin/dashboard",
    "permissionGroups": [
      [
        "company.profile.read"
      ]
    ]
  },
  {
    "id": "company-admin.company.profile",
    "workspace": "company_admin",
    "area": "Company",
    "label": "Company Profile",
    "description": "Company identity, organizational structure and corporate details.",
    "keywords": [
      "company",
      "company profile",
      "profile"
    ],
    "path": "/company-admin/profile",
    "permissionGroups": [
      [
        "company.profile.read"
      ]
    ]
  },
  {
    "id": "company-admin.company.organization",
    "workspace": "company_admin",
    "area": "Company",
    "label": "Organization",
    "description": "Company identity, organizational structure and corporate details.",
    "keywords": [
      "company",
      "organization"
    ],
    "path": "/company-admin/organization",
    "permissionGroups": [
      [
        "company.organization.view"
      ]
    ]
  },
  {
    "id": "company-admin.access.users",
    "workspace": "company_admin",
    "area": "Access",
    "label": "Users",
    "description": "User directory, role assignments and permission boundaries.",
    "keywords": [
      "access",
      "users"
    ],
    "path": "/company-admin/users",
    "permissionGroups": [
      [
        "company.users.view"
      ]
    ]
  },
  {
    "id": "company-admin.access.roles",
    "workspace": "company_admin",
    "area": "Access",
    "label": "Roles & Permissions",
    "description": "User directory, role assignments and permission boundaries.",
    "keywords": [
      "access",
      "roles & permissions",
      "roles",
      "permissions"
    ],
    "path": "/company-admin/roles",
    "permissionGroups": [
      [
        "company.roles.view"
      ]
    ]
  },
  {
    "id": "company-admin.access.invitations",
    "workspace": "company_admin",
    "area": "Access",
    "label": "Invitations",
    "description": "User directory, role assignments and permission boundaries.",
    "keywords": [
      "access",
      "invitations"
    ],
    "path": "/company-admin/invitations",
    "permissionGroups": [
      [
        "company.users.view"
      ]
    ]
  },
  {
    "id": "company-admin.applications.application-access",
    "workspace": "company_admin",
    "area": "Applications",
    "label": "Application Access",
    "description": "View applications provisioned by Super Admin and configure company-level access.",
    "keywords": [
      "applications",
      "application access"
    ],
    "path": "/company-admin/modules",
    "permissionGroups": [
      [
        "company.modules.view"
      ]
    ]
  },
  {
    "id": "company-admin.governance.audit-logs",
    "workspace": "company_admin",
    "area": "Governance",
    "label": "Audit Logs",
    "description": "Audit trail of administrative actions strictly scoped to this company.",
    "keywords": [
      "governance",
      "audit logs"
    ],
    "path": "/company-admin/audit-logs",
    "permissionGroups": [
      [
        "company.audit.view"
      ]
    ]
  },
  {
    "id": "ess.dashboard",
    "workspace": "ess",
    "area": "Dashboard",
    "label": "Dashboard",
    "description": "Punch in/out, today's attendance, leave balances, notifications and pending tasks.",
    "keywords": [
      "dashboard"
    ],
    "path": "/ess/dashboard",
    "permissionGroups": []
  },
  {
    "id": "ess.profile",
    "workspace": "ess",
    "area": "My Profile",
    "label": "My Profile",
    "description": "View and update personal information, emergency contacts, bank account and skills.",
    "keywords": [
      "my profile",
      "profile"
    ],
    "path": "/ess/profile",
    "permissionGroups": []
  },
  {
    "id": "ess.attendance",
    "workspace": "ess",
    "area": "Attendance",
    "label": "Attendance",
    "description": "View today's punch status, attendance history and submit regularization requests.",
    "keywords": [
      "attendance"
    ],
    "path": "/ess/attendance",
    "permissionGroups": []
  },
  {
    "id": "ess.leave",
    "workspace": "ess",
    "area": "Leave",
    "label": "Leave",
    "description": "Apply for leave, view remaining balance, manage requests and view holiday calendar.",
    "keywords": [
      "leave"
    ],
    "path": "/ess/leave",
    "permissionGroups": []
  },
  {
    "id": "ess.timesheets",
    "workspace": "ess",
    "area": "Timesheets",
    "label": "Timesheets",
    "description": "Log daily work hours against projects, review submitted timesheets and submit drafts.",
    "keywords": [
      "timesheets"
    ],
    "path": "/ess/timesheets",
    "permissionGroups": []
  },
  {
    "id": "ess.documents",
    "workspace": "ess",
    "area": "Documents",
    "label": "Documents",
    "description": "Upload and track personal identity, address proof, education and employment documents.",
    "keywords": [
      "documents"
    ],
    "path": "/ess/documents",
    "permissionGroups": []
  },
  {
    "id": "ess.requests",
    "workspace": "ess",
    "area": "Requests",
    "label": "Requests",
    "description": "Track all personal HR requests including profile changes and general service requests.",
    "keywords": [
      "requests"
    ],
    "path": "/ess/requests",
    "permissionGroups": []
  },
  {
    "id": "ess.payslips",
    "workspace": "ess",
    "area": "Payslips",
    "label": "Payslips",
    "description": "Download monthly payslips and salary statements when payroll is configured.",
    "keywords": [
      "payslips"
    ],
    "path": "/ess/payslips",
    "permissionGroups": []
  },
  {
    "id": "ess.tasks",
    "workspace": "ess",
    "area": "My Tasks",
    "label": "My Tasks",
    "description": "View tasks assigned to you, update statuses from pending to in progress to completed.",
    "keywords": [
      "my tasks",
      "tasks"
    ],
    "path": "/ess/tasks",
    "permissionGroups": []
  },
  {
    "id": "ess.notifications",
    "workspace": "ess",
    "area": "Notifications",
    "label": "Notifications",
    "description": "Stay up to date with attendance confirmations, leave updates and HR announcements.",
    "keywords": [
      "notifications"
    ],
    "path": "/ess/notifications",
    "permissionGroups": []
  }
];
