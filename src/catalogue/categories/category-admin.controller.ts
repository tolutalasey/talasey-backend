import {
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Put,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentStaff, StaffOnly } from '../../auth/staff.guard.js';
import type { StaffUser } from '../../auth/staff-user.repository.js';
import { Accepts, Fails, Returns, ValidBody, ValidParam } from '../../common/contract.js';
import { categoryInputSchema, categoryRowSchema, categorySchema } from '../catalogue.schemas.js';
import type { Category } from './category.repository.js';
import {
  CategoryService,
  type CategoryInput,
  type CategoryResult,
  type CategoryRow,
} from './category.service.js';

function categoryOrThrow(result: CategoryResult): Category {
  switch (result.status) {
    case 'saved':
      return result.category;
    case 'not-found':
      throw new NotFoundException('No such category');
    case 'invalid':
      throw new UnprocessableEntityException(result.problems);
  }
}

@ApiTags('admin: catalogue')
@Controller('admin/categories')
@StaffOnly('catalogue')
export class CategoryAdminController {
  constructor(private readonly categories: CategoryService) {}

  @Get()
  @Returns(z.array(categoryRowSchema))
  list(): Promise<CategoryRow[]> {
    return this.categories.list();
  }

  @Post()
  @Accepts(categoryInputSchema)
  @Returns(categorySchema, 201)
  @Fails([422, 'The category needs a name that is not already used there'])
  async create(
    @ValidBody(categoryInputSchema) body: CategoryInput,
    @CurrentStaff() actor: StaffUser,
  ): Promise<Category> {
    return categoryOrThrow(await this.categories.create(body, actor));
  }

  @Put(':id')
  @Accepts(categoryInputSchema)
  @Returns(categorySchema)
  @Fails(
    [404, 'No such category'],
    [422, 'The category needs a name that is not already used there'],
  )
  async update(
    @ValidParam('id', z.uuid()) id: string,
    @ValidBody(categoryInputSchema) body: CategoryInput,
    @CurrentStaff() actor: StaffUser,
  ): Promise<Category> {
    return categoryOrThrow(await this.categories.update(id, body, actor));
  }

  @Delete(':id')
  @HttpCode(204)
  @Fails([404, 'No such category'], [422, 'It still has categories inside it'])
  async remove(@ValidParam('id', z.uuid()) id: string, @CurrentStaff() actor: StaffUser) {
    categoryOrThrow(await this.categories.remove(id, actor));
  }
}
