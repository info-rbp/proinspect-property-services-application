import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import pg from 'pg';
import {root,verifyInstance} from './environment.mjs';

export async function withDatabase(s, fn) {
  const pool = new pg.Pool({connectionString:s.database,max:4,connectionTimeoutMillis:3000});
  try { await verifyInstance(pool,s); return await fn(pool); } finally { await pool.end(); }
}
export async function migrate(pool,s,{reset=false}={}) {
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(310101)');
    await verifyInstance(db,s);
    if(reset) {
      await db.query('DROP SCHEMA IF EXISTS dev_capture,foundation,portal,onboarding CASCADE');
      await db.query('DELETE FROM dev_guard.migrations');
    }
    const folder=join(root,'database/postgresql');
    for(const name of (await readdir(folder)).filter(n=>/^\d{3}_.*\.sql$/.test(n)).sort()) {
      const sql=await readFile(join(folder,name),'utf8');
      const checksum=createHash('sha256').update(sql).digest('hex');
      const {rows}=await db.query('SELECT checksum FROM dev_guard.migrations WHERE name=$1',[name]);
      if(rows.length) {
        if(rows[0].checksum!==checksum) throw Error('Applied migration has changed: '+name);
        continue;
      }
      // Each repository migration is a standalone transaction. This runner owns the outer transaction.
      if(!/^BEGIN;$/m.test(sql) || !/COMMIT;\s*$/.test(sql)) throw Error('Migration requires explicit transaction bounds.');
      await db.query(sql.replace(/^BEGIN;$/m,'').replace(/COMMIT;\s*$/,''));
      await db.query('INSERT INTO dev_guard.migrations(name,checksum) VALUES($1,$2)',[name,checksum]);
    }
    await db.query('COMMIT');
  } catch(e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}
