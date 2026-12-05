import { Controller, Get, HttpCode, NotFoundException, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { bearerToken, CurrentStaff, StaffOnly } from '../auth/staff.guard.js';
import type { StaffUser } from '../auth/staff-user.repository.js';
import {
  Accepts,
  AcceptsQuery,
  Fails,
  Returns,
  ValidBody,
  ValidParam,
  ValidQuery,
} from '../common/contract.js';
import { ERROR_AREAS, ERROR_STATUSES } from '../database/schema/index.js';
import { ClientErrorsService, type ErrorGroup, type ErrorHit } from './client-errors.service.js';

const areaSchema = z.enum(ERROR_AREAS);
const statusSchema = z.enum(ERROR_STATUSES);

const reportSchema = z.object({
  area: areaSchema,
  page: z.string().trim().min(1).max(500),
  message: z.string().trim().min(1).max(1000),
  detail: z.string().max(8000).optional(),
  digest: z.string().max(200).optional(),
  requestId: z.string().max(64).optional(),
  trail: z.array(z.string().max(160)).max(20).optional(),
});

const groupSchema = z.object({
  id: z.uuid(),
  area: areaSchema,
  title: z.string(),
  page: z.string(),
  status: statusSchema,
  count: z.number().int(),
  people: z.number().int(),
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  fixedAt: z.iso.datetime().nullable(),
  fixedBy: z.string().nullable(),
  note: z.string().nullable(),
});

const hitSchema = z.object({
  id: z.uuid(),
  area: areaSchema,
  page: z.string(),
  message: z.string(),
  detail: z.string().nullable(),
  requestId: z.string().nullable(),
  trail: z.array(z.string()),
  staffName: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const listQuery = z.object({
  status: statusSchema.optional(),
  area: areaSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

const statusBody = z.object({ status: statusSchema, note: z.string().max(500).optional() });

const iso = (date: Date | null) => date?.toISOString() ?? null;

const groupDto = ({ fingerprint: _, ...group }: ErrorGroup) => ({
  ...group,
  firstSeenAt: group.firstSeenAt.toISOString(),
  lastSeenAt: group.lastSeenAt.toISOString(),
  fixedAt: iso(group.fixedAt),
});

const hitDto = (hit: ErrorHit) => ({
  id: hit.id,
  area: hit.area,
  page: hit.page,
  message: hit.message,
  detail: hit.detail,
  requestId: hit.requestId,
  trail: hit.trail ? hit.trail.split('\n') : [],
  staffName: hit.staffName,
  userAgent: hit.userAgent,
  createdAt: hit.createdAt.toISOString(),
});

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
      trail: body.trail?.join('\n') ?? null,
      staffName: staff?.name ?? null,
      userAgent: request.headers['user-agent'] ?? null,
    });
  }

  @Get('admin/errors')
  @StaffOnly('audit')
  @AcceptsQuery(listQuery)
  @Returns(z.array(groupSchema))
  async list(@ValidQuery(listQuery) query: z.infer<typeof listQuery>) {
    return (await this.errors.groups(query)).map(groupDto);
  }

  @Get('admin/errors/new-count')
  @StaffOnly('audit')
  @Returns(z.object({ count: z.number().int() }))
  async newCount() {
    return { count: await this.errors.newCount() };
  }

  @Get('admin/errors/:id')
  @StaffOnly('audit')
  @Returns(groupSchema)
  @Fails([404, 'No such problem'])
  async group(@ValidParam('id', z.uuid()) id: string) {
    const group = await this.errors.group(id);
    if (!group) throw new NotFoundException();
    return groupDto(group);
  }

  @Get('admin/errors/:id/hits')
  @StaffOnly('audit')
  @Returns(z.array(hitSchema))
  async hits(@ValidParam('id', z.uuid()) id: string) {
    return (await this.errors.hits(id)).map(hitDto);
  }

  @Patch('admin/errors/:id')
  @HttpCode(204)
  @StaffOnly('audit')
  @Accepts(statusBody)
  @Fails([404, 'No such problem'])
  async setStatus(
    @ValidParam('id', z.uuid()) id: string,
    @ValidBody(statusBody) body: z.infer<typeof statusBody>,
    @CurrentStaff() staff: StaffUser,
  ) {
    if (!(await this.errors.setStatus(id, body.status, staff.name, body.note)))
      throw new NotFoundException();
  }
}
