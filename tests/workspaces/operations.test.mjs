import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixtures, cfg } from './fixtures.mjs';
import { createWorkspaceHandler } from '../../apps/workspaces/handler.mjs';
import { one } from '../../apps/workspaces/db.mjs';
import { stepsFor } from '../../apps/onboarding/public/workflows.mjs';
import { Stripe } from 'stripe';
import { invoiceWebhook } from '../../apps/workspaces/stripe.mjs';
import { jobRepository } from '../../apps/workspaces/jobs.mjs';

const origin = 'http://127.0.0.1:8080';
async function setup(t, options = {}) {
  const f = await fixtures(),
    app = createWorkspaceHandler(cfg, origin, { db: f.db, ...options });
  t.after(() => app.close());
  async function request(path, user, fields, opts = {}) {
    const hdr = new Headers(user ? { Cookie: 'pi_workspace=' + user.token } : {});
    const method = opts.method ?? (fields ? 'POST' : 'GET');
    let body;
    if (fields) {
      hdr.set('Origin', opts.origin ?? origin);
      if (opts.json) {
        hdr.set('Content-Type', 'application/json');
        hdr.set('X-CSRF-Token', user.csrf);
        hdr.set('Idempotency-Key', opts.key ?? randomUUID());
        body = JSON.stringify(fields);
      } else {
        body = new URLSearchParams({ csrf: user?.csrf ?? '', nonce: randomUUID(), ...fields });
      }
    }
    return app.handle(new Request(origin + path, { method, headers: hdr, body }));
  }
  async function post(path, user, fields) {
    const r = await request(path, user, fields);
    assert.equal(r.status, 303, await r.clone().text());
    return r.headers.get('location');
  }
  return { ...f, request, post };
}
test('one case travels from tenant to scoped staff to a delegated client, with isolated conversations and a single decision', async (t) => {
  const f = await setup(t),
    { tenant, staff, client, outsider, limited } = f;
  const input = {
    tenancy: f.tenancy,
    category: 'Maintenance & repairs',
    subtype: 'Plumbing',
    context: 'Laundry',
    preference: 'Contact me first',
    priority: 'Urgent',
    urgentKind: 'Essential service unavailable',
    subject: 'Water leak',
    description: 'Tenant-only details',
    nonce: randomUUID(),
  };
  const [path, same] = await Promise.all([
    f.post('/tenant/requests', tenant, input),
    f.post('/tenant/requests', tenant, input),
  ]);
  assert.equal(path, same);
  const id = path.split('/').pop(),
    admin = '/admin/requests/' + id,
    c = '/client/requests/' + id;
  const revision = async () =>
    String((await one(f.db, 'SELECT revision FROM portal.requests WHERE id=$1', [id])).revision);
  assert.equal((await f.request(c, client)).status, 404);
  assert.equal((await f.request(admin, outsider)).status, 404);
  await f.post(admin + '/reply', staff, { audience: 'staff', message: 'Staff-only detail' });
  await f.post(admin + '/share', staff, { revision: await revision() });
  await f.post(admin + '/reply', staff, { audience: 'client', message: 'Client-visible update' });
  await f.post(admin + '/reply', staff, { audience: 'tenant', message: 'Tenant-visible update' });
  const ch = await (await f.request(c, client)).text(),
    th = await (await f.request(path, tenant)).text();
  assert.match(ch, /Client-visible update/);
  assert.doesNotMatch(ch, /Staff-only detail|Tenant-only details|Tenant-visible update/);
  assert.match(th, /Tenant-visible update/);
  assert.doesNotMatch(th, /Client-visible update|Staff-only detail/);
  assert.equal(
    (
      await f.request(admin + '/triage', limited, {
        revision: await revision(),
        status: 'In progress',
        priority: 'Urgent',
        team: 'Maintenance team',
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await f.request(
        c + '/reply',
        client,
        { message: 'wrong origin' },
        { origin: 'https://other.example' },
      )
    ).status,
    403,
  );
  assert.equal(
    (await f.request(c + '/reply', client, { message: 'old form', csrf: 'old' })).status,
    403,
  );
  await f.post(admin + '/quote', staff, {
    revision: await revision(),
    amount: '235.25',
    description: 'Replace tap',
    recipient: client.id,
  });
  const approval = await one(f.db, 'SELECT id FROM portal.approvals WHERE request_id=$1', [id]);
  const decision = {
    revision: await revision(),
    approval: approval.id,
    decision: 'Approved',
    nonce: randomUUID(),
  };
  await Promise.all([
    f.post(c + '/decision', client, decision),
    f.post(c + '/decision', client, decision),
  ]);
  assert.equal(
    (
      await one(f.db, 'SELECT COUNT(*)::int AS n FROM portal.work_orders WHERE approval_id=$1', [
        approval.id,
      ])
    ).n,
    1,
  );
  assert.equal(
    (
      await f.request(c + '/decision', client, {
        ...decision,
        nonce: randomUUID(),
        decision: 'Declined',
      })
    ).status,
    409,
  );
  await f.post(admin + '/document', staff, {
    revision: await revision(),
    title: 'Issued record',
    contents: 'Private issued contents',
    recipient: client.id,
  });
  const doc = await one(f.db, 'SELECT id FROM portal.documents WHERE request_id=$1', [id]);
  assert.equal(
    await (await f.request('/client/documents/' + doc.id, client)).text(),
    'Private issued contents',
  );
  assert.equal((await f.request('/tenant/documents/' + doc.id, tenant)).status, 404);
  await f.db.query('UPDATE portal.sessions SET mfa=false WHERE account_id=$1', [staff.id]);
  assert.equal((await f.request(admin, staff)).status, 404);
  await f.db.query("DELETE FROM portal.property_access WHERE role='client' AND account_id=$1", [
    client.id,
  ]);
  assert.equal((await f.request(c, client)).status, 404);
});
test('onboarding saves and resumes versioned responses, checks an independent reviewer and activates the verified property', async (t) => {
  const f = await setup(t),
    u = f.outsider,
    base = '/onboarding/applications';
  const edit = await f.post(base, u, { sector: 'residential' }),
    id = edit.split('/')[3],
    api = '/onboarding/api/applications/' + id;
  assert.equal((await f.request(api, f.tenant)).status, 404);
  let app = await (await f.request(api, u)).json();
  const answers = {
    role: 'owner',
    intent: 'register',
    authority: 'owner',
    customerName: 'Sample owner',
    contactEmail: 'sample@example.test',
    assetSource: 'new',
    assetName: 'Unit 1',
    address: '10 Sample Street',
    suburb: 'Perth',
    postcode: '6000',
    propertyType: 'house',
    occupancy: 'vacant',
    bedrooms: 2,
    bathrooms: 2,
    ensuites: 1,
    toilets: 2,
    parking: 1,
    furnishing: 'unfurnished',
    propertyCount: 1,
  };
  for (const step of stepsFor('residential', answers, true, []).filter((s) => s.id !== 'review')) {
    const values = Object.fromEntries(step.fields.map((v) => [v.id, answers[v.id] ?? null]));
    const res = await f.request(
      api + '/steps/' + step.id,
      u,
      { revision: app.revision, values },
      { json: true, method: 'PATCH' },
    );
    assert.equal(res.status, 200, await res.clone().text());
    app = await res.json();
  }
  const submitted = await f.request(
    api + '/commands/submit',
    u,
    { revision: app.revision },
    { json: true },
  );
  assert.equal(submitted.status, 200, await submitted.clone().text());
  const revision = async () =>
    String(
      (await one(f.db, 'SELECT revision FROM onboarding.applications WHERE id=$1', [id])).revision,
    );
  const admin = '/admin/applications/' + id;
  await f.post(admin + '/claim', f.reviewer, { revision: await revision() });
  await f.post(admin + '/question', f.reviewer, {
    question: 'Confirm unit number',
    revision: await revision(),
  });
  const question = await one(
    f.db,
    'SELECT id FROM onboarding.information_requests WHERE application_id=$1',
    [id],
  );
  await f.post(base + '/' + id + '/respond', u, {
    answer: 'Unit 1',
    question: question.id,
    revision: await revision(),
  });
  await f.post(admin + '/review', f.reviewer, {
    verified: 'yes',
    reason: 'Verified source record',
    revision: await revision(),
  });
  assert.equal(
    (
      await f.request(admin + '/complete', f.reviewer, {
        property: f.property,
        revision: await revision(),
      })
    ).status,
    409,
  );
  await f.post(admin + '/complete', f.staff, { property: f.property, revision: await revision() });
  assert.equal((await f.request('/client/properties/' + f.property, u)).status, 200);
  assert.equal((await (await f.request(api, u)).json()).status, 'activated');
});
test('invitations require a matching verified identity and are single use', async (t) => {
  const f = await setup(t);
  const issue = await f.request('/admin/properties/' + f.property + '/invite', f.staff, {
    role: 'tenant',
    email: f.outsider.verified_email,
    tenancy: f.tenancy,
  });
  assert.equal(issue.status, 200);
  const code = (await issue.text()).match(/<code>([\w-]+)<\/code>/)[1];
  assert.equal((await f.request('/onboarding/invitation', f.client, { code })).status, 404);
  assert.equal(await f.post('/onboarding/invitation', f.outsider, { code }), '/tenant');
  assert.equal((await f.request('/onboarding/invitation', f.outsider, { code })).status, 404);
  assert.equal((await f.request('/tenant/tenancies', f.outsider)).status, 200);
});
test('signed Stripe invoice events refresh only a bound invoice and deduplicate repeat delivery', async (t) => {
  const f = await setup(t),
    s = new Stripe('rk_test_fixture'),
    account = 'acct_Test',
    secret = 'whsec_fixture';
  const n = randomUUID().replaceAll('-', ''),
    id = 'in_' + n,
    ev = {
      id: 'evt_' + n,
      object: 'event',
      type: 'invoice.paid',
      livemode: false,
      data: { object: { id } },
    };
  const body = JSON.stringify(ev),
    sig = s.webhooks.generateTestHeaderString({ payload: body, secret });
  let reads = 0;
  const webhook = invoiceWebhook(
    f.db,
    {
      STRIPE_READ_KEY: 'rk_test_fixture',
      STRIPE_WEBHOOK_SECRET: secret,
      STRIPE_MODE: 'test',
      STRIPE_PLATFORM_ACCOUNT: account,
    },
    {
      webhooks: s.webhooks,
      invoices: {
        retrieve: async () => {
          reads++;
          return {
            id,
            livemode: false,
            customer: 'cus_Test',
            currency: 'aud',
            number: 'INV-' + n,
            total: 12101,
            status: 'paid',
            created: 1700000000,
          };
        },
      },
    },
  );
  await assert.rejects(webhook(Buffer.from(body), 'wrong'), (e) => e.status === 400);
  await assert.rejects(webhook(Buffer.from(body), sig), (e) => e.status === 503);
  await f.db.query(
    'INSERT INTO portal.stripe_invoice_bindings(mode,account_ref,invoice_ref,customer_ref,property_id,recipient) VALUES($1,$2,$3,$4,$5,$6)',
    ['test', account, id, 'cus_Test', f.property, f.client.id],
  );
  await Promise.all([webhook(Buffer.from(body), sig), webhook(Buffer.from(body), sig)]);
  assert.equal(reads, 1);
  const html = await (await f.request('/client/approvals', f.client)).text();
  assert.match(html, /121\.01/);
  assert.match(html, /Paid/);
});
