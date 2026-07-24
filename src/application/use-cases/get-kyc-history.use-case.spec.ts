import { GetKycHistoryUseCase } from './get-kyc-history.use-case';
import { it, expect, describe } from '@jest/globals';

describe('GetKycHistoryUseCase', () => {
  it('returns customerId and the events from the audit repository', async () => {
    const mockEvents = [{ id: 'evt-1' }, { id: 'evt-2' }];
    const auditRepo = { findByCustomer: jest.fn().mockResolvedValue(mockEvents) };
    const useCase = new GetKycHistoryUseCase(auditRepo);
    const result = await useCase.execute('cust-001');
    expect(result).toEqual({ customerId: 'cust-001', events: mockEvents });
    expect(auditRepo.findByCustomer).toHaveBeenCalledWith('cust-001');
  });
});
