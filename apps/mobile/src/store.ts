import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import type { Connection } from './api';
import type { Command, Op, Snapshot } from './model';
import * as Crypto from 'expo-crypto';
const KEY = 'lifeos.mobile.connection';
let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;
function database() {
  if (!dbPromise) dbPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('lifeos.db');
    await db.execAsync("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS operations (seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,command TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',error TEXT);");
    return db;
  })();
  return dbPromise;
}
export async function getConnection():Promise<Connection|null> {
  const value=await SecureStore.getItemAsync(KEY); return value ? JSON.parse(value) : null;
}
export async function setConnection(c:Connection) {
  await SecureStore.setItemAsync(KEY,JSON.stringify(c));
}
export async function getValue<T>(key:string):Promise<T|null> {
  const db=await database(); const row=await db.getFirstAsync<{value:string}>('SELECT value FROM kv WHERE key=?',key);
  return row ? JSON.parse(row.value) : null;
}
export async function setValue(key:string,value:unknown) {
  const db=await database(); await db.runAsync('INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));
}
export const getSnapshot=()=>getValue<Snapshot>('snapshot');
export async function getOps():Promise<Op[]> {
  const db=await database(); const rows=await db.getAllAsync<{id:string;command:string;state:Op['state'];error:string|null}>('SELECT id,command,state,error FROM operations ORDER BY seq');
  return rows.map(r=>({id:r.id,command:JSON.parse(r.command),state:r.state,error:r.error??undefined}));
}
export async function enqueue(command:Command) {
  const db=await database(); await db.runAsync('INSERT INTO operations(id,command) VALUES (?,?)',Crypto.randomUUID(),JSON.stringify(command));
}
export async function mark(id:string,state:Op['state'],error?:string) {
  const db=await database();await db.runAsync('UPDATE operations SET state=?,error=? WHERE id=?',state,error??null,id);
}
export async function acceptSnapshot(snapshot:Snapshot, sentIds:string[]) {
  const db=await database();await db.withExclusiveTransactionAsync(async tx=>{
    await tx.runAsync("INSERT INTO kv(key,value) VALUES('snapshot',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(snapshot));
    for (const id of sentIds) await tx.runAsync("DELETE FROM operations WHERE id=? AND state='sent'",id);
  });
}
export async function discard(id:string) {
  const db=await database();await db.runAsync("DELETE FROM operations WHERE id=? AND state='blocked'",id);
}
export async function clearLocal() {
  const db=await database();await db.withExclusiveTransactionAsync(async tx=>{await tx.runAsync('DELETE FROM operations');await tx.runAsync('DELETE FROM kv');});await SecureStore.deleteItemAsync(KEY);
}
