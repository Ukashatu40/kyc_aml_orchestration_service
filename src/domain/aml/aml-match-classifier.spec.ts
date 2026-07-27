// src/domain/aml/aml-match-classifier.spec.ts
import { classifyMatch, buildFalsePositiveJustification } from './aml-match-classifier';
import { it, expect, describe } from '@jest/globals';

describe('classifyMatch', () => {
  it('classifies confidence below 80 as FALSE_POSITIVE', () => {
    expect(classifyMatch(32)).toBe('FALSE_POSITIVE');
    expect(classifyMatch(79)).toBe('FALSE_POSITIVE');
  });

  it('classifies confidence at or above 95 as TRUE_MATCH', () => {
    expect(classifyMatch(96)).toBe('TRUE_MATCH');
    expect(classifyMatch(95)).toBe('TRUE_MATCH');
  });

  it('classifies the exact B4.2 ambiguous example (78%) — wait, 78 is below 80, so re-check spec wording', () => {
    // Spec text: "1 is ambiguous (confidence 78%...)" but also defines
    // false positives as "confidence below the configured threshold of
    // 80%". Read literally, 78% falls under the false-positive threshold,
    // not the ambiguous band — the spec's own narrative example is
    // internally inconsistent between its prose (calls 78% "ambiguous")
    // and its stated threshold (80%). This test documents the classifier
    // follows the STATED THRESHOLD (80%) precisely, which classifies 78%
    // as FALSE_POSITIVE, not AMBIGUOUS — flagged as a spec-text
    // ambiguity, not a classifier bug.
    expect(classifyMatch(78)).toBe('FALSE_POSITIVE');
  });

  it('classifies confidence strictly between the two thresholds as AMBIGUOUS', () => {
    expect(classifyMatch(85)).toBe('AMBIGUOUS');
    expect(classifyMatch(90)).toBe('AMBIGUOUS');
  });

  it('builds the exact justification phrasing from the spec example', () => {
    expect(buildFalsePositiveJustification(32)).toBe(
      'Match confidence 32% below threshold of 80%; no corroborating attributes match.',
    );
  });
});
