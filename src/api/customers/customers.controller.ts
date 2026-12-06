// src/api/customers/customers.controller.ts
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { CUSTOMER_QUERY } from '../../infrastructure/persistence/tokens';
import { CustomerQueryPort } from '../../application/ports/customer-query.port';
import { CustomerNotFoundError } from '../../application/use-cases/initiate-kyc.use-case';
import { CustomerPageDto, CustomerSummaryDto, ListCustomersQueryDto } from './dto/customer.dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller('api/v1/customers')
export class CustomersController {
  constructor(@Inject(CUSTOMER_QUERY) private readonly customers: CustomerQueryPort) {}

  @Get()
  @Roles('compliance_officer', 'ops_admin')
  @ApiOperation({
    summary: 'Search and list customers (no personal data: IDs, tier, status, risk)',
  })
  @ApiResponse({ status: 200, type: CustomerPageDto })
  list(@Query() query: ListCustomersQueryDto) {
    return this.customers.listCustomers(query);
  }

  @Get(':customerId')
  @Roles('compliance_officer', 'ops_admin')
  @ApiOperation({ summary: 'Customer summary' })
  @ApiResponse({ status: 200, type: CustomerSummaryDto })
  async get(@Param('customerId', ParseUUIDPipe) customerId: string) {
    const customer = await this.customers.getCustomerSummary(customerId);
    if (!customer) throw new CustomerNotFoundError(customerId);
    return customer;
  }
}
