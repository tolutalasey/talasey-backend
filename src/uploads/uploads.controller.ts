import {
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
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
import { CurrentStaff, StaffOnly, UploadsOnly } from '../auth/staff.guard.js';
import { UploadTickets } from '../auth/upload-tickets.js';
import type { StaffUser } from '../auth/staff-user.repository.js';
import { Fails, Returns, ValidParam } from '../common/contract.js';
import { FILE_STORAGE, type FileStorage } from './file-storage.js';
import { mediaUrl } from '../media/media-file.js';
import { MediaService } from '../media/media.service.js';

// Big enough for a photographer's original; every photo is made smaller before it is kept.
export const MAX_UPLOAD_BYTES = 80 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

const uploadedSchema = z.object({
  url: z.string().describe('Where the site loads it from, like /media/<id>/patio.jpg'),
  width: z.number().int(),
  height: z.number().int(),
});

const uploadedDocumentSchema = z.object({
  url: z.string().describe('Where the site loads it from, like /media/<id>/fitting-guide.pdf'),
  bytes: z.number().int(),
});

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

const fileBody = {
  schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
};

@ApiTags('uploads')
@Controller()
export class UploadsController {
  constructor(
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly media: MediaService,
    private readonly tickets: UploadTickets,
  ) {}

  @Post('admin/upload-ticket')
  @HttpCode(200)
  @StaffOnly('uploads')
  @Returns(z.object({ ticket: z.string(), expiresAt: z.iso.datetime() }))
  uploadTicket(@CurrentStaff() user: StaffUser) {
    const { ticket, expiresAt } = this.tickets.issue(user.id);
    return { ticket, expiresAt: expiresAt.toISOString() };
  }

  @Post('admin/uploads')
  @UploadsOnly()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @Returns(uploadedSchema, 201)
  @Fails([422, 'Not a JPEG, PNG or WebP photo'], [413, 'Bigger than 80 MB'])
  async upload(
    @UploadedFile() file: { buffer: Buffer; originalname?: string } | undefined,
    @CurrentStaff() user: StaffUser,
  ): Promise<z.infer<typeof uploadedSchema>> {
    const added =
      file && (await this.media.add(file.buffer, file.originalname, user, { kind: 'photo' }));
    if (added?.status !== 'saved')
      throw new UnprocessableEntityException('Choose a JPEG, PNG or WebP photo');
    return {
      url: mediaUrl(added.file),
      width: added.file.width ?? 0,
      height: added.file.height ?? 0,
    };
  }

  @Post('admin/uploads/documents')
  @UploadsOnly()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @Returns(uploadedDocumentSchema, 201)
  @Fails([422, 'Not a PDF'], [413, 'Bigger than 50 MB'])
  async uploadDocument(
    @UploadedFile() file: { buffer: Buffer; originalname?: string } | undefined,
    @CurrentStaff() user: StaffUser,
  ): Promise<z.infer<typeof uploadedDocumentSchema>> {
    const added =
      file && (await this.media.add(file.buffer, file.originalname, user, { kind: 'document' }));
    if (added?.status !== 'saved') throw new UnprocessableEntityException('Choose a PDF');
    return { url: mediaUrl(added.file), bytes: added.file.bytes };
  }

  @Get('uploads/:name')
  @ApiExcludeEndpoint()
  async serve(
    @ValidParam('name', z.string().regex(/^[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/)) name: string,
    @Res() response: Response,
  ) {
    const bytes = await this.storage.read(name);
    if (!bytes) throw new NotFoundException();
    response
      .type(CONTENT_TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream')
      .set('cache-control', 'public, max-age=31536000, immutable')
      .send(bytes);
  }
}
