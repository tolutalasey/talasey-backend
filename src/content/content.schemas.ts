import { z } from 'zod';

const data = z.record(z.string(), z.unknown());

export const contentTypeSchema = z.object({
  type: z.string(),
  label: z.string(),
  singleton: z.boolean(),
  locked: z.boolean(),
  canPublish: z.boolean().describe('Whether the signed-in user can publish this type'),
  fields: z.array(data).describe('Field descriptions the editing form is drawn from'),
  required: z.array(z.string()).describe('Fields that must be filled before publishing'),
});

export const contentSummarySchema = z.object({
  id: z.uuid(),
  type: z.string(),
  key: z.string(),
  title: z.string(),
  status: z.enum(['draft', 'published', 'changed']),
  kind: z
    .string()
    .nullable()
    .describe("The draft's own kind field, like category or range on range pages"),
  updatedBy: z.string(),
  updatedAt: z.iso.datetime(),
});

export const contentDocumentSchema = contentSummarySchema.extend({
  draft: data,
  published: data.nullable(),
  publishedBy: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  problems: z.array(z.string()).describe('What to fix before it can be published'),
  canPublish: z.boolean(),
});

export const contentPreviewSchema = z.object({
  type: z.string(),
  key: z.string(),
  data: data.describe('What is being typed if staged, otherwise the saved draft'),
});

export const newContentSchema = z.object({ type: z.string(), data });
export const contentDraftSchema = z.object({ data });
export const contentListQuerySchema = z.object({
  type: z.string().optional().describe('Leave out to list every document, for finding a page'),
});

export type ContentDocumentDto = z.infer<typeof contentDocumentSchema>;

export const releaseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(['open', 'scheduled', 'published', 'failed']),
  publishAt: z.iso.datetime().nullable(),
  scheduledBy: z.string().nullable(),
  createdBy: z.string(),
  publishedAt: z.iso.datetime().nullable(),
  problems: z.array(z.string()).describe('Why the last attempt to publish it failed'),
  items: z.array(
    z.object({ documentId: z.uuid(), type: z.string(), key: z.string(), title: z.string() }),
  ),
});

export const newReleaseSchema = z.object({ name: z.string().trim().min(1, 'Give it a name') });
export const releaseItemSchema = z.object({ documentId: z.uuid() });
export const releaseScheduleSchema = z.object({
  publishAt: z.iso.datetime({ offset: true }).describe('When it goes live, with a time zone'),
});

export type ReleaseDto = z.infer<typeof releaseSchema>;
