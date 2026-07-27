// src/domain/aml/aml-classification-thresholds.ts
/**
 * Confidence thresholds per Section B4.2's exact worked example: 42
 * false positives at "low confidence," 4 true matches at "confidence >
 * 95%," 1 ambiguous at "confidence 78%." These two constants define the
 * three-way split; everything at or above TRUE_MATCH_MIN_CONFIDENCE_PERCENT
 * is a true match, everything below FALSE_POSITIVE_MAX_CONFIDENCE_PERCENT
 * is a false positive, and the band between the two is ambiguous.
 */
export const FALSE_POSITIVE_MAX_CONFIDENCE_PERCENT = 80;
export const TRUE_MATCH_MIN_CONFIDENCE_PERCENT = 95;
