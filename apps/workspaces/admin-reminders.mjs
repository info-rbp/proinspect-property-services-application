import { transaction } from './db.mjs';
// Only called by the isolated foundation launcher after its database marker has been verified.
export async function enqueueOperationalReminders(pool){
 return transaction(pool,async db=>{
  // Lock serialization is shared across manual and watch runners. One delivery per target timestamp and recipient.
  await db.query('SELECT pg_advisory_xact_lock(310202)');
  const result=await db.query(\`SELECT r.id,r.property_id,r.sensitive,c.assignee,c.followup_at,c.response_due,c.first_response_at
   FROM foundation.ticket_controls c JOIN portal.requests r ON r.id=c.request_id
   WHERE r.status NOT IN ('Resolved','Closed') AND (c.followup_at<=now() OR (c.response_due<=now() AND c.first_response_at IS NULL))
   ORDER BY r.id FOR UPDATE OF r,c\`);
  let queued=0;
  for(const r of result.rows){
   const eligible=(await db.query("SELECT a.id FROM portal.property_access g JOIN portal.accounts a ON a.id=g.account_id WHERE g.property_id=$1 AND g.role='admin' AND g.can_manage AND a.enabled AND (NOT $2 OR g.can_sensitive) AND lower(a.verified_email) LIKE '%@example.test' ORDER BY a.id",[r.property_id,r.sensitive])).rows.map(a=>a.id);
   const due=[];
   if(r.followup_at&&new Date(r.followup_at)<=new Date())due.push(['followup',r.followup_at,eligible.includes(r.assignee)?[r.assignee]:eligible]);
   if(r.response_due&&!r.first_response_at&&new Date(r.response_due)<=new Date())due.push(['response_escalation',r.response_due,eligible]);
   for(const [kind,when,recipients] of due)for(const recipient of recipients){
    if((await db.query('SELECT 1 FROM foundation.ticket_reminders WHERE request_id=$1 AND kind=$2 AND due_at=$3 AND recipient=$4',[r.id,kind,when,recipient])).rowCount)continue;
    const job=(await db.query("INSERT INTO portal.outbox(request_id,kind,event,recipient) VALUES($1,'email',$2,$3) RETURNING id",[r.id,kind==='followup'?'staff_followup_due':'staff_response_overdue',recipient])).rows[0];
    await db.query('INSERT INTO foundation.ticket_reminders(request_id,kind,due_at,recipient,outbox_id) VALUES($1,$2,$3,$4,$5)',[r.id,kind,when,recipient,job.id]);queued++;
   }
  }
  return queued;
 });
}
