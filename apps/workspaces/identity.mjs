import { SERVICE_INTERESTS } from '../onboarding/public/workflows.mjs';
import * as oidc from 'openid-client';
import { digest, secret, fail, one, transaction } from './db.mjs';

export function readIdentity(env) {
  const inputs = [
    env.PORTAL_DATABASE_URL,
    env.OIDC_ISSUER,
    env.OIDC_CLIENT_ID,
    env.OIDC_CLIENT_SECRET,
  ];
  if (!inputs.some(Boolean)) return null;
  if (!inputs.every(Boolean))
    throw Error('Set the workspace database and all three OIDC settings together.');
  const issuer = new URL(env.OIDC_ISSUER);
  if (
    issuer.protocol !== 'https:' ||
    issuer.username ||
    issuer.password ||
    issuer.hash ||
    issuer.search
  )
    throw Error('Invalid OIDC issuer');
  return {
    database: inputs[0],
    issuer: issuer.href,
    clientId: inputs[2],
    clientSecret: inputs[3],
    mfaAcr: env.OIDC_MFA_ACR || '',
  };
}
const cookieName = (origin, key) => (origin.startsWith('https:') ? '__Host-' : '') + 'pi_' + key;
export function cookieValue(request, origin, key) {
  const name = cookieName(origin, key) + '=';
  return (
    (request.headers.get('cookie') ?? '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(name))
      ?.slice(name.length) ?? ''
  );
}
export function cookie(origin, key, value, age) {
  return (
    cookieName(origin, key) +
    '=' +
    value +
    '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    age +
    (origin.startsWith('https:') ? '; Secure' : '')
  );
}
export function destination(input) {
  if (typeof input !== 'string' || input.length > 512) return '/account';
  const [path, query] = input.split('?');
  if (!/^\/(?:account|client|tenant|admin|onboarding)(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(path))
    return '/account';
  const sector = path.match(/^\/onboarding\/([a-z-]+)$/)?.[1],
    interest = new URLSearchParams(query).get('service');
  if (
    sector &&
    Object.hasOwn(SERVICE_INTERESTS, sector) &&
    Object.hasOwn(SERVICE_INTERESTS[sector], interest)
  )
    return path + '?service=' + encodeURIComponent(interest);
  return path;
}
export async function actorFor(db, request, origin) {
  const token = cookieValue(request, origin, 'workspace');
  if (!/^[\w-]{43}$/.test(token)) return null;
  return (
    (await one(
      db,
      `SELECT a.id,a.label,a.verified_email,s.csrf,s.mfa FROM portal.sessions s JOIN portal.accounts a ON a.id=s.account_id
    WHERE s.token_hash=$1 AND s.expires>now() AND a.enabled`,
      [digest(token)],
    )) ?? null
  );
}
export function identityProvider(settings, origin, fetcher) {
  let config;
  const provider = () =>
    (config ??= oidc
      .discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret, undefined, {
        execute: [oidc.enableNonRepudiationChecks],
        timeout: 8,
        ...(fetcher ? { [oidc.customFetch]: fetcher } : {}),
      })
      .catch((e) => {
        config = undefined;
        throw e;
      }));
  return {
    async start(db, returnTo) {
      const client = await provider(),
        verifier = oidc.randomPKCECodeVerifier(),
        nonce = oidc.randomNonce(),
        state = oidc.randomState(),
        browser = secret();
      const query = {
        scope: 'openid profile email',
        redirect_uri: origin + '/auth/callback',
        response_type: 'code',
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
      };
      if (settings.mfaAcr) query.acr_values = settings.mfaAcr;
      await db.query('DELETE FROM portal.logins WHERE expires<=now()');
      await db.query(
        "INSERT INTO portal.logins VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes')",
        [digest(state), digest(browser), nonce, verifier, destination(returnTo)],
      );
      return {
        location: oidc.buildAuthorizationUrl(client, query).href,
        cookie: cookie(origin, 'login', browser, 600),
      };
    },
    async finish(pool, request, url) {
      const state = url.searchParams.get('state'),
        browser = cookieValue(request, origin, 'login');
      if (!state || !browser) fail(400, 'Sign-in expired. Start again.');
      const login = await one(
        pool,
        'DELETE FROM portal.logins WHERE state_hash=$1 AND browser_hash=$2 AND expires>now() RETURNING *',
        [digest(state), digest(browser)],
      );
      if (!login) fail(400, 'Sign-in expired. Start again.');
      const client = await provider();
      let claims;
      try {
        const result = await oidc.authorizationCodeGrant(client, url, {
          pkceCodeVerifier: login.verifier,
          expectedState: state,
          expectedNonce: login.nonce,
          idTokenExpected: true,
        });
        claims = result.claims();
      } catch {
        fail(401, 'Sign-in could not be verified. Start again.');
      }
      if (!claims?.sub) fail(401, 'Sign-in could not be verified.');
      const email =
        claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null;
      const mfa =
        (Array.isArray(claims.amr) && claims.amr.includes('mfa')) ||
        Boolean(settings.mfaAcr && claims.acr === settings.mfaAcr);
      const token = secret();
      await transaction(pool, async (db) => {
        const u = await one(
          db,
          `INSERT INTO portal.accounts(issuer,subject,label,verified_email) VALUES($1,$2,$3,$4)
          ON CONFLICT(issuer,subject) DO UPDATE SET label=excluded.label,verified_email=excluded.verified_email RETURNING id,enabled`,
          [
            claims.iss,
            claims.sub,
            String(claims.name || email || 'ProInspect account').slice(0, 140),
            email,
          ],
        );
        if (!u.enabled) fail(403, 'Account access is unavailable.');
        await db.query("INSERT INTO portal.audit(actor,event,record_id) VALUES($1,'signed_in',$1)",[u.id]);
        await db.query('DELETE FROM portal.sessions WHERE expires<=now() OR token_hash=$1', [
          digest(cookieValue(request, origin, 'workspace')),
        ]);
        await db.query("INSERT INTO portal.sessions VALUES($1,$2,$3,$4,now()+interval '8 hours')", [
          digest(token),
          u.id,
          secret(),
          mfa,
        ]);
      });
      return {
        location: login.destination,
        cookies: [cookie(origin, 'workspace', token, 28800), cookie(origin, 'login', '', 0)],
      };
    },
  };
}
