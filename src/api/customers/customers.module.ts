// src/api/customers/customers.module.ts
import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';

/** CUSTOMER_QUERY comes from the global PersistenceModule. */
@Module({ controllers: [CustomersController] })
export class CustomersModule {}
