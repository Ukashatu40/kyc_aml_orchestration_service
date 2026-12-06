// src/domain/data-erasure/legal-hold.ts
import { Jurisdiction } from '../value-objects/jurisdiction.enum';

/**
 * The record-retention hold is named for the AML statute that creates it,
 * not the data-protection statute whose erasure right it overrides: PMLA
 * (India) blocks DPDP erasure, and Nigeria's Money Laundering (Prevention
 * and Prohibition) Act 2022 blocks NDPA Section 37 erasure.
 */
export type LegalHoldType =
  'PMLA' | 'NIGERIA_AML_ACT' | 'ACTIVE_LOAN' | 'INVESTIGATION' | 'LITIGATION';

export interface LegalHold {
  holdType: LegalHoldType;
  reason: string;
  /** null = indefinite — resolved externally (loan closes, investigation concludes, litigation settles), not on a fixed timer like PMLA's 5-year clock. */
  expiryDate: Date | null;
}

export interface LegalHoldContext {
  /** null = relationship still active (e.g. loan ongoing) — the PMLA 5-year clock has not started yet. */
  relationshipEndDate: Date | null;
  hasActiveLoans: boolean;
  hasOpenInvestigations: boolean;
  hasPendingLitigation: boolean;
  /** Defaults to INDIA so callers predating the Nigeria layer keep their exact behaviour. */
  jurisdiction?: Jurisdiction;
}

/** Both statutes mandate 5 years from relationship end: PMLA Section 12; Nigeria's MLPPA 2022 record-keeping provisions. */
const RECORD_RETENTION_YEARS = 5;

const RETENTION_HOLD_BY_JURISDICTION: Record<
  Jurisdiction,
  { holdType: LegalHoldType; reason: string }
> = {
  [Jurisdiction.INDIA]: {
    holdType: 'PMLA',
    reason: 'Section 12 PMLA record retention (5 years post-relationship end)',
  },
  [Jurisdiction.NIGERIA]: {
    holdType: 'NIGERIA_AML_ACT',
    reason:
      'Money Laundering (Prevention and Prohibition) Act 2022 record retention (5 years post-relationship end)',
  },
};

/**
 * Evaluates all active legal holds against a customer per Section A1.3's
 * "smart erasure" requirement: PMLA retention, active loans, ongoing
 * investigations, pending litigation. Pure domain logic — no persistence,
 * no I/O. Matches the exact reasoning in Scenario B4.3: a loan closed 18
 * months ago still has 3.5 years remaining on its 5-year PMLA hold.
 */
export class LegalHoldEvaluator {
  evaluate(context: LegalHoldContext, asOf: Date = new Date()): LegalHold[] {
    const holds: LegalHold[] = [];

    if (context.hasActiveLoans) {
      holds.push({
        holdType: 'ACTIVE_LOAN',
        reason: 'Customer has an active loan relationship',
        expiryDate: null,
      });
    }
    if (context.hasOpenInvestigations) {
      holds.push({
        holdType: 'INVESTIGATION',
        reason: 'Customer is subject to an open investigation',
        expiryDate: null,
      });
    }
    if (context.hasPendingLitigation) {
      holds.push({
        holdType: 'LITIGATION',
        reason: 'Customer has pending litigation',
        expiryDate: null,
      });
    }

    if (context.relationshipEndDate) {
      const retentionExpiry = new Date(context.relationshipEndDate);
      retentionExpiry.setFullYear(retentionExpiry.getFullYear() + RECORD_RETENTION_YEARS);
      if (retentionExpiry > asOf) {
        const { holdType, reason } =
          RETENTION_HOLD_BY_JURISDICTION[context.jurisdiction ?? Jurisdiction.INDIA];
        holds.push({ holdType, reason, expiryDate: retentionExpiry });
      }
    }

    return holds;
  }

  /** Latest expiry among all time-bound holds. Returns null if any hold is indefinite (active loan/investigation/litigation — no fixed date to schedule against) or if there are no holds at all. */
  latestExpiry(holds: LegalHold[]): Date | null {
    if (holds.length === 0) return null;
    if (holds.some((h) => h.expiryDate === null)) return null;
    return holds.reduce(
      (latest, h) => (h.expiryDate! > latest ? h.expiryDate! : latest),
      holds[0].expiryDate!,
    );
  }
}
