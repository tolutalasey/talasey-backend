import {
  Body,
  Controller,
  Post,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentStaff, StaffOnly } from '../auth/staff.guard.js';
import type { StaffUser } from '../auth/staff-user.repository.js';
import { Fails, Returns } from '../common/contract.js';
import { MAX_MEDIA_BYTES } from '../media/media.service.js';
import { ProductPhotosService } from './product-photos.service.js';

const photoOutcomeSchema = z.object({
  status: z.enum(['added', 'already-there', 'no-match']),
  product: z.string().optional(),
  size: z.string().nullish(),
  finish: z.string().nullish(),
  colour: z.string().nullish(),
  problem: z.string().optional(),
});

type Upload = { buffer: Buffer; originalname?: string } | undefined;

@ApiTags('admin: products')
@Controller('admin/products/photos-by-name')
export class ProductPhotosController {
  constructor(private readonly photos: ProductPhotosService) {}

  @Post()
  @StaffOnly('catalogue')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MEDIA_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' }, name: { type: 'string' } },
    },
  })
  @Returns(photoOutcomeSchema, 201)
  @Fails([422, 'No photo sent'])
  add(
    @UploadedFile() file: Upload,
    @Body('name') name: string | undefined,
    @CurrentStaff() user: StaffUser,
  ) {
    const fileName = name?.trim() || file?.originalname;
    if (!file || !fileName) throw new UnprocessableEntityException('Choose a photo');
    return this.photos.addByName(file.buffer, fileName, user);
  }
}
