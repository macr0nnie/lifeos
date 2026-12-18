import { pool } from './db';

export default async function resetDb() {
  const db = pool();
  await db.query('truncate users, auth_challenges cascade');
  await db.end();
}
