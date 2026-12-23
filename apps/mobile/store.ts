import type { SQLiteDatabase } from 'expo-sqlite';

export function initialize(db: SQLiteDatabase) {
  db.execSync(`CREATE TABLE IF NOT EXISTS habits(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS checks(habit INTEGER, day TEXT, PRIMARY KEY(habit, day));`);
}

export function list(db: SQLiteDatabase, day: string) {
  return db.getAllSync<{ id: number; name: string; done: number }>(
    `SELECT id,name, EXISTS(SELECT 1 FROM checks WHERE habit=id AND day=?) AS done FROM habits WHERE created<=? ORDER BY id`,
    day,
    day,
  );
}

export function add(db: SQLiteDatabase, name: string, day: string) {
  return db.runSync('INSERT OR IGNORE INTO habits(name,created) VALUES (?,?)', name.trim(), day).changes;
}

export function toggle(db: SQLiteDatabase, id: number, day: string) {
  db.withTransactionSync(() => {
    if (!db.runSync('DELETE FROM checks WHERE habit=? AND day=?', id, day).changes)
      db.runSync('INSERT INTO checks VALUES (?,?)', id, day);
  });
}
