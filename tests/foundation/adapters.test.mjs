import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {settings} from '../../scripts/development/environment.mjs';
import {withDatabase} from '../../scripts/development/database.mjs';
import {developmentAdapters} from '../../scripts/development/adapters.mjs';
import {sampleId} from '../../scripts/development/seed.mjs';
test('isolated adapters preserve idempotency, immutable evidence and quarantine',async()=>{
 const s=await settings();
 await withDatabase(s,async db=>{
  const a=await developmentAdapters(db,s),key=randomUUID();
  const first=await a.calendar(key,{appointment:'synthetic'});assert.deepEqual(await a.calendar(key,{appointment:'synthetic'}),first);
  await assert.rejects(a.calendar(key,{appointment:'different'}));
  await a.notification(randomUUID(),{event:'synthetic'});
  const request=sampleId('request'),attachment=randomUUID(),bytes=Buffer.from('%PDF-1.4 synthetic');
  const ref=await a.storage.put({ticketId:request,attachmentId:attachment,mime:'application/pdf',bytes});
  assert.deepEqual(await a.storage.read(ref),bytes);
  await assert.rejects(a.storage.read({...ref,sha256:'0'.repeat(64)}));
  await db.query("INSERT INTO portal.attachments(id,request_id,uploader,audience,filename,object_ref) VALUES($1,$2,$3,'tenant','sample.pdf',$4)",[attachment,request,sampleId('tenant'),ref]);
  const id=randomUUID();await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,attachment_id,attempts) VALUES($1,$2,'scan','attachment_uploaded',$3,9)",[id,request,attachment]);
  await a.run();
  assert.equal((await db.query('SELECT state FROM portal.attachments WHERE id=$1',[attachment])).rows[0].state,'quarantined');
  assert.equal((await db.query('SELECT state FROM portal.outbox WHERE id=$1',[id])).rows[0].state,'dead_letter');
  await db.query("INSERT INTO dev_capture.scan_fixtures VALUES($1,'clean') ON CONFLICT DO NOTHING",[createHash('sha256').update(bytes).digest('hex')]);
  await a.redrive(id);await a.run();
  assert.equal((await db.query('SELECT state FROM portal.attachments WHERE id=$1',[attachment])).rows[0].state,'released');
  const emailId=randomUUID();await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,recipient) VALUES($1,$2,'email','staff_reply',$3)",[emailId,request,sampleId('tenant')]);
  await db.query("INSERT INTO dev_capture.health VALUES('email',false) ON CONFLICT(provider) DO UPDATE SET available=false");
  await a.run();assert.equal((await db.query('SELECT state FROM portal.outbox WHERE id=$1',[emailId])).rows[0].state,'pending');
  await db.query("UPDATE dev_capture.health SET available=true WHERE provider='email'");
  await db.query("UPDATE portal.outbox SET available_at=now() WHERE id=$1",[emailId]);await a.run();
  assert.equal((await db.query('SELECT state FROM portal.outbox WHERE id=$1',[emailId])).rows[0].state,'delivered');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM dev_capture.deliveries WHERE key=$1',['tenant-job-'+emailId])).rows[0].n,1);
  const invoice='in_development'+randomUUID().replaceAll('-',''),customer='cus_development',local=randomUUID();
  await db.query("INSERT INTO portal.stripe_invoice_bindings(mode,account_ref,invoice_ref,customer_ref,property_id,recipient,local_id) VALUES('test','acct_development',$1,$2,$3,$4,$5)",[invoice,customer,sampleId('courtyard'),sampleId('owner'),local]);
  await db.query('INSERT INTO dev_capture.invoices VALUES($1,$2)',[invoice,{id:invoice,livemode:false,currency:'aud',customer,total:1200,status:'paid',created:1700000000}]);
  const event={id:'evt_'+randomUUID().replaceAll('-',''),type:'invoice.paid',livemode:false,account:'acct_development',data:{object:{id:invoice}}};
  await a.invoiceEvent(event);await a.invoiceEvent(event);assert.equal((await db.query('SELECT state FROM portal.invoices WHERE id=$1',[local])).rows[0].state,'Paid');
  await assert.rejects(a.invoiceEvent({...event,livemode:true}));
 });
});

test('provider outages, lease recovery, and stale completion are safe',async()=>{
 await withDatabase(await settings(),async db=>{
  const a=await developmentAdapters(db,await settings()),key=randomUUID();
  const set=async(p,up)=>db.query('INSERT INTO dev_capture.health VALUES($1,$2) ON CONFLICT(provider) DO UPDATE SET available=excluded.available',[p,up]);
  for(const [name,fn] of [['calendar',a.calendar],['notification',a.notification]]){
   const k=randomUUID();await set(name,false);await assert.rejects(fn(k,{fixture:true}));await set(name,true);
   const first=await fn(k,{fixture:true});assert.deepEqual(await fn(k,{fixture:true}),first);
  }
  await set('storage',false);
  const bytes=Buffer.from('%PDF-1.4 synthetic rejected '+key),ticketId=sampleId('request'),attachmentId=randomUUID();
  await assert.rejects(a.storage.put({ticketId,attachmentId,mime:'application/pdf',bytes}));
  await set('storage',true);
  const ref=await a.storage.put({ticketId,attachmentId,mime:'application/pdf',bytes});
  await assert.rejects(a.storage.put({ticketId,attachmentId,mime:'application/pdf',bytes}));
  await db.query("INSERT INTO portal.attachments(id,request_id,uploader,audience,filename,object_ref) VALUES($1,$2,$3,'tenant','infected-fixture.pdf',$4)",[attachmentId,ticketId,sampleId('tenant'),ref]);
  await db.query("INSERT INTO dev_capture.scan_fixtures VALUES($1,'infected')",[ref.sha256]);
  const scan=randomUUID();await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,attachment_id) VALUES($1,$2,'scan','attachment_uploaded',$3)",[scan,ticketId,attachmentId]);
  await set('scanner',false);await a.run();assert.equal((await db.query('SELECT state FROM portal.attachments WHERE id=$1',[attachmentId])).rows[0].state,'quarantined');
  await set('scanner',true);await db.query('UPDATE portal.outbox SET available_at=now() WHERE id=$1',[scan]);await a.run();
  assert.equal((await db.query('SELECT state FROM portal.attachments WHERE id=$1',[attachmentId])).rows[0].state,'rejected');
  const {jobRepository}=await import('../../apps/workspaces/jobs.mjs'),repo=jobRepository(db,['email','scan']);
  const job=randomUUID();await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,recipient) VALUES($1,$2,'email','staff_reply',$3)",[job,ticketId,sampleId('tenant')]);
  const concurrent=await Promise.all([repo('/lease',{}),repo('/lease',{})]);
  assert.equal(concurrent.reduce((n,x)=>n+x.jobs.length,0),1);
  const old=concurrent.flatMap(x=>x.jobs)[0];assert.equal(old.id,job);
  await db.query("UPDATE portal.outbox SET lease_until=now()-interval '1 second' WHERE id=$1",[job]);
  const renewed=(await repo('/lease',{})).jobs[0];assert.equal(renewed.id,job);assert.notEqual(renewed.lease,old.lease);assert.equal(renewed.attempt,2);
  await assert.rejects(repo('/complete',{id:job,lease:old.lease,result:{kind:'email',providerMessageId:'stale'}}));
  await repo('/retry',{id:job,lease:renewed.lease,dead:false,retryAfterSeconds:0});
  await a.run();
  assert.equal((await db.query('SELECT state FROM portal.outbox WHERE id=$1',[job])).rows[0].state,'delivered');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM dev_capture.deliveries WHERE key=$1',['tenant-job-'+job])).rows[0].n,1);
  const missing=randomUUID();await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,attachment_id) VALUES($1,$2,'scan','attachment_uploaded',$3)",[missing,ticketId,attachmentId]);
  await a.run();assert.equal((await db.query('SELECT state FROM portal.outbox WHERE id=$1',[missing])).rows[0].state,'dead_letter');
 });
});
