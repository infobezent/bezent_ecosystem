import type { AiAssistantActionDefinition } from '../catalog/aiAssistantCatalog.js';

/** The signed-in person, as resolved by the server; never taken from the question. */
export interface AiRecordCaller {
  tenantId: string;
  companyId: string;
  employeeId: string;
}

/**
 * One question BEZENT AI can answer from the caller's own records (ADR-029).
 * The application that owns the data registers it, so the platform does not
 * depend on application code, as with media access rules.
 */
export interface AiRecordAnswer {
  /** Stable id; the only thing an external model may return to ask for the record. */
  id: string;
  /** What it answers, in words the model can choose by. Never contains data. */
  description: string;
  /** The page that shows the same data. The caller must be able to open it. */
  action: AiAssistantActionDefinition;
  /** True only when the understood question clearly asks for the caller's own record. */
  asks(question: string): boolean;
  /** Reads the record and words the reply; `tanglish` asks for Tamil in Latin letters. */
  answer(caller: AiRecordCaller, options: { tanglish: boolean }): Promise<string>;
}

const records = new Map<string, AiRecordAnswer>();

export function registerAiRecord(record: AiRecordAnswer): void {
  records.set(record.id, record);
}

export function listAiRecords(): readonly AiRecordAnswer[] {
  return [...records.values()];
}
