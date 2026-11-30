import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {VERSION,getFlow,stepsFor,validateStep,mergeStep,validateApplication,engagementKind,SAMPLE_ASSETS} from '../public/workflows.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const now=()=>new Date().toISOString();
const uuid=()=>randomUUID();
const fault=(status,code,message,details)=>Object.assign(new Error(message),{status,code,details});
const fail=(status,code,message,details)=>{throw fault(status,code,message,details);};
const required=(v,m)=>{if(!v)fail(409,'INVALID_STATE',m);};
const short=(value,max=1000)=>{if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail(422,'INVALID_INPUT','Enter a valid description');return value.trim();};
const isStaff=a=>a.role==='reviewer'||a.role==='approver';
const validKey=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{12,100}$/.test(k);
const seed=[['applicant-a','applicant','Sample applicant A'],['applicant-b','applicant','Sample applicant B'],['reviewer','reviewer','Sample reviewer'],['approver','approver','Sample independent approver']];
const mutable=new Set(['draft','information_required']);
const finished=new Set(['activated','discovery_complete','withdrawn','declined','cancelled','expired']);
const parse=row=>({...row,answers:JSON.parse(row.answers)});
export function createLabStore(filename){
 const db=new DatabaseSync(filename);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');if(filename!==':memory:')db.exec('PRAGMA journal_mode=WAL;');
 db.exec(readFileSync(new URL('./lab-schema.sql',import.meta.url),'utf8'));
 const q=(s,...p)=>db.prepare(s).get(...p),all=(s,...p)=>db.prepare(s).all(...p),run=(s,...p)=>db.prepare(s).run(...p);
 for(const a of seed)run('INSERT OR IGNORE INTO actors VALUES(?,?,?)',...a);
 for(const f of SAMPLE_ASSETS)run('INSERT OR IGNORE INTO assets VALUES(?,?,?)',f.id,f.owner,f.label);
 run('INSERT OR IGNORE INTO invitations VALUES(?,?,?,?,NULL)',hash('sample-invitation-b'),'applicant-b','sample-tenancy-b',Date.now()+7*86400000);
 function session(actorId,previous){
  const a=q('SELECT * FROM actors WHERE id=?',actorId);if(!a)fail(400,'INVALID_ACTOR','Choose a sample account');
  if(previous)run('DELETE FROM sessions WHERE token_hash=?',hash(previous));
  run('DELETE FROM sessions WHERE expires_at<=?',Date.now());
  const token=randomBytes(32).toString('base64url');run('INSERT INTO sessions VALUES(?,?,?)',hash(token),a.id,Date.now()+8*3600000);return {token,actor:a};
 }
 function actor(token){if(!token)return null;return q('SELECT a.* FROM sessions s JOIN actors a ON a.id=s.actor_id WHERE s.token_hash=? AND s.expires_at>?',hash(token),Date.now())??null;}
 function logout(token){if(token)run('DELETE FROM sessions WHERE token_hash=?',hash(token));}
 function record(a,id){
  const row=q('SELECT * FROM applications WHERE id=?',id);
  if(!row||(!isStaff(a)&&row.applicant_id!==a.id))fail(404,'NOT_FOUND','Application not found');
  return parse(row);
 }
 function details(a,id){
  const row=record(a,id);
  const proposals=all("SELECT * FROM proposals WHERE application_id=? "+(isStaff(a)?"":"AND status IN ('issued','accepted','superseded') ")+"ORDER BY version DESC",id);
  return {...row,proposals,informationRequests:all('SELECT * FROM information_requests WHERE application_id=? ORDER BY created_at',id),events:all('SELECT kind,status,created_at FROM events WHERE application_id=? ORDER BY rowid',id),links:all('SELECT kind,reference FROM operational_links WHERE application_id=?',id),documents:all('SELECT reference,status FROM documents WHERE application_id=?',id),receipts:all('SELECT proposal_id,terms_version,content_hash,accepted_at FROM agreement_receipts WHERE application_id=?',id),payments:all('SELECT proposal_id,total_cents,status,created_at FROM payments WHERE application_id=?',id),reviews:isStaff(a)?all('SELECT actor_id,decision,reason,revision,created_at FROM review_decisions WHERE application_id=? ORDER BY rowid',id):all("SELECT decision,reason,created_at FROM review_decisions WHERE application_id=? AND decision='declined'",id),mode:'synthetic-local-only'};
 }
 function event(a,id,kind,status){
  const e=uuid(),at=now();run('INSERT INTO events VALUES(?,?,?,?,?,?)',e,id,a.id,kind,status,at);run('INSERT INTO outbox VALUES(?,?,?,?,?)',e,id,kind,'held',at);
 }
 function change(a,row,kind,patch={}){
  const allowed=new Set(['status','answers','assignee_id','authority_verified','evidence_verified']);const keys=Object.keys(patch);if(keys.some(k=>!allowed.has(k)))throw Error('Invalid patch');
  const values=keys.map(k=>k==='answers'?JSON.stringify(patch[k]):patch[k]);
  const result=run('UPDATE applications SET '+[...keys.map(k=>k+'=?'),'revision=revision+1','updated_at=?'].join(',')+' WHERE id=? AND revision=?',...values,now(),row.id,row.revision);
  required(result.changes===1,'Application changed; refresh before continuing');
  event(a,row.id,kind,patch.status??row.status);
  return details(a,row.id);
 }
 function decision(a,row,kind,reason){run('INSERT INTO review_decisions VALUES(?,?,?,?,?,?,?)',uuid(),row.id,a.id,row.revision+1,kind,reason,now());}
 function checkRevision(row,body){if(!Number.isInteger(body.revision)||row.revision!==body.revision)fail(409,'STALE_REVISION','Application changed; reload before editing');}
 function checkApplicant(a,row){if(a.role!=='applicant'||row.applicant_id!==a.id)fail(403,'FORBIDDEN','Applicant action required');}
 function checkReviewer(a,row){if(a.role!=='reviewer'||row.assignee_id!==a.id)fail(403,'FORBIDDEN','Assigned reviewer action required');}
 function checkApprover(a,row){if(a.role!=='approver'||!row.assignee_id||row.assignee_id===a.id)fail(403,'FORBIDDEN','Independent approver action required');}
 function validateAsset(a,answers,sector,partial=false){
  if(answers.assetSource==='existing'&&!(partial&&!answers.assetRef)){
   const fixture=SAMPLE_ASSETS.find(x=>x.id===answers.assetRef&&x.owner===a.id);
   if(!fixture||fixture.sector!==(sector==='subscriptions'?answers.sector:sector)||!q('SELECT id FROM assets WHERE id=? AND actor_id=?',fixture.id,a.id))fail(422,'INVALID_ASSET','Choose one of your authorised sample assets for this category');
  }
  if(answers.role==='manager'&&answers.authority==='owner'||answers.role==='owner'&&answers.authority==='manager')fail(422,'INVALID_AUTHORITY','Relationship and authority do not match');
  if(answers.contactEmail&&!answers.contactEmail.endsWith('@example.com')&&!answers.contactEmail.endsWith('@example.test'))fail(422,'SYNTHETIC_ONLY','Use a synthetic example.com or example.test email');
 }
 function transact(a,key,operation,body,fn){
  if(!validKey(key))fail(400,'IDEMPOTENCY_REQUIRED','Provide an idempotency key');
  const fingerprint=hash(JSON.stringify([operation,body]));db.exec('BEGIN IMMEDIATE');
  try{
   const existing=q('SELECT * FROM receipts WHERE actor_id=? AND key=?',a.id,key);
   if(existing){if(existing.fingerprint!==fingerprint)fail(409,'IDEMPOTENCY_CONFLICT','Key was used for different input');db.exec('COMMIT');return JSON.parse(existing.response);}
   const result=fn();run('INSERT INTO receipts VALUES(?,?,?,?,?)',a.id,key,fingerprint,JSON.stringify(result),now());db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 function list(a){return isStaff(a)?all('SELECT id,sector,status,revision,assignee_id,updated_at FROM applications ORDER BY updated_at DESC LIMIT 200'):all('SELECT id,sector,status,revision,updated_at FROM applications WHERE applicant_id=? ORDER BY updated_at DESC LIMIT 200',a.id);}
 function create(a,body,key){
  if(a.role!=='applicant')fail(403,'FORBIDDEN','Applicant action required');
  if(!getFlow(body.sector))fail(422,'INVALID_SECTOR','Choose an onboarding category');
  return transact(a,key,'create',body,()=>{const id=uuid(),at=now();run("INSERT INTO applications(id,applicant_id,sector,workflow_version,status,created_at,updated_at) VALUES(?,?,?,?,'draft',?,?)",id,a.id,body.sector,VERSION,at,at);event(a,id,'draft_created','draft');return details(a,id);});
 }
 function save(a,id,stepId,body,key){
  return transact(a,key,'save:'+id+':'+stepId,body,()=>{
   const row=record(a,id);checkApplicant(a,row);checkRevision(row,body);required(mutable.has(row.status),'Application is not editable');
   if(!body.values||typeof body.values!=='object'||Array.isArray(body.values))fail(422,'INVALID_INPUT','Step values required');
   const stages=stepsFor(row.sector,row.answers,true);const index=stages.findIndex(s=>s.id===stepId);
   if(index<0||stepId==='review')fail(422,'INVALID_STEP','Step is not applicable');
   for(const prior of stages.slice(0,index)){const v=Object.fromEntries(prior.fields.map(f=>[f.id,row.answers[f.id]]));if(Object.keys(validateStep(row.sector,prior.id,row.answers,v,true).errors).length)fail(409,'PRIOR_STEP_REQUIRED','Complete previous steps first');}
   const result=validateStep(row.sector,stepId,row.answers,body.values,true,body.partial===true);
   if(Object.keys(result.errors).length)fail(422,'VALIDATION','Check the highlighted fields',result.errors);
   const answers=mergeStep(row.sector,stepId,row.answers,result.values,true);validateAsset(a,answers,row.sector,body.partial===true);
   return change(a,row,'step_saved',{answers});
  });
 }
 function command(a,id,action,body,key){
  return transact(a,key,action+':'+id,body,()=>{
   const row=record(a,id);checkRevision(row,body);required(!finished.has(row.status),'Application is closed');
   const applicant=()=>checkApplicant(a,row),reviewer=()=>checkReviewer(a,row),approver=()=>checkApprover(a,row);
   const kind=engagementKind(row.sector,row.answers);
   const latest=()=>q('SELECT * FROM proposals WHERE application_id=? ORDER BY version DESC LIMIT 1',id);
   switch(action){
    case 'submit':{
     applicant();required(mutable.has(row.status),'Application cannot be submitted in this state');
     const errors=validateApplication(row.sector,row.answers,true);if(Object.keys(errors).length)fail(422,'VALIDATION','Complete all applicable sections',errors);
     validateAsset(a,row.answers,row.sector);
     required(!q('SELECT id FROM information_requests WHERE application_id=? AND answered_at IS NULL',id),'Respond to outstanding information requests');
     run('INSERT INTO snapshots VALUES(?,?,?,?)',id,row.revision+1,JSON.stringify(row.answers),now());
     const aData=row.answers,rev=row.revision+1;
     if(kind!=='organisation'){
      const primary=Object.fromEntries(['assetName','address','suburb','postcode','assetSource','assetRef','propertyType','assetType','projectType','projectStage','operating','sector'].filter(k=>aData[k]!==undefined).map(k=>[k,aData[k]]));
      run('INSERT INTO submitted_assets VALUES(?,?,?,?,?,?)',id,rev,0,row.sector==='construction'?'project':row.sector==='co-working'?'facility':'property',aData.assetRef??null,JSON.stringify(primary));
      for(const [i,asset] of (aData.portfolioRecords??[]).entries())run('INSERT INTO submitted_assets VALUES(?,?,?,?,?,?)',id,rev,i+1,'property',null,JSON.stringify(asset));
      for(const [kind,records] of [['room',aData.roomRecords??[]],['workspace',aData.workspaceRecords??[]]])for(const [i,record] of records.entries())run('INSERT INTO submitted_inventory VALUES(?,?,?,?,?)',id,rev,kind,i,JSON.stringify(record));
     }
     run("UPDATE proposals SET status='superseded' WHERE application_id=? AND status='draft'",id);
     if(row.answers.evidenceRef)run("INSERT OR IGNORE INTO documents VALUES(?,?,?,'declared',?)",uuid(),id,row.answers.evidenceRef,now());
     return change(a,row,'submitted',{status:'submitted',assignee_id:null,authority_verified:0,evidence_verified:0});
    }
    case 'withdraw':applicant();required(['draft','submitted','under_assessment','information_required','proposal_issued'].includes(row.status),'Cannot withdraw now');return change(a,row,'withdrawn',{status:'withdrawn'});
    case 'claim':if(a.role!=='reviewer')fail(403,'FORBIDDEN','Reviewer required');required(row.status==='submitted'&&!row.assignee_id,'Application is already assigned or unavailable');return change(a,row,'assessment_started',{status:'under_assessment',assignee_id:a.id});
    case 'verify':reviewer();required(row.status==='under_assessment','Application must be under assessment');if(body.authority!==true||body.evidence!==true)fail(422,'EVIDENCE_REQUIRED','Confirm both synthetic assessment checks');decision(a,row,'assessment_verified',short(body.note??'Synthetic authority and evidence checks completed'));run("UPDATE documents SET status='synthetic_verified' WHERE application_id=?",id);return change(a,row,'assessment_verified',{authority_verified:1,evidence_verified:1});
    case 'request-information':reviewer();required(row.status==='under_assessment','Application must be under assessment');run('INSERT INTO information_requests VALUES(?,?,?,?,NULL,?,NULL)',uuid(),id,a.id,short(body.question),now());return change(a,row,'information_requested',{status:'information_required',authority_verified:0,evidence_verified:0});
    case 'respond':applicant();required(row.status==='information_required','No outstanding information stage');{const info=q('SELECT id FROM information_requests WHERE id=? AND application_id=? AND answered_at IS NULL',body.requestId??'',id);required(info,'Information request not found or already answered');run('UPDATE information_requests SET answer=?,answered_at=? WHERE id=?',short(body.answer),now(),info.id);return change(a,row,'information_received');}
    case 'draft-proposal':{
     reviewer();required(row.status==='under_assessment'&&row.authority_verified&&row.evidence_verified,'Complete assessment checks first');required(kind!=='registration'&&kind!=='organisation','Registration must not create a financial obligation');
     const scope=short(body.scope,2000),amount=body.totalCents,payment=body.paymentRequired;
     if(!Number.isSafeInteger(amount)||amount<0||amount>100000000||typeof payment!=='boolean'||payment!==(amount>0))fail(422,'INVALID_PRICE','Use a consistent synthetic AUD amount and payment requirement');
     // Discovery and approval-restricted streams never create a purchase even in the lab.
     if(!['residential','co-living'].includes(row.sector)&&amount!==0)fail(422,'DISCOVERY_ONLY','This category supports a zero-value scope proposal only');
     const prior=latest();if(prior){required(['draft','superseded'].includes(prior.status),'Issued proposal cannot be edited');if(prior.status==='draft')run("UPDATE proposals SET status='superseded' WHERE id=?",prior.id);}
     const version=(prior?.version??0)+1,terms='LAB-NONBINDING-v1',content=hash(JSON.stringify([scope,amount,payment,terms,version]));
     run("INSERT INTO proposals VALUES(?,?,?,?,NULL,?,?,?,?,?,?,'draft',?)",uuid(),id,version,a.id,scope,amount,'AUD',payment?1:0,terms,content,now());
     return change(a,row,'proposal_drafted');
    }
    case 'issue-proposal':{
     approver();required(row.status==='under_assessment'&&row.authority_verified&&row.evidence_verified,'Complete assessment checks first');const p=latest();required(p&&p.status==='draft'&&p.author_id!==a.id&&p.id===body.proposalId,'Choose the current independently reviewed draft');decision(a,row,'proposal_issued','Independent synthetic proposal review');run("UPDATE proposals SET status='issued',issuer_id=? WHERE id=?",a.id,p.id);return change(a,row,'proposal_issued',{status:'proposal_issued'});
    }
    case 'accept-proposal':{
     applicant();required(row.status==='proposal_issued','No proposal available');const p=latest();required(p&&p.status==='issued'&&p.id===body.proposalId&&p.version===body.proposalVersion&&p.content_hash===body.contentHash,'Proposal version changed');if(body.accept!==true)fail(422,'ACCEPTANCE_REQUIRED','Confirm the non-binding synthetic acknowledgement');run('INSERT INTO agreement_receipts VALUES(?,?,?,?,?,?,?)',uuid(),id,p.id,a.id,p.terms_version,p.content_hash,now());run("UPDATE proposals SET status='accepted' WHERE id=?",p.id);return change(a,row,'proposal_accepted',{status:p.payment_required?'awaiting_payment':'approved'});
    }
    case 'record-test-payment':{
     approver();required(row.status==='awaiting_payment','No synthetic payment pending');const p=latest();required(p?.status==='accepted'&&p.payment_required&&p.id===body.proposalId,'Accepted payment requirement not found');run("INSERT INTO payments VALUES(?,?,?,?,?,'synthetic_confirmed',?)",uuid(),id,p.id,a.id,p.total_cents,now());return change(a,row,'synthetic_payment_confirmed',{status:'approved'});
    }
    case 'approve-registration':approver();required(row.status==='under_assessment'&&row.authority_verified&&row.evidence_verified&&['registration','organisation'].includes(kind),'Registration prerequisites not met');decision(a,row,'registration_approved','Independent synthetic registration review');return change(a,row,'registration_approved',{status:'approved'});
    case 'decline':approver();required(['under_assessment','submitted'].includes(row.status),'Application cannot be declined in this state');decision(a,row,'declined',short(body.reason));return change(a,row,'declined',{status:'declined'});
    case 'activate':{
     approver();required(row.status==='approved'&&row.authority_verified&&row.evidence_verified,'Approval prerequisites not met');
     if(!['registration','organisation'].includes(kind)){const p=latest();required(p?.status==='accepted'&&q('SELECT id FROM agreement_receipts WHERE proposal_id=?',p.id),'Accepted proposal required');if(p.payment_required)required(q('SELECT id FROM payments WHERE proposal_id=?',p.id),'Synthetic payment confirmation required');}
     const discovery=['commercial','co-working','construction','subscriptions'].includes(row.sector);
     if(discovery)return change(a,row,'discovery_completed',{status:'discovery_complete'});
     run('INSERT INTO operational_links VALUES(?,?,?,?,?)',uuid(),id,'synthetic-'+kind,'LAB-'+uuid(),now());
     return change(a,row,'synthetic_activation',{status:'activated'});
    }
    default:fail(404,'UNKNOWN_ACTION','Unknown application action');
   }
  });
 }
 function acceptInvitation(a,body,key){
  if(a.role!=='applicant')fail(403,'FORBIDDEN','Applicant required');
  if(typeof body.code!=='string'||body.code.length>200||!body.code.trim())fail(422,'INVALID_INVITATION','Enter a valid synthetic invitation reference');
  return transact(a,key,'invitation',{tokenHash:hash(String(body.code??''))},()=>{
   const tokenHash=hash(String(body.code??'')),i=q('SELECT * FROM invitations WHERE token_hash=? AND recipient_id=?',tokenHash,a.id);
   if(!i||i.expires_at<=Date.now()||i.consumed_at)fail(404,'INVALID_INVITATION','Invitation is invalid, expired or already used');
   const receipt=uuid();run('UPDATE invitations SET consumed_at=? WHERE token_hash=?',now(),tokenHash);run('INSERT INTO invitation_receipts VALUES(?,?,?,?,?)',receipt,tokenHash,a.id,i.scope_ref,now());return {reference:receipt,scope:i.scope_ref,status:'synthetic-only',destination:null};
  });
 }
 return {close:()=>db.close(),actor,session,logout,list,details,create,save,command,acceptInvitation,assets:a=>all('SELECT id,label FROM assets WHERE actor_id=? ORDER BY id',a.id).flatMap(row=>{const f=SAMPLE_ASSETS.find(x=>x.id===row.id&&x.owner===a.id);return f?[{...row,sector:f.sector,profile:f.profile}]:[];})};
}
