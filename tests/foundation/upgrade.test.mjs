import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {readFile,readdir} from 'node:fs/promises';
import pg from 'pg';
import {settings,verifyInstance,root} from '../../scripts/development/environment.mjs';
import {installRoleContract} from '../../scripts/development/role-contract.mjs';
import {propertiesFor,rolesFor,tickets} from '../../apps/workspaces/access.mjs';
import {jobRepository} from '../../apps/workspaces/jobs.mjs';
import {changeAccess} from '../../apps/workspaces/account-access.mjs';
import {createWorkspaceHandler} from '../../apps/workspaces/handler.mjs';
import {secret,digest} from '../../apps/workspaces/db.mjs';
const one=async(db,q,p=[])=>(await db.query(q,p)).rows[0];
const denied=err=>err.code==='42501';
const sql=async(db,name)=>db.query(await readFile(root+'database/postgresql/'+name,'utf8'));
const snapshot=async(db)=>{
 const tables=(await db.query("SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('portal','onboarding') ORDER BY 1,2")).rows;
 const records={};
 for(const {schemaname,tablename} of tables)records[schemaname+'.'+tablename]=(await one(db,'SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),\'[]\'::jsonb) AS data FROM '+schemaname+'.'+tablename+' t')).data;
 return records;
};
test('populated V2 upgrade, concurrency, and separate runtime and worker privileges', {timeout:90000}, async()=>{
 const s=await settings(),owner=new pg.Client({connectionString:s.database});
 await owner.connect();
 const suffix=randomUUID().replaceAll('-','').slice(0,12),name='p1_upgrade_'+suffix,web='p1_web_'+suffix,worker='p1_worker_'+suffix;
 let db,webDb,workerDb,created=false,webCreated=false,workerCreated=false;
 try{
  await verifyInstance(owner,s);
  await owner.query('CREATE DATABASE "'+name+'"');created=true;
  const url=new URL(s.database);url.pathname='/'+name;
  db=new pg.Pool({connectionString:url.href,max:4});
  await sql(db,'001_onboarding.sql');await sql(db,'002_workspaces.sql');
  const ids=Object.fromEntries(['owner','tenant','staff','stranger','home','other','tenancy','request','approval','invoice','application','job'].map(k=>[k,randomUUID()]));
  for(const key of ['owner','tenant','staff','stranger'])await db.query('INSERT INTO portal.accounts(id,issuer,subject,label,verified_email) VALUES($1,$2,$3,$3,$4)',[ids[key],'https://identity.proinspect.test',key,key+'@example.test']);
  await db.query("INSERT INTO portal.properties(id,canonical_ref,label,address,sector) VALUES($1,'legacy-home','Synthetic home','1 Fictional Lane','residential'),($2,'legacy-other','Synthetic other','2 Fictional Lane','commercial')",[ids.home,ids.other]);
  await db.query("INSERT INTO portal.tenancies(id,property_id,label) VALUES($1,$2,'Synthetic tenancy')",[ids.tenancy,ids.home]);
  await db.query('INSERT INTO portal.tenancy_members VALUES($1,$2,true)',[ids.tenancy,ids.tenant]);
  await db.query("INSERT INTO portal.property_access(account_id,property_id,role,can_manage,can_approve,can_finance,approval_limit_cents) VALUES($1,$2,'client',true,true,true,50000),($3,$2,'admin',true,false,false,0)",[ids.owner,ids.home,ids.staff]);
  await db.query("INSERT INTO portal.requests(id,property_id,tenancy_id,owner_id,source,kind,category,subject,priority,shared_client) VALUES($1,$2,$3,$4,'tenant','request','Maintenance & repairs','Synthetic repair','Routine',true)",[ids.request,ids.home,ids.tenancy,ids.tenant]);
  await db.query("INSERT INTO portal.messages(request_id,author,audience,body) VALUES($1,$2,'tenant','Synthetic conversation')",[ids.request,ids.tenant]);
  await db.query("INSERT INTO portal.approvals(id,request_id,property_id,issued_by,recipient,description,amount_cents,status,decided_by) VALUES($1,$2,$3,$4,$5,'Synthetic quote',1100,'Approved',$5)",[ids.approval,ids.request,ids.home,ids.staff,ids.owner]);
  await db.query("INSERT INTO portal.work_orders(approval_id,status) VALUES($1,'Completed')",[ids.approval]);
  await db.query("INSERT INTO portal.appointments(request_id,title,starts,ends) VALUES($1,'Synthetic inspection',now()+interval '1 day',now()+interval '1 day 1 hour')",[ids.request]);
  await db.query("INSERT INTO portal.documents(request_id,title,body,issued_by,recipient) VALUES($1,'Synthetic report','Test report',$2,$3)",[ids.request,ids.staff,ids.owner]);
  await db.query("INSERT INTO portal.invoices(id,property_id,recipient,reference,amount_cents,state,issued_at) VALUES($1,$2,$3,'LEGACY-1',1100,'Paid',now())",[ids.invoice,ids.home,ids.owner]);
  await db.query("INSERT INTO portal.audit(actor,event,record_id) VALUES($1,'legacy_fixture',$2)",[ids.staff,ids.request]);
  await db.query("INSERT INTO portal.outbox(id,request_id,kind,event,recipient) VALUES($1,$2,'email','staff_reply',$3)",[ids.job,ids.request,ids.tenant]);
  await db.query("INSERT INTO onboarding.applications(id,applicant_subject,sector,workflow_id,workflow_version,status) VALUES($1,'synthetic-legacy','residential','residential','v2','submitted')",[ids.application]);
  await db.query("INSERT INTO onboarding.submission_snapshots(application_id,revision,workflow_version,response) VALUES($1,1,'v2','{\"fixture\":true}')",[ids.application]);
  const before=await snapshot(db);
  for(const file of (await readdir(root+'database/postgresql')).filter(n=>/^\d{3}_.*\.sql$/.test(n)&&!/^00[12]_/.test(n)).sort())await sql(db,file);
  assert.deepEqual(await snapshot(db),before,'all original schema rows preserved exactly');
  assert.equal((await one(db,'SELECT count(*)::int AS n FROM foundation.access_administrators')).n,0,'upgrade grants no new administrators');
  assert.equal((await propertiesFor(db,{id:ids.owner,mfa:false},'client')).length,1);
  assert.deepEqual(await tickets(db,{id:ids.stranger,mfa:false},'client'),[]);
  assert.deepEqual(await tickets(db,{id:ids.staff,mfa:false},'admin'),[]);
  const customer=randomUUID(),obligation=randomUUID(),payment=randomUUID();
  await db.query("INSERT INTO foundation.customers(id,reference,name,account_id) VALUES($1,'upgrade-customer','Synthetic owner',$2)",[customer,ids.owner]);
  await db.query("INSERT INTO foundation.obligations(id,reference,property_id,customer_id,invoice_id,due_on,cents) VALUES($1,'upgrade-obligation',$2,$3,$4,CURRENT_DATE,1100)",[obligation,ids.home,customer,ids.invoice]);
  await db.query("INSERT INTO foundation.transaction_refs(id,property_id,provider,mode,account_ref,reference,cents,currency) VALUES($1,$2,'synthetic','test','test','upgrade-payment',1100,'AUD')",[payment,ids.home]);
  await assert.rejects(db.query("INSERT INTO foundation.allocation_refs(property_id,transaction_id,obligation_id,cents) VALUES($1,$2,$3,1)",[ids.other,payment,obligation]),e=>e.code==='23503');
  const obligation2=randomUUID();
  await db.query("INSERT INTO foundation.obligations(id,reference,property_id,customer_id,due_on,cents) VALUES($1,'upgrade-obligation-2',$2,$3,CURRENT_DATE,1100)",[obligation2,ids.home,customer]);
  const competing=await Promise.allSettled([obligation,obligation2].map(o=>db.query('INSERT INTO foundation.allocation_refs(property_id,transaction_id,obligation_id,cents) VALUES($1,$2,$3,700)',[ids.home,payment,o])));
  assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(competing.find(x=>x.status==='rejected').reason.code,'23514');
  assert.equal(Number((await one(db,'SELECT sum(cents) AS n FROM foundation.allocation_refs WHERE transaction_id=$1',[payment])).n),700);
  const webPassword=randomBytes(32).toString('hex'),workerPassword=randomBytes(32).toString('hex');
  const createRole=(role,password)=>owner.query("CREATE ROLE \""+role+"\" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+password+"'");
  await createRole(web,webPassword);webCreated=true;
  await createRole(worker,workerPassword);workerCreated=true;
  await installRoleContract(db,web,worker);
  const credentials=(role,password)=>{const u=new URL(url);u.username=role;u.password=password;return u.href;};
  webDb=new pg.Pool({connectionString:credentials(web,webPassword),max:2});
  workerDb=new pg.Pool({connectionString:credentials(worker,workerPassword),max:2});
  assert.deepEqual(await one(webDb,'SELECT current_user AS name,session_user AS login'),{name:web,login:web});
  assert.deepEqual(await one(workerDb,'SELECT current_user AS name,session_user AS login'),{name:worker,login:worker});
  for(const [pool,role] of [[webDb,worker],[workerDb,web]]){
   await assert.rejects(pool.query('SET ROLE "'+role+'"'),denied);
   await assert.rejects(pool.query('CREATE TEMP TABLE illegal(id int)'),denied);
  }
  // Read-only lookup locking must work without granting the role actual mutation authority.
  for(const q of ['SELECT id FROM portal.tenancies LIMIT 1 FOR SHARE','SELECT id FROM portal.quote_catalogue LIMIT 1 FOR SHARE','SELECT local_id FROM portal.stripe_invoice_bindings LIMIT 1 FOR UPDATE','SELECT id FROM foundation.access_scopes LIMIT 1 FOR SHARE'])await webDb.query(q);
  for(const q of ['UPDATE portal.accounts SET issuer=issuer WHERE false','UPDATE portal.intake_staff SET can_register=true WHERE false','UPDATE portal.property_access SET property_id=property_id WHERE false','UPDATE portal.requests SET property_id=property_id WHERE false','UPDATE portal.invoices SET recipient=recipient WHERE false','UPDATE onboarding.applications SET applicant_subject=applicant_subject WHERE false','UPDATE foundation.access_scopes SET id=id WHERE false','UPDATE portal.quote_catalogue SET id=id WHERE false','UPDATE portal.tenancies SET id=id WHERE false','UPDATE portal.stripe_invoice_bindings SET local_id=local_id WHERE false'])await assert.rejects(webDb.query(q),denied);
  const scoped={id:ids.staff,mfa:true,csrf:'synthetic'};
  await db.query('INSERT INTO foundation.access_administrators(account_id) VALUES($1)',[ids.staff]);
  await db.query('INSERT INTO foundation.access_scopes(administrator,property_id) VALUES($1,$2)',[ids.staff,ids.home]);
  assert.deepEqual(await rolesFor(webDb,scoped),['admin']);
  assert.equal((await tickets(webDb,{id:ids.tenant,mfa:false},'tenant')).length,1);
  assert.deepEqual(await tickets(webDb,{id:ids.stranger,mfa:false},'tenant'),[]);
  assert.deepEqual(await tickets(webDb,{id:ids.owner,mfa:false},'client',{property:ids.other}),[]);
  const client=await webDb.connect();try{
   await client.query('BEGIN');
   await changeAccess(client,scoped,'property',new URLSearchParams({confirm:'yes',target:ids.stranger,property:ids.home,profile:'delegate'}));
   await client.query('ROLLBACK');
  }finally{client.release();}
  for(const q of ['CREATE TABLE portal.illegal(id int)','ALTER TABLE portal.accounts ADD COLUMN illegal int','TRUNCATE portal.audit','DELETE FROM portal.audit','UPDATE foundation.access_administrators SET global_authority=true','INSERT INTO foundation.access_scopes(administrator,property_id) SELECT a.account_id,p.id FROM foundation.access_administrators a CROSS JOIN portal.properties p','UPDATE portal.agreement_versions SET terms=\'bad\'','DELETE FROM onboarding.submission_snapshots'])await assert.rejects(webDb.query(q),denied);
  // Verify actual unified HTTP handlers using a role-constrained pool, not just permission metadata.
  const origin='http://127.0.0.1:5190';
  const handler=createWorkspaceHandler({APP_ENV:'local'},origin,{db:webDb});
  async function requestAs(who,roleMfa,path){
   const token=secret();
   await db.query("INSERT INTO portal.sessions VALUES($1,$2,$3,$4,now()+interval '1 hour')",[digest(token),ids[who],secret(),roleMfa]);
   const response=await handler.handle(new Request(origin+path,{headers:{cookie:'pi_workspace='+token}}));
   await response.text();return response.status;
  }
  for(const [who,mfa,path,status] of [
   ['owner',false,'/client',200],['owner',false,'/client/properties/'+ids.home,200],
   ['owner',false,'/client/properties/'+ids.other,404],['owner',false,'/client/approvals',200],
   ['tenant',false,'/tenant',200],['tenant',false,'/tenant/requests/'+ids.request,200],
   ['stranger',false,'/tenant/requests/'+ids.request,404],['tenant',false,'/admin',404],
   ['staff',true,'/admin',200],['staff',true,'/admin/access',200],['staff',false,'/admin',404]
  ])assert.equal(await requestAs(who,mfa,path),status,who+' '+path);
  const repo=jobRepository(workerDb,['email','scan']);
  const leased=(await repo('/lease',{})).jobs[0];assert.equal(leased.id,ids.job);
  await repo('/complete',{id:leased.id,lease:leased.lease,result:{kind:'email',providerMessageId:'synthetic-rehearsal'}});
  assert.equal((await one(db,'SELECT state FROM portal.outbox WHERE id=$1',[ids.job])).state,'delivered');
  for(const q of ['SELECT token_hash FROM portal.sessions','SELECT subject FROM portal.accounts','SELECT * FROM foundation.access_administrators','UPDATE portal.accounts SET enabled=false','UPDATE portal.attachments SET filename=\'changed\'','INSERT INTO portal.outbox(kind,event,recipient) SELECT \'email\',\'staff_reply\',id FROM portal.accounts LIMIT 1','DELETE FROM portal.outbox','CREATE TABLE portal.illegal(id int)'])await assert.rejects(workerDb.query(q),denied);
 }finally{
  await webDb?.end();await workerDb?.end();await db?.end();
  // node-postgres pool.end may resolve while backend TCP termination is still in flight.
  // Do not force-kill sessions: it can mask the original assertion with an uncaught socket error.
  if(created){
   for(let attempt=0;;attempt++){
    try{await owner.query('DROP DATABASE "'+name+'"');break;}
    catch(e){if(e.code!=='55006'||attempt>=10)throw e;await delay(100);}
   }
  }
  if(webCreated)await owner.query('DROP ROLE "'+web+'"');
  if(workerCreated)await owner.query('DROP ROLE "'+worker+'"');
  await owner.end();
 }
});
