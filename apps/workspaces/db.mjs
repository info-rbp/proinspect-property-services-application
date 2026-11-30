import pg from 'pg';
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { PortalError } from '../tenant-portal/domain.mjs';

export const fail = (code, message) => {
  throw new PortalError(code, message);
};
export const missing = () => fail(404, 'This record is unavailable.');
export const uuid = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const secret = () => randomBytes(32).toString('base64url');
export const same = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
export const rows = async (db, sql, args = []) => (await db.query(sql, args)).rows;
export const one = async (db, sql, args = []) => (await rows(db, sql, args))[0];
export function connect(url) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 12000,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', () => console.error('Workspace database connection interrupted'));
  return pool;
}
export async function transaction(pool, fn) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}
// One transaction owns both the durable receipt and the mutation. Retries cannot replay a changed payload.
export async function once(db, actor, key, fingerprint, fn) {
  if (!uuid(key)) fail(400, 'Reload the form before submitting.');
  const hash = digest(fingerprint),
    args = [actor, key, hash];
  const inserted = await one(
    db,
    'INSERT INTO portal.receipts(actor,key,fingerprint) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key',
    args,
  );
  if (!inserted) {
    const receipt = await one(
      db,
      'SELECT fingerprint,result FROM portal.receipts WHERE actor=$1 AND key=$2',
      [actor, key],
    );
    if (receipt.fingerprint !== hash) fail(409, 'This form was already used. Reload the record.');
    return receipt.result;
  }
  const result = await fn();
  await db.query('UPDATE portal.receipts SET result=$3 WHERE actor=$1 AND key=$2', [
    actor,
    key,
    JSON.stringify(result),
  ]);
  return result;
}
export const audit = (db, actor, event, record) =>
  db.query('INSERT INTO portal.audit(actor,event,record_id) VALUES($1,$2,$3)', [
    actor,
    event,
    record,
  ]);
