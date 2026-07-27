// src/domain/aml/aml-match-classifier.ts
import {
  FALSE_POSITIVE_MAX_CONFIDENCE_PERCENT,
  TRUE_MATCH_MIN_CONFIDENCE_PERCENT,
} from './aml-classification-thresholds';

export type MatchClassification = 'FALSE_POSITIVE' | 'TRUE_MATCH' | 'AMBIGUOUS';

/** Pure classification logic, matching Scenario B4.2's three-way split exactly. */
export function classifyMatch(matchConfidencePercent: number): MatchClassification {
  if (matchConfidencePercent < FALSE_POSITIVE_MAX_CONFIDENCE_PERCENT) return 'FALSE_POSITIVE';
  if (matchConfidencePercent >= TRUE_MATCH_MIN_CONFIDENCE_PERCENT) return 'TRUE_MATCH';
  return 'AMBIGUOUS';
}

/** System-generated justification text for an automatic false-positive clearance, matching the spec's exact example phrasing (p.17). */
export function buildFalsePositiveJustification(matchConfidencePercent: number): string {
  return `Match confidence ${matchConfidencePercent}% below threshold of ${FALSE_POSITIVE_MAX_CONFIDENCE_PERCENT}%; no corroborating attributes match.`;
}
