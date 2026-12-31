import {Pool} from 'pg';
export default async function reset(){const url=process.env.E2E_DATABASE_URL;if(!url?.includes('127.0.0.1:15439/lifeos_google_login_test'))throw Error('Wrong test DB'); const db=new Pool({connectionString:url});await db.query('truncate users,auth_challenges,google_login_flows cascade');await db.end();}
