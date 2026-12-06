// src/infrastructure/vendors/nin/nin.types.ts
export interface NinVerificationResponse {
  nin: string;
  fullName: string;
  dateOfBirth: string;
  phoneNumber: string;
  matchStatus: 'MATCH' | 'NO_MATCH' | 'PARTIAL_MATCH';
}

export interface NinVendorError {
  code: string;
  message: string;
}
