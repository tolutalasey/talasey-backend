import { Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { bearerToken, StaffOnly } from '../auth/staff.guard.js';
import { Accepts, AcceptsQuery, Returns, ValidBody, ValidQuery } from '../common/contract.js';
import { ClientErrorsService, type ErrorRow } from './client-errors.service.js';

const areaSchema = z.enum(['shop', 'admin', 'server']);

const reportSchema = z.object({
  area: areaSchema,
  page: z.string().trim().min(1).max(500),
  message: z.string().trim().min(1).max(1000),
  detail: z.string().max(8000).optional(),
  digest: z.string().max(200).optional(),
});

const errorSchema = z.object({
  id: z.uuid(),
  area: areaSchema,
  page: z.string(),
  message: z.string(),
  detail: z.string().nullable(),
  digest: z.string().nullable(),
  staffName: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const listQuery = z.object({ area: areaSchema.optional() });

const dto = (row: ErrorRow) => ({ ...row, createdAt: row.createdAt.toISOString() });

@ApiTags('errors')
@Controller()
export class ClientErrorsController {
  constructor(
    private readonly errors: ClientErrorsService,
    private readonly auth: AuthService,
  ) {}

  // Pages report problems here, from the shop and the admin. Nothing comes back.
  @Post('errors')
  @HttpCode(204)
  @Accepts(reportSchema)
  async report(
    @ValidBody(reportSchema) body: z.infer<typeof reportSchema>,
    @Req() request: Request,
  ) {
    if (!this.errors.allowed(request.ip ?? 'unknown')) return;
    const token = bearerToken(request);
    const staff = token ? await this.auth.userFor(token).catch(() => null) : null;
    await this.errors.record({
      ...body,
      detail: body.detail ?? null,
      digest: body.digest ?? null,
      staffName: staff?.name ?? null,
      userAgent: request.headers['user-agent']?.slice(0, 300) ?? null,
    });
  }

  @Get('admin/errors')
  @StaffOnly('audit')
  @AcceptsQuery(listQuery)
  @Returns(z.array(errorSchema))
  async list(@ValidQuery(listQuery) query: z.infer<typeof listQuery>) {
    return (await this.errors.list(query.area)).map(dto);
  }
}
