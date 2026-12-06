import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, signIn, startApi } from './support/app.js';

interface Row {
  id: string;
  handle: string;
  name: string;
  parentId: string | null;
  products: number;
  children: number;
}

describe.skipIf(!databaseUrl)('categories', () => {
  let app: NestExpressApplication;
  let staff: string;
  const http = () => request(app.getHttpServer());
  const list = async () =>
    (await http().get('/admin/categories').set('authorization', staff).expect(200)).body as Row[];
  const suffix = Date.now().toString(36);

  beforeAll(async () => {
    app = await startApi();
    staff = await signIn(app, 'catalogue');
  });

  afterAll(() => app?.close());

  it('creates, renames, nests and deletes a category, keeping its address', async () => {
    const { body: parent } = await http()
      .post('/admin/categories')
      .set('authorization', staff)
      .send({ name: `Garden Rooms ${suffix}` })
      .expect(201);
    expect(parent.handle).toBe(`garden-rooms-${suffix}`);

    const { body: child } = await http()
      .post('/admin/categories')
      .set('authorization', staff)
      .send({ name: 'Summer Houses', parentId: parent.id })
      .expect(201);
    expect(child.handle).toBe(`garden-rooms-${suffix}-summer-houses`);

    await http()
      .post('/admin/categories')
      .set('authorization', staff)
      .send({ name: 'summer houses', parentId: parent.id })
      .expect(422);

    const { body: renamed } = await http()
      .put(`/admin/categories/${parent.id}`)
      .set('authorization', staff)
      .send({ name: `Garden Buildings ${suffix}`, parentId: null })
      .expect(200);
    expect(renamed.handle).toBe(parent.handle);

    await http()
      .put(`/admin/categories/${parent.id}`)
      .set('authorization', staff)
      .send({ name: `Garden Buildings ${suffix}`, parentId: child.id })
      .expect(422);

    expect((await list()).find((row) => row.id === parent.id)?.children).toBe(1);
    await http().delete(`/admin/categories/${parent.id}`).set('authorization', staff).expect(422);
    await http().delete(`/admin/categories/${child.id}`).set('authorization', staff).expect(204);
    await http().delete(`/admin/categories/${parent.id}`).set('authorization', staff).expect(204);
    expect((await list()).some((row) => row.id === parent.id)).toBe(false);
  });
});
