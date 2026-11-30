import { readFile, writeFile, mkdir, stat, access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { localDatabase, localOrigin, validateIsolation } from '../../apps/workspaces/isolation.mjs';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const dir = join(root, '.development');
const manifest = join(dir, 'instance.json'), data = join(dir, 'pgdata');
export const devIssuer = 'https://identity.proinspect.test';
export const databaseName = 'proinspect_development';
export const databaseUser = 'proinspect_dev';
const secret = () => randomBytes(32).toString('hex');
export function guardHost(env = process.env) {
  if (env.APP_ENV && env.APP_ENV !== 'local') throw Error('Development requires APP_ENV=local.');
  validateIsolation({...env, APP_ENV:'local'});
  if (env.PORTAL_DATABASE_URL || env.DATABASE_URL || env.WORKSPACE_TEST_DATABASE_URL || env.OIDC_CLIENT_SECRET)
    throw Error('Development owns its database and identity configuration. Unset inherited connection settings.');
}
export async function settings() {
  guardHost();
  const s = JSON.parse(await readFile(manifest, 'utf8'));
  if (!Number.isInteger(s.port) || s.port < 1024 || s.port > 65535 ||
      ![s.password,s.marker,s.clientSecret].every(x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)))
    throw Error('Invalid private development instance manifest.');
  const database = localDatabase('postgresql://' + databaseUser + ':' + s.password + '@127.0.0.1:' + s.port + '/' + databaseName).href;
  const origin = localOrigin('http://127.0.0.1:' + (process.env.DEV_HTTP_PORT || '5190'));
  return {...s, database, origin, env:{APP_ENV:'local', PORT:new URL(origin).port, APP_ORIGIN:origin,
    OIDC_ISSUER:devIssuer, OIDC_CLIENT_ID:'proinspect-development', OIDC_CLIENT_SECRET:s.clientSecret,
    PORTAL_DATABASE_URL:database, STRIPE_MODE:'test'}};
}
function pgBin(cmd, args, opts = {}) {
  const path = process.env.DEV_PG_BINDIR || execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim();
  return execFileSync(join(path,cmd), args, {stdio:['ignore','pipe','pipe'],encoding:'utf8', ...opts});
}
export async function initialise() {
  guardHost();
  await mkdir(dir, {mode:0o700,recursive:true});
  try { await access(manifest); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const port = Number(process.env.DEV_PG_PORT || 55432);
    if (!Number.isInteger(port) || port<1024 || port>65535) throw Error('Invalid development database port.');
    await writeFile(manifest,JSON.stringify({port,password:secret(),marker:secret(),clientSecret:secret()}),{mode:0o600,flag:'wx'});
  }
  const s = await settings();
  try { await stat(join(data,'PG_VERSION')); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const pw = join(dir,'init-password');
    await writeFile(pw,s.password,{mode:0o600});
    try {
      pgBin('initdb',['-D',data,'--username='+databaseUser,'--pwfile='+pw,'--auth=scram-sha-256','--encoding=UTF8','--no-locale']);
    } finally { const {unlink}=await import('node:fs/promises'); await unlink(pw); }
  }
  try { pgBin('pg_ctl',['-D',data,'status']); } catch {
    pgBin('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-h 127.0.0.1 -p "+s.port+" -c unix_socket_directories=''","-w","start"]);
  }
  const control = JSON.parse(JSON.stringify(s));
  const admin = new pg.Client({connectionString:control.database.replace('/'+databaseName,'/postgres')});
  await admin.connect();
  try {
    const found = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[databaseName]);
    if (!found.rowCount) await admin.query('CREATE DATABASE proinspect_development');
  } finally { await admin.end(); }
  const db = new pg.Client({connectionString:s.database});
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query('CREATE SCHEMA IF NOT EXISTS dev_guard');
    await db.query('CREATE TABLE IF NOT EXISTS dev_guard.instance (singleton boolean PRIMARY KEY CHECK(singleton), marker text NOT NULL)');
    await db.query('INSERT INTO dev_guard.instance VALUES(true,$1) ON CONFLICT DO NOTHING',[s.marker]);
    await verifyInstance(db,s);
    await db.query('CREATE TABLE IF NOT EXISTS dev_guard.migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())');
    await db.query('COMMIT');
  } finally { await db.end(); }
  return s;
}
export async function verifyInstance(db,s) {
  const {rows} = await db.query('SELECT current_database() AS db,current_user AS owner,inet_server_addr()::text AS host,marker FROM dev_guard.instance');
  if (rows.length !== 1 || rows[0].db !== databaseName || rows[0].owner !== databaseUser ||
      rows[0].host !== '127.0.0.1/32' || rows[0].marker !== s.marker) throw Error('Development database identity mismatch.');
}
export async function stop() {
  await settings();
  try { pgBin('pg_ctl',['-D',data,'status']); } catch { return; }
  pgBin('pg_ctl',['-D',data,'-m','fast','-w','stop']);
}
