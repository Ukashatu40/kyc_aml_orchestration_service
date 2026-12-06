// src/domain/value-objects/jurisdiction.enum.ts
/**
 * Which country's regulatory regime governs a customer's KYC/AML
 * lifecycle. Determines which KycTier ladder, TierSelector, and legal-hold
 * rules apply (see tier-order.ts, tier-selector.factory.ts,
 * legal-hold-evaluator.ts) — proof that the vendor/strategy abstraction
 * this project is built around extends to a second country's framework,
 * not just a second vendor within India's.
 */
export enum Jurisdiction {
  INDIA = 'INDIA',
  NIGERIA = 'NIGERIA',
}
