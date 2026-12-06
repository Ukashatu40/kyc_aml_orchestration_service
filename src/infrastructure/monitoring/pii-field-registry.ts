// src/infrastructure/monitoring/pii-field-registry.ts

/**
 * Single source of truth for which field names carry PII and must never
 * reach log output in cleartext. Matching is by key name (case-insensitive),
 * not by path, so a field is caught wherever it appears in a request body,
 * response body, or an unhandled exception's payload — the same posture the
 * spec's "PII in Log Files" pitfall (p.38) describes as the correct
 * approach: "Sensitive fields (defined in a configuration) are replaced
 * with [REDACTED] before logging."
 *
 * Referenced by two independent surfaces so they can't silently drift
 * apart: (a) the Fastify/pino `redact` config in main.ts, which guards
 * against a future request/response serializer starting to include body or
 * header content (Fastify's default serializer today does not, so this is
 * deliberately defense-in-depth, not a reaction to an active leak there),
 * and (b) DomainExceptionFilter's catch-all branch, which is the one
 * current pathway where an arbitrary, unstructured object (an unhandled
 * exception) is logged in full and genuinely could carry PII today.
 */
export const PII_FIELD_NAMES: readonly string[] = [
  'fullName',
  'dateOfBirth',
  'aadhaarNumber',
  'panNumber',
  'bvn',
  'nin',
  'fileBase64',
  'documentContent',
  'authorization',
  'password',
  'token',
  'accessToken',
  'refreshToken',
];

/** Pino `redact.paths` — the fixed request/response paths worth naming explicitly, in addition to the by-key-name sweep in `redactSensitiveFields`. */
export const PII_REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.body.fullName',
  'req.body.dateOfBirth',
  'req.body.fileBase64',
  'req.body.aadhaarNumber',
  'req.body.panNumber',
  'req.body.bvn',
  'req.body.nin',
];

const REDACTED = '[REDACTED]';

function isPiiFieldName(key: string): boolean {
  return PII_FIELD_NAMES.some((field) => field.toLowerCase() === key.toLowerCase());
}

/**
 * Deep-clones `value`, replacing any object key that matches
 * `PII_FIELD_NAMES` with a redaction marker. Intended for one-off values —
 * chiefly an unhandled exception — that don't pass through Fastify's own
 * request logger and so need their own redaction pass immediately before
 * being logged.
 */
export function redactSensitiveFields(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  if (Array.isArray(value)) {
    return value.map((item: unknown) => redactSensitiveFields(item, seen));
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    result[key] = isPiiFieldName(key) ? REDACTED : redactSensitiveFields(val, seen);
  }
  return result;
}
