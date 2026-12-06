// src/api/domain-exception.filter.spec.ts
import { ArgumentsHost } from '@nestjs/common';
import { DomainExceptionFilter } from './domain-exception.filter';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

function buildHost(): { host: ArgumentsHost; send: jest.Mock } {
  const send = jest.fn();
  const response = { status: jest.fn().mockReturnValue({ send }), send };
  const request = { correlationId: 'corr-123' };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { host, send };
}

describe('DomainExceptionFilter — unhandled exception logging', () => {
  let consoleErrorSpy: jest.SpiedFunction<typeof console.error>;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('redacts PII fields carried on an unhandled, non-HttpException error before logging it', () => {
    const filter = new DomainExceptionFilter();
    const { host } = buildHost();

    class CustomerLookupFailure extends Error {
      fullName = 'Jane Doe';
      dateOfBirth = '1990-01-01';

      constructor() {
        super('lookup failed');
      }
    }

    filter.catch(new CustomerLookupFailure(), host);

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const loggedPayload = consoleErrorSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    // Error instances are reduced to name/message/stack (see
    // redactSensitiveFields), which already strips the custom PII fields —
    // this asserts that behaviour end-to-end through the filter rather than
    // re-testing the utility in isolation.
    expect(loggedPayload).not.toHaveProperty('fullName');
    expect(loggedPayload).not.toHaveProperty('dateOfBirth');
    expect(loggedPayload.message).toBe('lookup failed');
  });

  it('redacts PII fields on a plain (non-Error) unhandled object before logging it', () => {
    const filter = new DomainExceptionFilter();
    const { host } = buildHost();

    filter.catch({ fullName: 'Jane Doe', customerId: 'cust-1' }, host);

    const loggedPayload = consoleErrorSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(loggedPayload.fullName).toBe('[REDACTED]');
    expect(loggedPayload.customerId).toBe('cust-1');
  });
});
