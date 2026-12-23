import { DatabaseSync } from 'node:sqlite';
import { strict as assert } from 'node:assert';
import { initialize, list, add, toggle } from '../../apps/mobile/store.ts';

const sqlite = new DatabaseSync(':memory:');
const db = {
  execSync: (sql) => sqlite.exec(sql),
  runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
  getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
  withTransactionSync: (fn) => {
    sqlite.exec('BEGIN');
    fn();
    sqlite.exec('COMMIT');
  },
};
initialize(db);
const day = '2026-12-21';
assert.equal(add(db, ' Walk ', day), 1);
assert.equal(add(db, 'walk', day), 0);
assert.equal(list(db, '2026-12-20').length, 0);
add(db, 'Read', day);
toggle(db, 1, day);
initialize(db);
assert.deepEqual(
  list(db, day).map((r) => r.done),
  [1, 0],
);
assert.deepEqual(
  list(db, '2026-12-22').map((r) => r.done),
  [0, 0],
);
toggle(db, 1, day);
assert.equal(list(db, day)[0].done, 0);
sqlite.close();
