import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createLabStore} from '../server/lab-store.mjs';
import {readConfig} from '../server/config.mjs';
import {createOnboardingServer} from '../server/index.mjs';
import {stepsFor,SECTORS} from '../public/workflows.mjs';
const key=()=>randomUUID();
const actors=store=>Object.fromEntries(['applicant-a','applicant-b','reviewer','approver'].map(id=>[id,store.session(id).actor]));
function draft(store,a,sector,intent,role='owner'){
 let app=store.create(a,{sector},key());
 const save=(step,values)=>{app=store.save(a,app.id,step,{revision:app.revision,values},key());};
 save('identity',{role});save('intent',{intent});
 // Synthetic fixture values follow the same versioned fields and dependent options.
 for(let index=2;index<stepsFor(sector,app.answers,true).length;index++){
  const step=stepsFor(sector,app.answers,true)[index];if(step.id==='review')continue;
  const fields=stepsFor(sector,{...app.answers,assetSource:'new'},true).find(s=>s.id===step.id).fields;
  const values=Object.fromEntries(fields.map(f=>{
   if(f.id==='assetSource')return [f.id,'new'];
   if(f.id==='authority')return [f.id,role==='manager'?'manager':'owner'];
   if(f.id==='contactEmail')return [f.id,'sample@example.com'];
   if(f.id==='postcode')return [f.id,'6000'];
   if(f.type==='records')return [f.id,Array.from({length:f.minRecords},(_,i)=>Object.fromEntries(f.recordFields.map(r=>[r.id,r.id==='name'?'Record '+(i+1):r.id==='postcode'?'6000':r.id==='address'?'Sample street '+(i+2):r.type==='number'?1:r.type==='choice'?r.options[0].value:r.required?'Synthetic sample':null])))];
   if(f.type==='choice')return [f.id,f.options[0].value];
   if(f.type==='multi')return [f.id,[f.options[0].value]];
   if(f.type==='number')return [f.id,Math.max(f.min,2)];
   if(f.type==='date')return [f.id,null];
   return [f.id,f.required?'Synthetic example':null];
  }));
  save(step.id,values);
 }
 return app;
}
function command(store,actor,app,action,body={},k=key()){return store.command(actor,app.id,action,{revision:app.revision,...body},k);}
test('durable registration, ownership isolation, revision and idempotency',()=>{
 const dir=mkdtempSync(join(tmpdir(),'onboarding-lab-')),file=join(dir,'test.sqlite');let store=createLabStore(file);
 try{
  let users=actors(store),a=users['applicant-a'],b=users['applicant-b'],r=users.reviewer,p=users.approver;
  const k=key(),first=store.create(a,{sector:'residential'},k);
  assert.equal(store.create(a,{sector:'residential'},k).id,first.id);
  assert.throws(()=>store.create(a,{sector:'commercial'},k),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>store.details(b,first.id),{status:404});
  assert.throws(()=>command(store,a,first,'submit'),{code:'VALIDATION'});
  let app=draft(store,a,'residential','register');
  assert.throws(()=>store.save(a,app.id,'identity',{revision:1,values:{role:'owner'}},key()),{code:'STALE_REVISION'});
  assert.equal(store.assets(a).filter(x=>x.sector==='residential').length,1);assert.equal(store.assets(b).find(x=>x.sector==='residential').id,'sample-property-02');
  app=command(store,a,app,'submit');assert.equal(app.status,'submitted');
  assert.throws(()=>command(store,a,app,'claim'),{status:403});
  app=command(store,r,app,'claim');assert.equal(app.status,'under_assessment');
  assert.throws(()=>command(store,p,app,'approve-registration'),{status:409});
  app=command(store,r,app,'request-information',{question:'Synthetic authority detail required'});
  assert.equal(app.status,'information_required');
  assert.throws(()=>command(store,a,app,'submit'),{status:409});
  app=command(store,a,app,'respond',{requestId:app.informationRequests[0].id,answer:'Synthetic evidence supplied'});
  app=command(store,a,app,'submit');app=command(store,r,app,'claim');
  app=command(store,r,app,'verify',{authority:true,evidence:true,note:'Synthetic evidence checked'});
  assert.throws(()=>command(store,r,app,'approve-registration'),{status:403});
  assert.throws(()=>command(store,r,app,'draft-proposal',{scope:'test',totalCents:100,paymentRequired:true}),{status:409});
  app=command(store,p,app,'approve-registration');app=command(store,p,app,'activate');
  assert.equal(app.status,'activated');assert.equal(app.links.length,1);assert.equal(app.payments.length,0);assert.equal(app.proposals.length,0);
  const id=app.id;store.close();store=createLabStore(file);users=actors(store);
  assert.equal(store.details(users['applicant-a'],id).status,'activated');
  assert.equal(store.details(users['applicant-a'],id).links.length,1);
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('all six streams submit; versioned independent proposal and payment simulation; discovery restrictions',()=>{
 const store=createLabStore(':memory:');try{
 const u=actors(store),a=u['applicant-a'],r=u.reviewer,p=u.approver;
 for(const sector of SECTORS){
  const intent={residential:'inspection',commercial:'services','co-living':'new','co-working':'new',construction:'new',subscriptions:'new'}[sector];
  let app=draft(store,a,sector,intent);
  app=command(store,a,app,'submit');app=command(store,r,app,'claim');app=command(store,r,app,'verify',{authority:true,evidence:true,note:'Synthetic checks'});
  const discovery=['commercial','co-working','construction','subscriptions'].includes(sector);
  if(discovery)assert.throws(()=>command(store,r,app,'draft-proposal',{scope:'Scope',totalCents:100,paymentRequired:true}),{code:'DISCOVERY_ONLY'});
  const amount=sector==='residential'?12500:0;
  app=command(store,r,app,'draft-proposal',{scope:'Synthetic scope',totalCents:amount,paymentRequired:amount>0});
  let proposal=app.proposals[0];assert.equal(proposal.status,'draft');
  assert.throws(()=>command(store,r,app,'issue-proposal',{proposalId:proposal.id}),{status:403});
  assert.equal(store.details(a,app.id).proposals.length,0);
  app=command(store,p,app,'issue-proposal',{proposalId:proposal.id});proposal=app.proposals[0];
  assert.throws(()=>command(store,a,app,'accept-proposal',{proposalId:proposal.id,proposalVersion:999,contentHash:proposal.content_hash,accept:true}),{status:409});
  app=command(store,a,app,'accept-proposal',{proposalId:proposal.id,proposalVersion:proposal.version,contentHash:proposal.content_hash,accept:true});
  if(amount){assert.equal(app.status,'awaiting_payment');assert.throws(()=>command(store,p,app,'activate'),{status:409});app=command(store,p,app,'record-test-payment',{proposalId:proposal.id});assert.equal(app.payments[0].status,'synthetic_confirmed');}
  const activateKey=key();const before=app;app=command(store,p,app,'activate',{},activateKey);assert.equal(command(store,p,before,'activate',{},activateKey).id,app.id);
  assert.equal(app.status,discovery?'discovery_complete':'activated');assert.equal(app.links.length,discovery?0:1);assert.equal(app.receipts.length,1);
 }
 }finally{store.close();}
});
test('invitation is bound to recipient, expiring and single use; role selection cannot grant another sample asset',()=>{
 const store=createLabStore(':memory:');try{const u=actors(store),a=u['applicant-a'],b=u['applicant-b'];assert.throws(()=>store.acceptInvitation(a,{code:'sample-invitation-b'},key()),{status:404});
 const k=key(),receipt=store.acceptInvitation(b,{code:'sample-invitation-b'},k);assert.equal(receipt.destination,null);assert.equal(store.acceptInvitation(b,{code:'sample-invitation-b'},k).reference,receipt.reference);assert.throws(()=>store.acceptInvitation(b,{code:'sample-invitation-b'},key()),{status:404});
 let app=store.create(a,{sector:'residential'},key());
 app=store.save(a,app.id,'identity',{revision:app.revision,values:{role:'existing'}},key());
 app=store.save(a,app.id,'intent',{revision:app.revision,values:{intent:'inspection'}},key());
 app=store.save(a,app.id,'customer',{revision:app.revision,values:{authority:'owner',customerName:'Synthetic',contactEmail:'sample@example.com',phone:null}},key());
 assert.throws(()=>store.save(a,app.id,'asset',{revision:app.revision,values:{assetSource:'existing',assetRef:'sample-property-02',propertyType:'house',occupancy:'vacant'}},key()),{code:'INVALID_ASSET'});
 }finally{store.close();}
});
test('local HTTP authenticates fixture sessions and enforces origin, role and API validation',async t=>{
 const config={...readConfig({APP_ENV:'local',ONBOARDING_LAB_ENABLED:'true',ONBOARDING_LAB_DB:':memory:'})};
 const server=createOnboardingServer(config);server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;config.appOrigin=base;
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const post=(path,body,cookie='',origin=base)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie,'Idempotency-Key':key()},body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/api/v1/applications')).status,401);
 assert.equal((await post('/api/v1/session',{actorId:'applicant-a'},'','https://wrong.example')).status,403);
 const login=await post('/api/v1/session',{actorId:'applicant-a'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
 assert.equal((await fetch(base+'/admin',{headers:{Cookie:cookie}})).status,403);
 assert.equal((await post('/api/v1/applications',{sector:'residential',applicant_id:'applicant-b'},cookie)).status,422);
 const created=await post('/api/v1/applications',{sector:'residential'},cookie);assert.equal(created.status,201);const app=await created.json();
 const other=await post('/api/v1/session',{actorId:'applicant-b'});const otherCookie=other.headers.get('set-cookie').split(';')[0];
 assert.equal((await fetch(base+'/api/v1/applications/'+app.id,{headers:{Cookie:otherCookie}})).status,404);
 assert.equal((await post('/api/v1/applications/'+app.id+'/commands/claim',{revision:app.revision},cookie)).status,403);
 assert.equal((await fetch(base+'/applications/'+app.id+'/edit',{headers:{Cookie:cookie}})).status,200);
});

test('partial draft survives restart-ready storage and branch edits invalidate hidden answers',()=>{
 const store=createLabStore(':memory:');try{const a=actors(store)['applicant-a'];let app=store.create(a,{sector:'residential'},key());app=store.save(a,app.id,'identity',{revision:app.revision,values:{role:'owner'}},key());app=store.save(a,app.id,'intent',{revision:app.revision,values:{intent:'inspection'}},key());app=store.save(a,app.id,'customer',{revision:app.revision,values:{authority:'owner',customerName:'Partial synthetic name',contactEmail:null,phone:null},partial:true},key());assert.equal(store.details(a,app.id).answers.customerName,'Partial synthetic name');assert.throws(()=>store.save(a,app.id,'asset',{revision:app.revision,values:{}},key()),{code:'PRIOR_STEP_REQUIRED'});app=store.save(a,app.id,'identity',{revision:app.revision,values:{role:'manager'}},key());assert.deepEqual(app.answers,{role:'manager'});assert.throws(()=>store.save(a,app.id,'intent',{revision:app.revision,values:{intent:'inspection'}},key()),{code:'VALIDATION'});}finally{store.close();}
});
