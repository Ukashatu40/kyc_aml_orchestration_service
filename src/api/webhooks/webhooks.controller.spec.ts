// src/api/webhooks/webhooks.controller.spec.ts
import { WebhooksController } from './webhooks.controller';
import { ProcessWebhookUseCase } from '../../application/use-cases/process-webhook.use-case';
import { it, expect, describe, jest } from '@jest/globals';

describe('WebhooksController', () => {
  it('CKYC upload-status route reports processed:false with an explanatory reason rather than pretending to act on the payload', () => {
    const executeMock = jest.fn();
    const processWebhook = { execute: executeMock } as unknown as ProcessWebhookUseCase;
    const controller = new WebhooksController(processWebhook);
    const result = controller.ckycUploadStatus();
    expect(result.processed).toBe(false);
    expect(result.reason).toContain('no webhook model');
    expect(executeMock).not.toHaveBeenCalled();
  });
});
