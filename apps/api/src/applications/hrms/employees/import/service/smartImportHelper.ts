import type ExcelJS from 'exceljs';
import type { ColumnShapeTag } from '../../../../../platform/ai/types/ai.types.js';
import {
  aiGatewayService,
  type AiGatewayService,
} from '../../../../../platform/ai/service/aiGateway.service.js';

export const SMART_TARGET_FIELDS = [
  'employeeNumber',
  'firstName',
  'middleName',
  'lastName',
  'fullName',
  'workEmail',
  'personalEmail',
  'phone',
  'department',
  'designation',
  'workLocation',
  'dateOfJoining',
  'employmentType',
  'employeeStatus',
  'gender',
  'dateOfBirth',
  'jobLevel',
  'reportingManagerId',
  'probationStartDate',
  'probationEndDate',
  'confirmationDate',
  'contractStartDate',
  'contractEndDate',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'country',
  'postalCode',
  'emergencyContactName',
  'emergencyContactPhone',
  'emergencyContactRelationship',
  'skills',
  'notes',
] as const;

const KNOWN_TARGETS = new Set<string>(SMART_TARGET_FIELDS);

function smartLocalAlias(header: string, baseNormalize: (h: string) => string): string {
  const base = baseNormalize(header);
  if (KNOWN_TARGETS.has(base)) return base;

  const clean = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (clean === 'employeename' || clean === 'fullname' || clean === 'name') return 'fullName';
  if (clean.includes('email') && (clean.includes('login') || clean.includes('work')))
    return 'workEmail';
  if (clean.startsWith('probation') && !clean.includes('start') && !clean.includes('end'))
    return 'employeeStatus';
  return base;
}

function inferColumnShape(
  worksheet: ExcelJS.Worksheet,
  colNumber: number,
  startRow: number,
): ColumnShapeTag {
  const limit = Math.min(worksheet.rowCount, startRow + 5);
  for (let r = startRow; r <= limit; r++) {
    const raw = worksheet.getRow(r).getCell(colNumber).value;
    if (raw === null || raw === undefined) continue;
    const text = String(typeof raw === 'object' && 'text' in raw ? raw.text : raw).trim();
    if (!text || text === '-' || text.toLowerCase() === 'n/a') continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return 'date_iso';
    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(text)) return 'date_dmy';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'email';
    if (/^[+]?[\d\s\-().]{7,25}$/.test(text)) return 'phone';
    if (/^\d+(\.\d+)?$/.test(text)) return 'number';
    return 'text';
  }
  return 'empty';
}

/**
 * Detects the header row (scanning rows 1..10), applies local smart aliases,
 * and optionally asks the Zero-PII AI gateway to map remaining unknown headers.
 */
export async function resolveSmartHeaders(
  tenantId: string,
  companyId: string,
  worksheet: ExcelJS.Worksheet,
  baseNormalize: (h: string) => string,
  gateway: AiGatewayService = aiGatewayService,
): Promise<{ headerRowIndex: number; headerMap: Map<number, string> }> {
  let bestRowIndex = 1;
  let bestScore = -1;
  let bestMap = new Map<number, string>();
  const bestRawHeaders = new Map<number, string>();

  const maxScan = Math.min(10, worksheet.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = worksheet.getRow(r);
    const candidateMap = new Map<number, string>();
    const candidateRaw = new Map<number, string>();
    let recognized = 0;

    row.eachCell((cell, colNumber) => {
      const text = cell.value ? String(cell.value).trim() : '';
      if (!text) return;
      candidateRaw.set(colNumber, text);
      const mapped = smartLocalAlias(text, baseNormalize);
      candidateMap.set(colNumber, mapped);
      if (KNOWN_TARGETS.has(mapped)) {
        recognized++;
      }
    });

    if (recognized > bestScore) {
      bestScore = recognized;
      bestRowIndex = r;
      bestMap = candidateMap;
      bestRawHeaders.clear();
      candidateRaw.forEach((v, k) => bestRawHeaders.set(k, v));
    }
  }

  // Only send unmapped column headers + synthetic shape tags (ZERO PII/cell values)
  const unmapped: Array<{ index: number; header: string; shape: ColumnShapeTag }> = [];
  bestMap.forEach((mapped, colNumber) => {
    if (!KNOWN_TARGETS.has(mapped)) {
      const rawHeader = bestRawHeaders.get(colNumber);
      if (rawHeader) {
        unmapped.push({
          index: colNumber,
          header: rawHeader,
          shape: inferColumnShape(worksheet, colNumber, bestRowIndex + 1),
        });
      }
    }
  });

  if (unmapped.length > 0) {
    const inferred = await gateway.inferHeaderMapping(tenantId, companyId, {
      headers: unmapped,
      targetFields: [...SMART_TARGET_FIELDS],
    });
    for (const [colIdxStr, target] of Object.entries(inferred.mappings)) {
      const colIdx = Number(colIdxStr);
      if (KNOWN_TARGETS.has(target)) {
        bestMap.set(colIdx, target);
      }
    }
  }

  return { headerRowIndex: bestRowIndex, headerMap: bestMap };
}

/**
 * Normalizes DD-MM-YYYY or DD/MM/YYYY to YYYY-MM-DD when smart import is active.
 */
export function normalizeSmartDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (!match) return trimmed;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    return `${yyyy}-${mm}-${dd}`;
  }
  return trimmed;
}

export function cleanSmartPlaceholder(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') {
    return undefined;
  }
  return trimmed;
}
