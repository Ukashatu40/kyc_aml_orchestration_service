// src/api/webhooks/webhooks.controller.spec.ts
import { WebhooksController } from './webhooks.controller';
import { it, expect, describe, jest } from '@jest/globals';

describe('WebhooksController', () => {
  it('CKYC upload-status route reports processed:false with an explanatory reason rather than pretending to act on the payload', async () => {
    const processWebhook = { execute: jest.fn() };
    const controller = new WebhooksController(processWebhook as any);
    const result = await controller.ckycUploadStatus({ headers: {}, body: {} } as any);
    expect(result.processed).toBe(false);
    expect(result.reason).toContain('no webhook model');
    expect(processWebhook.execute).not.toHaveBeenCalled();
  });
});
