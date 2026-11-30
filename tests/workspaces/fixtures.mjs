import { localDatabase, validateIsolation } from '../../apps/workspaces/isolation.mjs';
import { randomUUID } from 'node:crypto';
import { connect, secret, digest, one } from '../../apps/workspaces/db.mjs';

export async function fixtures() {
  validateIsolation({...process.env,APP_ENV:'local'});
  const url = localDatabase(process.env.WORKSPACE_TEST_DATABASE_URL);
  const db = connect(url.href),
    run = randomUUID();
  async function person(label, mfa = false) {
    const id = randomUUID(),
      csrf = secret(),
      token = secret(),
      email = id + '@example.test';
    await db.query(
      'INSERT INTO portal.accounts(id,issuer,subject,label,verified_email) VALUES($1,$2,$3,$4,$5)',
      [id, 'https://identity.example.test', id, label, email],
    );
    await db.query("INSERT INTO portal.sessions VALUES($1,$2,$3,$4,now()+interval '1 hour')", [
      digest(token),
      id,
      csrf,
      mfa,
    ]);
    return { id, label, token, csrf, mfa, verified_email: email };
  }
  const [tenant, client, staff, outsider, reviewer, limited] = await Promise.all([
    person('Resident'),
    person('Property manager'),
    person('Coordinator', true),
    person('Separate client'),
    person('Intake reviewer', true),
    person('Scoped support', true),
  ]);
  const property = await one(
    db,
    "INSERT INTO portal.properties(label,address,sector) VALUES($1,'10 Sample Street','residential') RETURNING id",
    ['Example home ' + run.slice(0, 8)],
  );
  const tenancy = await one(
    db,
    "INSERT INTO portal.tenancies(property_id,label) VALUES($1,'Fixed term') RETURNING id",
    [property.id],
  );
  await db.query('INSERT INTO portal.tenancy_members VALUES($1,$2,true)', [tenancy.id, tenant.id]);
  await db.query(
    `INSERT INTO portal.property_access(account_id,property_id,role,can_manage,can_approve,approval_limit_cents,can_finance,can_schedule,can_issue,can_invite)
    VALUES($1,$3,'client',true,true,30000,true,false,false,false),($2,$3,'admin',true,false,0,true,true,true,true),($4,$3,'admin',false,false,0,false,false,false,false)`,
    [client.id, staff.id, property.id, limited.id],
  );
  await db.query('INSERT INTO portal.intake_staff VALUES($1,false,true),($2,true,false)', [
    staff.id,
    reviewer.id,
  ]);
  return {
    db,
    tenant,
    client,
    staff,
    outsider,
    reviewer,
    limited,
    property: property.id,
    tenancy: tenancy.id,
  };
}
export const cfg = {
  PORTAL_DATABASE_URL: process.env.WORKSPACE_TEST_DATABASE_URL,
  OIDC_ISSUER: 'https://identity.example.test',
  OIDC_CLIENT_ID: 'test',
  OIDC_CLIENT_SECRET: 'test',
};
