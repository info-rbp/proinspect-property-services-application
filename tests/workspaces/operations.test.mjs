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
  return { ...f, request, post, handle: app.handle };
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
test('onboarding quotes use a published catalogue and immutable terms, with independent issue and no assumed payment', async (t) => {
  const f = await setup(t),
    u = f.outsider,
    id = randomUUID(),
    terms = 'v-' + id;
  await f.db.query(
    "INSERT INTO portal.agreement_versions VALUES($1,'Service terms','Synthetic test terms')",
    [terms],
  );
  const item = await one(
    f.db,
    `INSERT INTO portal.quote_catalogue(version,sector,service_code,title,unit_ex_gst_cents,unit_gst_cents,terms_version,active)
    VALUES($1,'residential','routine-inspection','Test inspection',12300,1230,$1,true) RETURNING id`,
    [terms],
  );
  await f.db.query(
    `INSERT INTO onboarding.applications(id,applicant_subject,sector,workflow_id,workflow_version,status,assignee_subject,authority_verified,evidence_verified)
    VALUES($1,$2,'residential','residential','2.0.0','under_assessment',$3,true,true)`,
    [id, u.id, f.reviewer.id],
  );
  const staff = '/admin/applications/' + id,
    customer = '/onboarding/applications/' + id;
  const rev = async () =>
    String(
      (await one(f.db, 'SELECT revision FROM onboarding.applications WHERE id=$1', [id])).revision,
    );
  await f.post(staff + '/draft-proposal', f.reviewer, {
    revision: await rev(),
    item: item.id,
    quantity: '2',
    scope: 'Two synthetic inspections',
  });
  const p = await one(f.db, 'SELECT * FROM onboarding.proposals WHERE application_id=$1', [id]);
  const fields = { proposal: p.id, hash: p.content_hash, revision: await rev() };
  assert.doesNotMatch(await (await f.request(customer, u)).text(), /Two synthetic inspections/);
  assert.equal((await f.request(staff + '/issue-proposal', f.reviewer, fields)).status, 404);
  await f.post(staff + '/issue-proposal', f.staff, fields);
  const html = await (await f.request(customer, u)).text();
  assert.match(html, /270\.60/);
  assert.match(html, /Synthetic test terms/);
  const acceptance = { ...fields, revision: await rev(), accept: 'yes', nonce: randomUUID() };
  await Promise.all([
    f.post(customer + '/accept-proposal', u, acceptance),
    f.post(customer + '/accept-proposal', u, acceptance),
  ]);
  const payment = await one(
    f.db,
    'SELECT * FROM onboarding.payment_requirements WHERE application_id=$1',
    [id],
  );
  assert.equal(payment.status, 'pending');
  assert.equal(Number(payment.amount_cents), 27060);
  assert.equal(payment.authoritative_payment_ref, null);
  assert.equal(
    (
      await one(
        f.db,
        'SELECT COUNT(*)::int AS n FROM onboarding.agreement_receipts WHERE application_id=$1',
        [id],
      )
    ).n,
    1,
  );
});
test('a verified source property is unique and notices are delivered only to the assigned tenancy', async (t) => {
  const f = await setup(t),
    data = {
      reference: randomUUID(),
      label: 'New asset',
      address: '12 Example Street',
      sector: 'residential',
    };
  assert.equal((await f.request('/admin/properties', f.staff, data)).status, 404);
  await f.db.query('UPDATE portal.intake_staff SET can_register=true WHERE account_id=$1', [
    f.staff.id,
  ]);
  const location = await f.post('/admin/properties', f.staff, data);
  assert.equal((await f.request(location, f.staff)).status, 200);
  assert.equal((await f.request('/admin/properties', f.staff, data)).status, 409);
  await f.post('/admin/properties/' + f.property + '/notice', f.staff, {
    tenancy: f.tenancy,
    title: 'Building access',
    body: 'Testing garage access on Tuesday',
  });
  assert.match(
    await (await f.request('/tenant/tenancies', f.tenant)).text(),
    /Testing garage access/,
  );
  assert.doesNotMatch(
    await (await f.request('/client/tenancies', f.client)).text(),
    /Testing garage access/,
  );
});
test('evidence remains private until a leased job records the matching clean scan', async (t) => {
  const bytes = Buffer.from('%PDF-1.4 synthetic file');
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const storage = {
    put: async ({ ticketId, attachmentId, mime }) => ({
      bucket: 'example-evidence',
      object: 'tenant-evidence/' + ticketId + '/' + attachmentId,
      generation: '3',
      size: bytes.length,
      sha256: hash,
      mime,
    }),
    read: async () => bytes,
  };
  const f = await setup(t, { storage });
  const casePath = await f.post('/client/requests', f.client, {
      property: f.property,
      subject: 'Evidence test',
      description: 'Test evidence',
    }),
    id = casePath.split('/').pop();
  const form = new FormData();
  form.set('csrf', f.client.csrf);
  form.set('nonce', randomUUID());
  form.set('file', new File([bytes], 'finding.pdf', { type: 'application/pdf' }));
  const upload = await f.handle(
    new Request(origin + casePath + '/attachments', {
      method: 'POST',
      headers: { Cookie: 'pi_workspace=' + f.client.token, Origin: origin },
      body: form,
    }),
  );
  assert.equal(upload.status, 303, await upload.clone().text());
  const a = await one(f.db, 'SELECT id FROM portal.attachments WHERE request_id=$1', [id]),
    download = casePath + '/files/' + a.id;
  assert.equal((await f.request(download, f.client)).status, 404);
  const store = jobRepository(f.db, ['scan']),
    {
      jobs: [job],
    } = await store('/lease', {});
  assert.equal(job.attachmentId, a.id);
  const result = {
    kind: 'scan',
    attachmentId: a.id,
    generation: '3',
    sha256: hash,
    verdict: 'clean',
    scanId: 'test',
  };
  await assert.rejects(
    store('/complete', { id: job.id, lease: job.lease, result: { ...result, generation: '2' } }),
  );
  await store('/complete', { id: job.id, lease: job.lease, result });
  assert.equal(await (await f.request(download, f.client)).text(), bytes.toString());
  assert.equal((await f.request(download, f.outsider)).status, 404);
});
