// Shared by the local HTTP entry point, the worker and disposable database tests.
const databases = new Set(['proinspect_development', 'proinspect_test', 'workspace_tests']);
export function localDatabase(value) {
  let url;
  try { url = new URL(value); } catch { throw Error('A disposable PostgreSQL URL is required.'); }
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || url.hostname !== '127.0.0.1' ||
      url.search || url.hash || !databases.has(url.pathname.slice(1)) || !url.username)
    throw Error('Use a named disposable database on 127.0.0.1 without connection overrides.');
  return url;
}
export function localOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.origin !== value)
    throw Error('Use a bare HTTP loopback development origin.');
  return url.origin;
}
export function validateIsolation(env) {
  if (env.APP_ENV !== 'local') return;
  if (env.K_SERVICE || env.K_REVISION || env.CLOUD_RUN_JOB) throw Error('Local mode requires an isolated host.');
  if (env.APP_ORIGIN) localOrigin(env.APP_ORIGIN);
  if (env.PORTAL_DATABASE_URL) localDatabase(env.PORTAL_DATABASE_URL);
  for (const key of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGHOST','PGPORT','PGDATABASE','PGUSER','PGSSLMODE','PGPASSFILE',
    'EVIDENCE_BUCKET','EMAIL_GATEWAY_ORIGIN','SCANNER_ORIGIN','PLATFORM_ORIGIN','ONBOARDING_ORIGIN','GOOGLE_APPLICATION_CREDENTIALS',
    'STRIPE_READ_KEY','STRIPE_SECRET_KEY','STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_PLATFORM_ACCOUNT','ENQUIRY_GATEWAY_SECRET']) {
    if (env[key]) throw Error('External connection settings are disabled in isolated mode (' + key + ').');
  }
  if (env.STRIPE_MODE && env.STRIPE_MODE !== 'test') throw Error('Isolated finance requires test mode.');
  if (env.OIDC_ISSUER && !['https://identity.proinspect.test','https://identity.example.test'].includes(env.OIDC_ISSUER))
    throw Error('Isolated identity requires the development provider.');
  if (env.ENQUIRY_ENABLED === 'true' || env.INDEXING_ENABLED === 'true') throw Error('Hosted capabilities are disabled in local mode.');
}
