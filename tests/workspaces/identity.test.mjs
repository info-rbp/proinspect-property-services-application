import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { fixtures } from './fixtures.mjs';
import { identityProvider, actorFor, destination } from '../../apps/workspaces/identity.mjs';

test('OIDC verifies the provider signature, browser binding, PKCE, nonce and one-time callback before creating a session', async (t) => {
  const { db } = await fixtures();
  t.after(() => db.end());
  const { publicKey, privateKey } = await generateKeyPair('RS256'),
    jwk = await exportJWK(publicKey);
  const origin = 'https://portal.example.test',
    issuer = 'https://id.example.test',
    sub = randomUUID(),
    clientId = 'sprint-client';
  let challenge, nonce;
  const provider = identityProvider(
    { issuer, clientId, clientSecret: 'local-test' },
    origin,
    async (input, options) => {
      const url = new URL(input);
      if (url.pathname.includes('.well-known'))
        return Response.json({
          issuer,
          authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token',
          jwks_uri: issuer + '/keys',
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
        });
      if (url.pathname === '/keys')
        return Response.json({ keys: [{ ...jwk, kid: 'test', alg: 'RS256', use: 'sig' }] });
      if (url.pathname === '/token') {
        const form = new URLSearchParams(options.body);
        assert.equal(
          createHash('sha256').update(form.get('code_verifier')).digest('base64url'),
          challenge,
        );
        const id_token = await new SignJWT({ name: 'Provider identity', nonce, amr: ['mfa'] })
          .setProtectedHeader({ alg: 'RS256', kid: 'test' })
          .setIssuer(issuer)
          .setAudience(clientId)
          .setSubject(sub)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(privateKey);
        return Response.json({ access_token: 'test', token_type: 'Bearer', id_token });
      }
      throw Error('Unexpected identity request');
    },
  );
  assert.equal(destination('//other.example.test'), '/account');
  const login = await provider.start(db, '/tenant/requests'),
    params = new URL(login.location).searchParams;
  challenge = params.get('code_challenge');
  nonce = params.get('nonce');
  assert.equal(params.get('code_challenge_method'), 'S256');
  const callback = new URL(origin + '/auth/callback');
  callback.searchParams.set('code', 'local-fixture-code');
  callback.searchParams.set('state', params.get('state'));
  const request = new Request(callback, { headers: { Cookie: login.cookie.split(';')[0] } });
  await assert.rejects(
    provider.finish(db, new Request(callback), callback),
    (e) => e.status === 400,
  );
  const out = await provider.finish(db, request, callback);
  assert.equal(out.location, '/tenant/requests');
  assert.match(out.cookies[0], /^__Host-pi_workspace=.*HttpOnly.*Secure/);
  const actor = await actorFor(
    db,
    new Request(origin, { headers: { Cookie: out.cookies[0].split(';')[0] } }),
    origin,
  );
  assert.equal(actor.label, 'Provider identity');
  assert.equal(actor.mfa, true);
  await assert.rejects(provider.finish(db, request, callback), (e) => e.status === 400);
});
