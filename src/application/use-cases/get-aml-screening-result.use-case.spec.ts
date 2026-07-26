// src/application/use-cases/get-aml-screening-result.use-case.spec.ts
import { GetAmlScreeningResultUseCase } from './get-aml-screening-result.use-case';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { it, expect, describe } from '@jest/globals';

describe('GetAmlScreeningResultUseCase', () => {
  it('fetches and returns the vendor result for a screening ID', async () => {
    const factory = {
      getAdapter: jest.fn().mockReturnValue({
        fetchResult: jest.fn().mockResolvedValue({
          vendorReferenceId: 'scr-001',
          success: true,
          normalisedData: { matchCount: 0 },
        }),
      }),
    } as unknown as VendorAdapterFactory;
    const useCase = new GetAmlScreeningResultUseCase(factory);
    const result = await useCase.execute('scr-001');
    expect(result.normalisedData.matchCount).toBe(0);
  });
});
