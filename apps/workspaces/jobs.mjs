import { validateIsolation } from './isolation.mjs';
import { pathToFileURL } from 'node:url';
import { connect, one, transaction } from './db.mjs';
import { createJobProcessor } from '../tenant-portal/integrations.mjs';

// The runner and the web process use the same schema and the same container image.
export function jobRepository(pool, kinds) {
  return (path, body) =>
    transaction(pool, async (db) => {
      if (path.endsWith('/lease')) {
        await db.query(
          "UPDATE portal.outbox SET state='dead_letter',lease=NULL,lease_until=NULL WHERE state='leased' AND lease_until<=now() AND attempts>=10",
        );
        const job = await one(
          db,
          `WITH candidate AS (SELECT id FROM portal.outbox WHERE kind=ANY($1::text[]) AND attempts<10 AND
        ((state='pending' AND available_at<=now()) OR (state='leased' AND lease_until<=now()))
        ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
        UPDATE portal.outbox q SET state='leased',lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=attempts+1
        FROM candidate WHERE q.id=candidate.id RETURNING q.*`,
          [kinds],
        );
        if (!job) return { jobs: [] };
        const item = { id: job.id, lease: job.lease, attempt: job.attempts, kind: job.kind };
        if (job.kind === 'scan') {
          const file = await one(
            db,
            "SELECT object_ref FROM portal.attachments WHERE id=$1 AND request_id=$2 AND state='quarantined'",
            [job.attachment_id, job.request_id],
          );
          if (!file) {
            await db.query("UPDATE portal.outbox SET state='dead_letter',lease=NULL,lease_until=NULL,result=$2 WHERE id=$1",[job.id,{reason:'quarantine_reference_unavailable'}]);
            return {jobs:[]};
          }
          return {
            jobs: [{ ...item, evidence: file.object_ref, attachmentId: job.attachment_id }],
          };
        }
        const user = await one(
          db,
          'SELECT id,verified_email FROM portal.accounts WHERE id=$1 AND enabled',
          [job.recipient],
        );
        let workspace = null;
        if (user && job.request_id) {
          const scope = await one(
            db,
            `SELECT CASE
          WHEN r.source='tenant' AND r.owner_id=$2 AND EXISTS(SELECT 1 FROM portal.tenancy_members WHERE account_id=$2 AND tenancy_id=r.tenancy_id AND active) THEN 'tenant'
          WHEN NOT r.sensitive AND (r.shared_client OR r.owner_id=$2) AND EXISTS(SELECT 1 FROM portal.property_access WHERE account_id=$2 AND property_id=r.property_id AND role='client') THEN 'client'
          WHEN EXISTS(SELECT 1 FROM portal.property_access WHERE account_id=$2 AND property_id=r.property_id AND role='admin' AND (NOT r.sensitive OR can_sensitive)) THEN 'admin'
          END AS role FROM portal.requests r WHERE r.id=$1`,
            [job.request_id, user.id],
          );
          workspace = scope?.role;
        }
        if (!user?.verified_email || (job.request_id && !workspace)) {
          await db.query("UPDATE portal.outbox SET state='dead_letter',lease=NULL,lease_until=NULL WHERE id=$1", [
            job.id,
          ]);
          return { jobs: [] };
        }
        return {
          jobs: [
            {
              ...item,
              to: user.verified_email,
              recipientVerified: true,
              event: job.event,
              ticketId: job.request_id,
              workspace,
            },
          ],
        };
      }
      const j = await one(
        db,
        "SELECT * FROM portal.outbox WHERE id=$1 AND lease=$2 AND state='leased' AND lease_until>now() FOR UPDATE",
        [body.id, body.lease],
      );
      if (!j) throw Error('Job lease expired');
      if (path.endsWith('/retry')) {
        if(typeof body.dead!=='boolean'||!Number.isInteger(body.retryAfterSeconds)||body.retryAfterSeconds<0||body.retryAfterSeconds>3600)throw Error('Invalid job retry');
        await db.query(
          "UPDATE portal.outbox SET state=$2,available_at=now()+$3*interval '1 second',lease=NULL,lease_until=NULL WHERE id=$1",
          [j.id, body.dead ? 'dead_letter' : 'pending', body.retryAfterSeconds],
        );
        return {};
      }
      const result = body.result;
      if (!path.endsWith('/complete') || result?.kind !== j.kind) throw Error('Invalid completion');
      if (j.kind === 'scan') {
        if (
          j.attachment_id !== result.attachmentId ||
          !['clean', 'infected'].includes(result.verdict)
        )
          throw Error('Mismatched scan');
        const updated = await db.query(
          `UPDATE portal.attachments SET state=$2 WHERE id=$1 AND state='quarantined'
        AND object_ref->>'sha256'=$3 AND object_ref->>'generation'=$4`,
          [
            j.attachment_id,
            result.verdict === 'clean' ? 'released' : 'rejected',
            result.sha256,
            result.generation,
          ],
        );
        if (updated.rowCount !== 1) throw Error('Evidence generation changed');
      }
      await db.query(
        "UPDATE portal.outbox SET state='delivered',lease=NULL,lease_until=NULL,result=$2 WHERE id=$1",
        [j.id, result],
      );
      return {};
    });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  validateIsolation(process.env);
  const e = process.env,
    kinds = [
      ...(e.SCANNER_ORIGIN && e.EVIDENCE_BUCKET ? ['scan'] : []),
      ...(e.EMAIL_GATEWAY_ORIGIN ? ['email'] : []),
    ];
  if (!e.PORTAL_DATABASE_URL || !kinds.length)
    throw Error('Configure the database and a scan or email provider.');
  const db = connect(e.PORTAL_DATABASE_URL);
  try {
    const run = createJobProcessor({
      jobRepository: jobRepository(db, kinds),
      tenantOrigin: e.APP_ORIGIN,
      emailOrigin: e.EMAIL_GATEWAY_ORIGIN,
      scannerOrigin: e.SCANNER_ORIGIN,
      bucket: e.EVIDENCE_BUCKET,
    });
    for (let i = 0; i < 25; i++) if (!(await run()).processed) break;
  } finally {
    await db.end();
  }
}
