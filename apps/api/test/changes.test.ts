import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp } from './helpers';

const ref = useApp();

it('counts each account’s own saves that finished, once each', async () => {
  const { cookie } = await signedInUser();
  const http = () => request(ref.app.getHttpServer());
  const count = async () => (await http().get('/api/v1/changes').set('cookie', cookie).expect(200)).body.count as number;
  const add = (title: string) => http().post('/api/v1/tasks').set('cookie', cookie).set('origin', ORIGIN).set('idempotency-key', key).send({ id, title });
  const key = randomUUID(), id = randomUUID();

  const before = await count();
  expect(await count()).toBe(before);
  expect((await add('')).status).toBe(400);
  expect(await count()).toBe(before);
  expect((await add('Buy milk')).headers['lifeos-changed']).toBe('1');
  expect((await add('Buy milk')).headers['lifeos-changed']).toBeUndefined(); // a retry gets the first answer back
  expect(await count()).toBe(before + 1);
  const other = (await signedInUser('Other')).cookie;
  expect((await http().get('/api/v1/changes').set('cookie', other).expect(200)).body.count).toBe(0);
  await http().get('/api/v1/changes').expect(401);
});
