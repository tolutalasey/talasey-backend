import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, signIn, startApi } from './support/app.js';

interface Group {
  id: string;
  title: string;
  count: number;
  people: number;
  status: string;
}

describe.skipIf(!databaseUrl)('error log', () => {
  let app: NestExpressApplication;
  let editor: string;
  const http = () => request(app.getHttpServer());
  const marker = randomUUID().slice(0, 8);
  const requestId = randomUUID();

  const report = (message: string, auth?: string, id = randomUUID()) => {
    const call = http()
      .post('/errors')
      .set('user-agent', `Test browser ${marker}`)
      .send({ area: 'admin', page: `/content/edit/${randomUUID()}/`, message, requestId: id });
    return (auth ? call.set('authorization', auth) : call).expect(204);
  };

  const ours = async (query: Record<string, string> = {}) => {
    const found = (await groups(query)).find((group) => group.title.includes(marker));
    if (!found) throw new Error('The test problem is not in the log');
    return found;
  };

  const groups = async (query: Record<string, string> = {}) =>
    (await http().get('/admin/errors').query(query).set('authorization', editor).expect(200))
      .body as Group[];

  beforeAll(async () => {
    app = await startApi();
    editor = await signIn(app, 'editor');
  });

  afterAll(() => app?.close());

  it('shows the same problem once, counting every time and every person', async () => {
    await report(`Saving content-${randomUUID()} failed ${marker}`, editor, requestId);
    await report(`Saving content-${randomUUID()} failed ${marker}`, editor);
    await report(`Saving content-${randomUUID()} failed ${marker}`);

    const found = (await groups()).filter((group) => group.title.includes(marker));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      title: `Saving content-:id failed ${marker}`,
      count: 3,
      people: 2,
      status: 'new',
    });
  });

  it('finds a problem by the Ref staff were shown', async () => {
    const reference = requestId.slice(0, 6).toUpperCase();
    const found = await groups({ search: reference });
    expect(found.some((group) => group.title.includes(marker))).toBe(true);
  });

  it('opens a fixed problem again when it comes back', async () => {
    const group = await ours();
    await http()
      .patch(`/admin/errors/${group.id}`)
      .set('authorization', editor)
      .send({ status: 'fixed', note: 'Sorted' })
      .expect(204);
    expect((await groups({ status: 'fixed' })).some((each) => each.id === group.id)).toBe(true);

    await report(`Saving content-${randomUUID()} failed ${marker}`);
    const back = (await groups({ status: 'new' })).find((each) => each.id === group.id);
    expect(back).toMatchObject({ status: 'new', count: 4 });
  });

  it('lists each time it happened', async () => {
    const group = await ours();
    const { body } = await http()
      .get(`/admin/errors/${group.id}/hits`)
      .set('authorization', editor)
      .expect(200);
    expect(body).toHaveLength(4);
  });
});
