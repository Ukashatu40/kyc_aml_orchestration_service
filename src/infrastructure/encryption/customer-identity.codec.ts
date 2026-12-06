// src/infrastructure/encryption/customer-identity.codec.ts
import {
  CustomerIdentity,
  CustomerIdentityPort,
  CustomerIdentityUnavailableError,
} from '../../application/ports/customer-identity.port';
import { Customer } from '../../domain/entities/customer.entity';
import { EncryptionService } from './encryption.service';
import { decryptText, encryptText } from './envelope-codec';

type Attributes = Omit<CustomerIdentity, 'fullName' | 'dateOfBirth'>;

export interface SealedIdentity {
  fullNameEncrypted: Buffer;
  dateOfBirthEncrypted: Buffer;
  identityAttributesEncrypted: Buffer;
}

/** Encrypts a customer's identity for the three customer columns that hold it. Used wherever a customer record is created (the lending platform's integration, the demo seed). */
export async function sealIdentity(
  service: EncryptionService,
  identity: CustomerIdentity,
): Promise<SealedIdentity> {
  const { fullName, dateOfBirth, ...attributes } = identity;
  return {
    fullNameEncrypted: await encryptText(service, fullName),
    dateOfBirthEncrypted: await encryptText(service, dateOfBirth),
    identityAttributesEncrypted: await encryptText(service, JSON.stringify(attributes)),
  };
}

/**
 * Reads identity back out. Fails closed: bytes that are not a valid
 * envelope (for example a placeholder, or an anonymised customer) raise
 * CustomerIdentityUnavailableError instead of sending garbage to a vendor.
 */
export class EncryptedCustomerIdentityReader implements CustomerIdentityPort {
  constructor(private readonly encryption: EncryptionService) {}

  async read(customer: Customer): Promise<CustomerIdentity> {
    const props = customer.toProps();
    try {
      const attributes = props.identityAttributesEncrypted
        ? (JSON.parse(
            await decryptText(this.encryption, props.identityAttributesEncrypted),
          ) as Attributes)
        : {};
      return {
        fullName: await decryptText(this.encryption, props.fullNameEncrypted),
        dateOfBirth: await decryptText(this.encryption, props.dateOfBirthEncrypted),
        ...attributes,
      };
    } catch {
      throw new CustomerIdentityUnavailableError(props.customerId);
    }
  }
}
