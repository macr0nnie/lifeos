import request from 'supertest';
import { expect, it } from 'vitest';
import { ORIGIN, useApp } from './helpers';

const KEY = 'ABCDEFGHJKLMNPQRSTUV';
const t = useApp({ SETUP_KEY: KEY, TRUST_PROXY: '1' });
const post = (path: string, body: object, from: string) => request(t.app.getHttpServer()).post(`/api/v1/auth/${path}`).set('Origin', ORIGIN).set('X-Forwarded-For', from).send(body);

it('gives a public copy to whoever has its setup key, once, and doesn\u2019t say that it is still free', async () => {
  const me = { displayName: 'Ronnie', username: 'ronnie', password: 'correct horse battery' };
  expect((await request(t.app.getHttpServer()).get('/api/v1/auth/status').expect(200)).body.hasOwner).toBe(true);
  await post('password/register', me, '1.1.1.1').expect(403);
  await post('password/register', { ...me, key: 'VUTSRQPNMLKJHGFEDCBA' }, '1.1.1.1').expect(403);
  await post('register/options', {}, '1.1.1.1').expect(403);
  await post('register/options', { key: KEY }, '1.1.1.1').expect(200);
  await post('password/register', { ...me, key: KEY }, '1.1.1.1').expect(200);
  await post('password/register', { ...me, username: 'other', key: KEY }, '1.1.1.1').expect(403);
});

it('counts password tries per visitor, and a visitor can\u2019t pretend to be another', async () => {
  const attempt = async (from: string) => (await post('password/login', { username: 'nobody', password: 'wrong password' }, from)).status;
  for (let i = 0; i < 6; i++) expect(await attempt(`9.9.9.${i}, 2.2.2.2`)).toBe(401);
  expect(await attempt('9.9.9.9, 2.2.2.2')).toBe(429);
  expect(await attempt('3.3.3.3')).toBe(401);
});
