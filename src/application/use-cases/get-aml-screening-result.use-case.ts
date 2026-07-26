// src/application/use-cases/get-aml-screening-result.use-case.ts
import { VendorType } from '../ports/kyc-vendor.port';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';

export class AmlScreeningResultNotFoundError extends Error {
  constructor(screeningId: string) {
    super(`No AML screening found with ID ${screeningId}`);
    this.name = 'AmlScreeningResultNotFoundError';
  }
}

/** GET /api/v1/aml/screen/{screeningId} — retrieves match details for a previously-triggered screening. */
export class GetAmlScreeningResultUseCase {
  constructor(private readonly vendorFactory: VendorAdapterFactory) {}

  async execute(screeningId: string) {
    const adapter = this.vendorFactory.getAdapter(VendorType.AML_SCREENING);
    return adapter.fetchResult(screeningId);
  }
}
