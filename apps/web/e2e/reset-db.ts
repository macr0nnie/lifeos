import { Pool } from 'pg';

export default async function resetDb() {
  const pool = new Pool({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_e2e' });
  await pool.query('truncate users, auth_challenges cascade');
  await pool.end();
}
