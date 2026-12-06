// src/infrastructure/monitoring/pii-field-registry.spec.ts
import { redactSensitiveFields, PII_FIELD_NAMES, PII_REDACT_PATHS } from './pii-field-registry';
import { describe, it, expect } from '@jest/globals';

describe('redactSensitiveFields', () => {
  it('redacts a top-level PII field', () => {
    const result = redactSensitiveFields({ fullName: 'Jane Doe', customerId: 'cust-1' }) as Record<
      string,
      unknown
    >;
    expect(result.fullName).toBe('[REDACTED]');
    expect(result.customerId).toBe('cust-1');
  });

  it('redacts PII fields nested arbitrarily deep', () => {
    const result = redactSensitiveFields({
      request: { body: { fullName: 'Jane Doe', dateOfBirth: '1990-01-01' } },
    }) as Record<string, unknown>;
    const body = (result.request as Record<string, unknown>).body as Record<string, unknown>;
    expect(body.fullName).toBe('[REDACTED]');
    expect(body.dateOfBirth).toBe('[REDACTED]');
  });

  it('is case-insensitive when matching field names', () => {
    const result = redactSensitiveFields({ FullName: 'Jane Doe' }) as Record<string, unknown>;
    expect(result.FullName).toBe('[REDACTED]');
  });

  it('redacts every PII field name in the registry', () => {
    const input = Object.fromEntries(PII_FIELD_NAMES.map((name) => [name, 'sensitive-value']));
    const result = redactSensitiveFields(input) as Record<string, unknown>;
    for (const name of PII_FIELD_NAMES) {
      expect(result[name]).toBe('[REDACTED]');
    }
  });

  it('redacts fields inside arrays of objects', () => {
    const result = redactSensitiveFields([{ bvn: '12345678901' }, { nin: '98765432109' }]) as Array<
      Record<string, unknown>
    >;
    expect(result[0].bvn).toBe('[REDACTED]');
    expect(result[1].nin).toBe('[REDACTED]');
  });

  it('leaves non-PII fields untouched', () => {
    const result = redactSensitiveFields({ customerId: 'cust-1', tier: 'MINIMUM' }) as Record<
      string,
      unknown
    >;
    expect(result).toEqual({ customerId: 'cust-1', tier: 'MINIMUM' });
  });

  it('passes primitives through unchanged', () => {
    expect(redactSensitiveFields('plain string')).toBe('plain string');
    expect(redactSensitiveFields(42)).toBe(42);
    expect(redactSensitiveFields(null)).toBeNull();
  });

  it('reduces an Error to name/message/stack rather than walking its full prototype chain', () => {
    const error = new Error('boom');
    const result = redactSensitiveFields(error) as Record<string, unknown>;
    expect(result.name).toBe('Error');
    expect(result.message).toBe('boom');
    expect(typeof result.stack).toBe('string');
  });

  it('breaks circular references instead of recursing forever', () => {
    const circular: Record<string, unknown> = { customerId: 'cust-1' };
    circular.self = circular;
    const result = redactSensitiveFields(circular) as Record<string, unknown>;
    expect(result.self).toBe('[CIRCULAR]');
  });

  it('exports fixed redact paths covering the authorization header and known body fields', () => {
    expect(PII_REDACT_PATHS).toContain('req.headers.authorization');
    expect(PII_REDACT_PATHS).toContain('req.body.fullName');
  });
});
