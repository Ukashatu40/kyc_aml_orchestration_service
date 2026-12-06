// src/infrastructure/vendors/bvn/bvn.types.ts
export interface BvnVerificationResponse {
  bvn: string;
  fullName: string;
  dateOfBirth: string;
  phoneNumber: string;
  matchStatus: 'MATCH' | 'NO_MATCH' | 'PARTIAL_MATCH';
}

export interface BvnVendorError {
  code: string;
  message: string;
}
