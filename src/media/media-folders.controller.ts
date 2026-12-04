import {
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Patch,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { StaffUser } from '../auth/staff-user.repository.js';
import { CurrentStaff, StaffOnly } from '../auth/staff.guard.js';
import { Accepts, Fails, Returns, ValidBody, ValidParam } from '../common/contract.js';
import type { FolderRow } from './media-folders.repository.js';
import { MediaFoldersService, type FolderOutcome } from './media-folders.service.js';

const folderSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  parentId: z.uuid().nullable(),
});

const folderSummarySchema = folderSchema.extend({
  files: z.number().int().describe('Files directly inside'),
  folders: z.number().int().describe('Folders directly inside'),
});

const folderName = z.string().trim().min(1, 'Give the folder a name').max(60);

const createSchema = z.object({ name: folderName, parentId: z.uuid().nullable().default(null) });

const changeSchema = z.object({
  name: folderName.optional(),
  parentId: z.uuid().nullable().optional(),
});

const moveSchema = z.object({
  ids: z.array(z.uuid()).min(1, 'Choose at least one file').max(500),
  folderId: z.uuid().nullable().describe('null takes the files out of every folder'),
});

const dto = ({ id, name, parentId }: FolderRow) => ({ id, name, parentId });

function saved(outcome: FolderOutcome): FolderRow {
  if (outcome.status === 'not-found') throw new NotFoundException();
  if (outcome.status === 'invalid') throw new UnprocessableEntityException(outcome.problem);
  return outcome.folder;
}

@ApiTags('admin: media')
@Controller()
export class MediaFoldersController {
  constructor(private readonly folders: MediaFoldersService) {}

  @Get('admin/media-folders')
  @StaffOnly('uploads')
  @Returns(z.array(folderSummarySchema))
  async list() {
    return (await this.folders.list()).map((folder) => ({
      ...dto(folder),
      files: folder.files,
      folders: folder.folders,
    }));
  }

  @Post('admin/media-folders')
  @StaffOnly('uploads')
  @Accepts(createSchema)
  @Returns(folderSchema, 201)
  @Fails([404, 'No such parent folder'], [422, 'Name missing or already used here'])
  async create(
    @ValidBody(createSchema) body: z.infer<typeof createSchema>,
    @CurrentStaff() user: StaffUser,
  ) {
    return dto(saved(await this.folders.create(body.name, body.parentId, user)));
  }

  @Patch('admin/media-folders/:id')
  @StaffOnly('uploads')
  @Accepts(changeSchema)
  @Returns(folderSchema)
  @Fails([404, 'No such folder'], [422, 'Name already used, or the folder would go inside itself'])
  async update(
    @ValidParam('id', z.uuid()) id: string,
    @ValidBody(changeSchema) body: z.infer<typeof changeSchema>,
    @CurrentStaff() user: StaffUser,
  ) {
    return dto(saved(await this.folders.update(id, body, user)));
  }

  @Delete('admin/media-folders/:id')
  @HttpCode(204)
  @StaffOnly('uploads')
  @Fails([404, 'No such folder'], [422, 'The folder is not empty'])
  async remove(@ValidParam('id', z.uuid()) id: string) {
    saved(await this.folders.remove(id));
  }

  @Post('admin/media/move')
  @HttpCode(200)
  @StaffOnly('uploads')
  @Accepts(moveSchema)
  @Returns(z.object({ moved: z.number().int() }))
  @Fails([404, 'No such folder'])
  async move(@ValidBody(moveSchema) body: z.infer<typeof moveSchema>) {
    const moved = await this.folders.moveFiles(body.ids, body.folderId);
    if (moved === null) throw new NotFoundException();
    return { moved };
  }
}
