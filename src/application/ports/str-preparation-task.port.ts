// src/application/ports/str-preparation-task.port.ts
export interface StrTaskParams {
  matchId: string;
  customerId: string;
  matchedName: string;
  matchConfidence: number;
  matchedList: string;
}

export interface StrPreparationTask {
  taskId: string;
  matchId: string;
  customerId: string;
  createdAt: Date;
  status: 'PENDING_XML_GENERATION';
}

/**
 * Creates an STR (Suspicious Transaction Report) preparation task for a
 * confirmed true match, per Section B4.2's requirement: "create STR
 * preparation tasks for each" true match. Deliberately does NOT generate
 * the actual FIU-IND XML report — the spec references "FIU-IND's
 * prescribed XML format" but never provides that schema anywhere in the
 * document, so generating a plausible-looking XML shape here would be
 * fabricating a regulatory format rather than implementing a real one.
 * This creates the task record (matching the spec's literal ask) and
 * leaves XML generation as an explicitly documented open item — see
 * README's Known Limitations.
 */
export interface StrPreparationTaskPort {
  createTask(params: StrTaskParams): Promise<StrPreparationTask>;
}
