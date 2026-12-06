// src/api/simulation/simulation.controller.ts
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { SIMULATION_CONTROL } from '../shared.tokens';
import {
  SIMULATED_VENDOR_KEYS,
  SimulatedVendorKey,
  SimulationControl,
} from '../../infrastructure/vendors/simulated/simulation-control';

export class SetOutageDto {
  @ApiProperty({ enum: SIMULATED_VENDOR_KEYS })
  @IsIn(SIMULATED_VENDOR_KEYS)
  vendor!: SimulatedVendorKey;
  @ApiProperty() @IsBoolean() down!: boolean;
}

/**
 * Demo-only. This controller is registered only when VENDOR_MODE=simulated
 * (see SimulationModule's use in app.module), so in any other mode these
 * routes do not exist at all.
 */
@ApiTags('simulation')
@ApiBearerAuth()
@Controller('api/v1/simulation')
export class SimulationController {
  constructor(@Inject(SIMULATION_CONTROL) private readonly control: SimulationControl) {}

  @Get('outages')
  @Roles('ops_admin', 'compliance_officer')
  @ApiOperation({ summary: 'Which simulated vendors are currently switched down' })
  outages() {
    return { down: this.control.downVendors() };
  }

  @Post('outage')
  @Roles('ops_admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Switch a simulated vendor down or back up (simulated mode only)' })
  setOutage(@Body() body: SetOutageDto) {
    this.control.setDown(body.vendor, body.down);
    return { down: this.control.downVendors() };
  }
}
