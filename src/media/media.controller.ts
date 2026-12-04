import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Patch,
  Post,
  Res,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { StaffUser } from '../auth/staff-user.repository.js';
import { CurrentStaff, StaffOnly } from '../auth/staff.guard.js';
import {
  Accepts,
  AcceptsQuery,
  Fails,
  Returns,
  ValidBody,
  ValidParam,
  ValidQuery,
} from '../common/contract.js';
import { mediaUrl } from './media-file.js';
import type { MediaRow } from './media.repository.js';
import { MAX_MEDIA_BYTES, MediaService, type MediaOutcome } from './media.service.js';
import { OldSiteFilesService } from './old-site-files.service.js';

const mediaSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(['photo', 'document']),
  url: z.string().describe('Where the site loads it from; it stays the same when replaced'),
  bytes: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  sourceUrl: z.string().nullable().describe('Where it was copied from on the current site'),
  folderId: z.uuid().nullable(),
  updatedAt: z.iso.datetime(),
  updatedBy: z.string(),
});

const mediaDetailSchema = mediaSchema.extend({
  usedOn: z.array(z.object({ label: z.string(), href: z.string() })),
});

const listQuerySchema = z.object({
  search: z.string().trim().optional(),
  kind: z.enum(['photo', 'document']).optional(),
  folder: z
    .union([z.uuid(), z.literal('none')])
    .optional()
    .describe('A folder, or "none" for files in no folder; leave out for every file'),
});

const renameSchema = z.object({ name: z.string().trim().min(1, 'Give the file a name').max(120) });

const oldSiteSchema = z.object({
  limit: z.number().int().min(1).max(50).default(10),
  retry: z.boolean().default(false),
});

const oldSiteProgressSchema = z.object({
  moved: z.number().int(),
  entriesChanged: z.number().int(),
  failed: z.array(z.object({ url: z.string(), problem: z.string() })),
  left: z.number().int(),
});

const fileBody = {
  schema: {
    type: 'object',
    properties: {
      file: { type: 'string', format: 'binary' },
      name: { type: 'string' },
      folderId: { type: 'string', format: 'uuid' },
    },
  },
};

const dto = (file: MediaRow): z.infer<typeof mediaSchema> => ({
  id: file.id,
  name: file.name,
  kind: file.kind,
  url: mediaUrl(file),
  bytes: file.bytes,
  width: file.width,
  height: file.height,
  sourceUrl: file.sourceUrl,
  folderId: file.folderId,
  updatedAt: file.updatedAt.toISOString(),
  updatedBy: file.updatedBy,
});

function saved(outcome: MediaOutcome): MediaRow {
  if (outcome.status === 'not-found') throw new NotFoundException();
  if (outcome.status === 'invalid') throw new UnprocessableEntityException(outcome.problem);
  return outcome.file;
}

type Upload = { buffer: Buffer; originalname?: string } | undefined;

@ApiTags('admin: media')
@Controller()
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly oldSite: OldSiteFilesService,
  ) {}

  @Get('admin/media')
  @StaffOnly('uploads')
  @AcceptsQuery(listQuerySchema)
  @Returns(z.array(mediaSchema))
  async list(@ValidQuery(listQuerySchema) query: z.infer<typeof listQuerySchema>) {
    const { search, kind, folder } = query;
    const folderId = folder === 'none' ? null : folder;
    return (await this.media.list({ search, kind, folderId })).map(dto);
  }

  @Post('admin/media')
  @StaffOnly('uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MEDIA_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @Returns(mediaSchema, 201)
  @Fails([422, 'Not a photo or a PDF'], [413, 'Bigger than 25 MB'])
  async add(
    @UploadedFile() file: Upload,
    @Body('name') name: string | undefined,
    @Body('folderId') folderId: string | undefined,
    @CurrentStaff() user: StaffUser,
  ) {
    if (!file) throw new UnprocessableEntityException('Choose a photo or a PDF');
    const folder = z.uuid().safeParse(folderId).data;
    const added = saved(
      await this.media.add(file.buffer, name?.trim() || file.originalname, user, {
        folderId: folder,
      }),
    );
    return dto(added);
  }

  @Get('admin/media/old-site')
  @StaffOnly('uploads')
  @Returns(oldSiteProgressSchema)
  async oldSiteProgress() {
    return {
      moved: 0,
      entriesChanged: 0,
      failed: this.oldSite.failed(),
      left: (await this.oldSite.waiting()).length,
    };
  }

  @Post('admin/media/old-site')
  @HttpCode(200)
  @StaffOnly('uploads')
  @Accepts(oldSiteSchema)
  @Returns(oldSiteProgressSchema)
  async moveOldSite(
    @ValidBody(oldSiteSchema) body: z.infer<typeof oldSiteSchema>,
    @CurrentStaff() user: StaffUser,
  ) {
    return this.oldSite.move(body.limit, user, body.retry);
  }

  @Get('admin/media/:id')
  @StaffOnly('uploads')
  @Returns(mediaDetailSchema)
  @Fails([404, 'No such file'])
  async find(@ValidParam('id', z.uuid()) id: string) {
    const file = await this.media.find(id);
    if (!file) throw new NotFoundException();
    return { ...dto(file), usedOn: await this.media.usedOn(id) };
  }

  @Post('admin/media/:id/replace')
  @HttpCode(200)
  @StaffOnly('uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MEDIA_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @Returns(mediaSchema)
  @Fails([404, 'No such file'], [422, 'Not the same kind of file'], [413, 'Bigger than 25 MB'])
  async replace(
    @ValidParam('id', z.uuid()) id: string,
    @UploadedFile() file: Upload,
    @CurrentStaff() user: StaffUser,
  ) {
    if (!file) throw new UnprocessableEntityException('Choose the new file');
    return dto(saved(await this.media.replace(id, file.buffer, user)));
  }

  @Patch('admin/media/:id')
  @StaffOnly('uploads')
  @Accepts(renameSchema)
  @Returns(mediaSchema)
  @Fails([404, 'No such file'])
  async rename(
    @ValidParam('id', z.uuid()) id: string,
    @ValidBody(renameSchema) body: z.infer<typeof renameSchema>,
    @CurrentStaff() user: StaffUser,
  ) {
    return dto(saved(await this.media.rename(id, body.name, user)));
  }

  @Delete('admin/media/:id')
  @HttpCode(204)
  @StaffOnly('uploads')
  @Fails([404, 'No such file'], [409, 'Still used on the site'])
  async remove(@ValidParam('id', z.uuid()) id: string, @CurrentStaff() user: StaffUser) {
    const outcome = await this.media.remove(id, user);
    if (outcome.status === 'not-found') throw new NotFoundException();
    if (outcome.status === 'in-use') {
      throw new ConflictException(
        `Still used on ${outcome.uses.map((use) => use.label).join(', ')}. Take it off those first.`,
      );
    }
  }

  // The current version of a file. Browsers check back every few minutes, so a replacement
  // shows everywhere soon after it is uploaded.
  @Get('media/:id/:name')
  @ApiExcludeEndpoint()
  async serve(
    @ValidParam('id', z.uuid()) id: string,
    @Headers('if-none-match') seen: string | undefined,
    @Res() response: Response,
  ) {
    const file = await this.media.find(id);
    if (!file) throw new NotFoundException();
    const tag = `"${file.path}"`;
    response
      .set('cache-control', 'public, max-age=300, stale-while-revalidate=86400')
      .set('etag', tag);
    if (seen === tag) {
      response.status(304).end();
      return;
    }
    const found = await this.media.read(id);
    if (!found) throw new NotFoundException();
    response.type(file.contentType).send(found.bytes);
  }
}
