import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AllErrorsFilter } from './all-errors.filter.js';
import { ClientErrorsController } from './client-errors.controller.js';
import { ClientErrorsService } from './client-errors.service.js';

@Module({
  controllers: [ClientErrorsController],
  providers: [ClientErrorsService, { provide: APP_FILTER, useClass: AllErrorsFilter }],
  exports: [ClientErrorsService],
})
export class ClientErrorsModule {}
