import { createHmac } from 'node:crypto';
import { field, choice } from '../tenant-portal/domain.mjs';
import { digest, one, rows, fail, missing, uuid, audit } from './db.mjs';

export const invitationCode = (csrf, id) =>
  createHmac('sha256', csrf)
    .update('proinspect-invite:' + id)
    .digest('base64url');
export const propertyTenancies = (db, id) =>
  rows(
    db,
    'SELECT id,label FROM portal.tenancies WHERE property_id=$1 AND active AND (starts IS NULL OR starts<=CURRENT_DATE) AND (ends IS NULL OR ends>=CURRENT_DATE) ORDER BY label,id',
    [id],
  );
export async function registerProperty(db, u, data) {
  if (
    !u.mfa ||
    !(await one(
      db,
      'SELECT account_id FROM portal.intake_staff WHERE account_id=$1 AND can_register FOR SHARE',
      [u.id],
    ))
  )
    missing();
  const reference = field(
    data.get('reference'),
    'Authoritative property reference',
    120,
  ).toLowerCase();
  const property = await one(
    db,
    `INSERT INTO portal.properties(canonical_ref,label,address,sector) VALUES($1,$2,$3,$4)
    ON CONFLICT(canonical_ref) DO NOTHING RETURNING id`,
    [
      reference,
      field(data.get('label'), 'Property name', 150),
      field(data.get('address'), 'Address', 250),
      choice(
        data.get('sector'),
        ['residential', 'commercial', 'co-living', 'co-working', 'construction'],
        'sector',
      ),
    ],
  );
  if (!property)
    fail(409, 'This reference already has a property record. Review its existing access.');
  await db.query(
    "INSERT INTO portal.property_access(account_id,property_id,role,can_manage,can_invite) VALUES($1,$2,'admin',true,true)",
    [u.id, property.id],
  );
  await audit(db, u.id, 'verified_property_registered', property.id);
  return '/admin/properties/' + property.id;
}
export async function manageProperty(db, u, id, action, data) {
  if (!u.mfa) missing();
  const g =
    (await one(
      db,
      "SELECT * FROM portal.property_access WHERE role='admin' AND account_id=$1 AND property_id=$2 FOR SHARE",
      [u.id, id],
    )) ?? missing();
  if (action === 'contacts' && g.can_manage) {
    const ref = field(data.get('reference'), 'Verification reference', 150);
    await db.query(
      'UPDATE portal.properties SET contact_channel=$2,after_hours=$3,verified_at=now() WHERE id=$1',
      [
        id,
        field(data.get('channel'), 'Contact', 300),
        field(data.get('after_hours'), 'After hours', 300),
      ],
    );
    await audit(db, u.id, 'contacts_verified: ' + ref, id);
    return '/admin/properties/' + id;
  }
  if (action === 'notice' && g.can_manage) {
    const tenancy = data.get('tenancy');
    if (!(await propertyTenancies(db, id)).some((t) => t.id === tenancy)) missing();
    const notice = await one(
      db,
      'INSERT INTO portal.notices(tenancy_id,issued_by,title,body) VALUES($1,$2,$3,$4) RETURNING id',
      [
        tenancy,
        u.id,
        field(data.get('title'), 'Title', 150),
        field(data.get('body'), 'Notice', 2000),
      ],
    );
    await db.query(
      "INSERT INTO portal.outbox(kind,event,recipient) SELECT 'email','property_notice',account_id FROM portal.tenancy_members WHERE tenancy_id=$1 AND active",
      [tenancy],
    );
    await audit(db, u.id, 'tenancy_notice_issued', notice.id);
    return '/admin/properties/' + id;
  }
  if (!g.can_invite) missing();
  if (action === 'tenancy') {
    await db.query('INSERT INTO portal.tenancies(property_id,label) VALUES($1,$2)', [
      id,
      field(data.get('label'), 'Tenancy description', 150),
    ]);
    await audit(db, u.id, 'tenancy_recorded', id);
    return '/admin/properties/' + id;
  }
  if (action !== 'invite') missing();
  const role = choice(data.get('role'), ['tenant', 'client'], 'workspace'),
    email = field(data.get('email'), 'Verified recipient email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid recipient email.');
  const tenancy = role === 'tenant' ? data.get('tenancy') : null;
  if (
    role === 'tenant' &&
    (!uuid(tenancy) || !(await propertyTenancies(db, id)).some((t) => t.id === tenancy))
  )
    missing();
  // Serialize reissues for this property, so only the most recent unused code is valid.
  await db.query('SELECT id FROM portal.properties WHERE id=$1 FOR UPDATE', [id]);
  await db.query(
    'UPDATE portal.invitations SET revoked=true WHERE property_id=$1 AND email=$2 AND role=$3 AND tenancy_id IS NOT DISTINCT FROM $4 AND consumed_by IS NULL',
    [id, email, role, tenancy],
  );
  const inv = data.get('nonce');
  await db.query(
    "INSERT INTO portal.invitations(id,token_hash,email,property_id,tenancy_id,role,issuer,expires) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '2 days')",
    [inv, digest(invitationCode(u.csrf, inv)), email, id, tenancy, role, u.id],
  );
  await audit(db, u.id, 'invitation_issued', inv);
  return { invitation: inv };
}
export async function redeem(db, u, form) {
  const code = form.get('code');
  if (!/^[\w-]{43}$/.test(code ?? '') || !u.verified_email) missing();
  const inv =
    (await one(
      db,
      `SELECT i.* FROM portal.invitations i JOIN portal.property_access g ON g.account_id=i.issuer AND g.property_id=i.property_id AND g.role='admin' AND g.can_invite JOIN portal.accounts issuer ON issuer.id=i.issuer AND issuer.enabled
    WHERE i.token_hash=$1 AND i.email=$2 AND i.expires>now() AND NOT i.revoked AND i.consumed_by IS NULL FOR UPDATE OF i`,
      [digest(code), u.verified_email.toLowerCase()],
    )) ?? missing();
  if (inv.role === 'tenant') {
    if (
      !(await one(db, 'SELECT id FROM portal.tenancies WHERE id=$1 AND active AND (starts IS NULL OR starts<=CURRENT_DATE) AND (ends IS NULL OR ends>=CURRENT_DATE) FOR SHARE', [
        inv.tenancy_id,
      ]))
    )
      missing();
    await db.query(
      'INSERT INTO portal.tenancy_members(tenancy_id,account_id) VALUES($1,$2) ON CONFLICT(tenancy_id,account_id) DO UPDATE SET active=true',
      [inv.tenancy_id, u.id],
    );
  } else
    await db.query(
      "INSERT INTO portal.property_access(account_id,property_id,role,can_manage) VALUES($1,$2,'client',true) ON CONFLICT DO NOTHING",
      [u.id, inv.property_id],
    );
  await db.query('UPDATE portal.invitations SET consumed_by=$2 WHERE id=$1', [inv.id, u.id]);
  await audit(db, u.id, 'invitation_redeemed', inv.id);
  return '/' + inv.role;
}
