import { rows, one, missing } from './db.mjs';

export async function rolesFor(db, actor) {
  const roles = await rows(
    db,
    `SELECT DISTINCT role FROM portal.property_access WHERE account_id=$1 AND (role<>'admin' OR $2)
    UNION SELECT 'tenant' FROM portal.tenancy_members m JOIN portal.tenancies t ON t.id=m.tenancy_id WHERE m.account_id=$1 AND m.active AND (t.starts IS NULL OR t.starts<=CURRENT_DATE)
    UNION SELECT 'admin' FROM foundation.access_administrators WHERE account_id=$1 AND $2
    UNION SELECT 'admin' FROM portal.intake_staff WHERE account_id=$1 AND $2 AND (can_assess OR can_approve OR can_register)`,
    [actor.id, actor.mfa],
  );
  return roles.map((r) => r.role);
}
export async function propertiesFor(db, actor, role) {
  if (role === 'tenant')
    return rows(
      db,
      `SELECT p.*, t.id AS tenancy_id,t.label AS agreement_type,t.starts::text,t.ends::text,(t.active AND (t.ends IS NULL OR t.ends>=CURRENT_DATE)) AS tenancy_active
    FROM portal.tenancy_members m JOIN portal.tenancies t ON t.id=m.tenancy_id JOIN portal.properties p ON p.id=t.property_id
    WHERE m.account_id=$1 AND m.active AND (t.starts IS NULL OR t.starts<=CURRENT_DATE) ORDER BY p.label,t.starts`,
      [actor.id],
    );
  if (!['client', 'admin'].includes(role) || (role === 'admin' && !actor.mfa)) return [];
  return rows(
    db,
    `SELECT p.*,g.can_manage,g.can_approve,g.approval_limit_cents,g.can_issue,g.can_schedule,g.can_invite,g.can_finance,g.can_sensitive
    FROM portal.property_access g JOIN portal.properties p ON p.id=g.property_id WHERE g.account_id=$1 AND g.role=$2 ORDER BY p.label,p.id`,
    [actor.id, role],
  );
}
export async function tickets(
  db,
  actor,
  role,
  {
    id = null,
    property = null,
    lock = false,
    search = '',
    status = '',
    kind = '',
    limit = null,
    offset = 0,
  } = {},
) {
  if (!['client', 'tenant', 'admin'].includes(role) || (role === 'admin' && !actor.mfa)) return [];
  return rows(
    db,
    `SELECT r.*,p.label AS property,'PI-'||r.number AS ref,
      COALESCE(g.can_manage,false) AS can_manage, COALESCE(g.can_schedule,false) AS can_schedule,
      COALESCE(g.can_issue,false) AS can_issue,COALESCE(g.can_finance,false) AS can_finance,(t.active AND (t.ends IS NULL OR t.ends>=CURRENT_DATE)) AS tenancy_active
    FROM portal.requests r JOIN portal.properties p ON p.id=r.property_id
    LEFT JOIN portal.property_access g ON g.property_id=p.id AND g.account_id=$1 AND g.role=$2
    LEFT JOIN portal.tenancies t ON t.id=r.tenancy_id LEFT JOIN portal.tenancy_members m ON m.tenancy_id=t.id AND m.account_id=$1
    WHERE (($2='tenant' AND r.source='tenant' AND r.owner_id=$1 AND m.active AND (t.starts IS NULL OR t.starts<=CURRENT_DATE))
      OR ($2='client' AND g.account_id IS NOT NULL AND (r.owner_id=$1 OR r.shared_client) AND NOT r.sensitive)
      OR ($2='admin' AND g.account_id IS NOT NULL AND (NOT r.sensitive OR g.can_sensitive)))
    AND ($3::uuid IS NULL OR r.id=$3) AND ($4::uuid IS NULL OR p.id=$4)
    AND ($5='' OR position(lower($5) in lower(r.subject||' '||p.label||' PI-'||r.number))>0)
    AND ($6='' OR r.status=$6) AND ($7='' OR r.kind=$7)
    ORDER BY (r.priority='Urgent' AND r.status NOT IN ('Resolved','Closed')) DESC,r.updated DESC,r.id
    LIMIT $8 OFFSET $9 ${lock ? 'FOR UPDATE OF r' : ''}`,
    [actor.id, role, id, property, search, status, kind, limit, offset],
  );
}
export async function ticket(db, user, role, id, lock = false) {
  return (await tickets(db, user, role, { id, lock }))[0] ?? missing();
}
export async function approvals(db, user, role, requestId = null) {
  if (!['admin', 'client'].includes(role) || (role === 'admin' && !user.mfa)) return [];
  return rows(
    db,
    `SELECT a.*,p.label AS property,'PI-'||r.number AS ref,g.can_approve,g.approval_limit_cents,w.id AS work_id,w.status AS work_status
    FROM portal.approvals a JOIN portal.properties p ON p.id=a.property_id JOIN portal.requests r ON r.id=a.request_id
    JOIN portal.property_access g ON g.property_id=a.property_id AND g.account_id=$1 AND g.role=$2
    LEFT JOIN portal.work_orders w ON w.approval_id=a.id
    WHERE ($3::uuid IS NULL OR r.id=$3) AND (($2='admin' AND (NOT r.sensitive OR g.can_sensitive))
      OR ($2='client' AND a.recipient=$1 AND (r.owner_id=$1 OR r.shared_client) AND NOT r.sensitive))
    ORDER BY (a.status='Pending') DESC,r.number DESC`,
    [user.id, role, requestId],
  );
}
export async function intakeRole(db, user) {
  if (!user.mfa) return {};
  return (
    (await one(
      db,
      'SELECT can_assess,can_approve,can_register FROM portal.intake_staff WHERE account_id=$1',
      [user.id],
    )) ?? {}
  );
}
