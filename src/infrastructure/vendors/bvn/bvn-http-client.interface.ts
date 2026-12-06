// src/infrastructure/vendors/bvn/bvn-http-client.interface.ts
import { BvnVerificationResponse } from './bvn.types';

/** Thin transport port isolating BvnAdapter from the real NIBSS HTTP client, same pattern as DigilockerHttpClient. Real implementation is Day 2+ integration work outside this project's scope — see shared-infrastructure.module.ts's placeholder-client note. */
export interface BvnHttpClient {
  verifyBvn(bvn: string): Promise<BvnVerificationResponse>;
}
