// src/infrastructure/vendors/nin/nin-http-client.interface.ts
import { NinVerificationResponse } from './nin.types';

/** Thin transport port isolating NinAdapter from the real NIMC HTTP client, same pattern as DigilockerHttpClient/BvnHttpClient. Real implementation is Day 2+ integration work outside this project's scope. */
export interface NinHttpClient {
  verifyNin(nin: string): Promise<NinVerificationResponse>;
}
