import { field,choice,categories } from '../tenant-portal/domain.mjs';
import { FLOWS } from '../onboarding/public/workflows.mjs';
import { globalAuthority } from './account-access.mjs';
import { tickets,ticket,propertiesFor } from './access.mjs';
import { one,rows,missing,fail,uuid,audit } from './db.mjs';
import { shell,panel,form,textField,select,rowsView,dataTable,link,esc,status,date,empty } from './views.mjs';

const types=['catalogue','knowledge','workflow','integration'];
const providers=['email','scanner','storage','calendar','notification','stripe'];
const requireGlobal=async(db,u)=>{if(!await globalAuthority(db,u))missing();};
const text=(f,k,max,required=true)=>field(f.get(k)??'',k.replaceAll('_',' '),max,required);
const validId=v=>uuid(v)?v:fail(400,'Select a valid record.');
const safeInt=(value,max)=>{if(!/^\d{1,9}$/.test(value??'')||Number(value)>max)fail(400,'Enter a valid whole amount in cents.');return Number(value);};
export async function settingsPage(db,ctx){
 const u=ctx.user;await requireGlobal(db,u);
 const list=await rows(db,'SELECT c.*,d.decision,d.note,a.label AS author_name FROM foundation.development_configuration c LEFT JOIN foundation.configuration_decisions d ON d.configuration_id=c.id JOIN portal.accounts a ON a.id=c.author ORDER BY c.created_at DESC LIMIT 100');
 const catalogues=await rows(db,'SELECT version,sector,service_code,title,active FROM portal.quote_catalogue ORDER BY sector,title LIMIT 100');
 const action=(kind,fields)=>form(u,'/admin/governance/draft',fields,'Save draft',{fields:{kind}});
 const approval=c=>c.decision?status(c.decision):c.author===u.id?'<p>Awaiting independent review.</p>':form(u,'/admin/governance/decision',select('decision','Review decision',['Published','Rejected'])+textField('note','Review rationale',{max:1000}),'Record decision',{fields:{id:c.id}});
 return shell(ctx,'Operational governance',
 panel('Development catalogue','<p>Catalogue drafts use illustrative AUD prices only. Independent publication stages an inactive version in the shared catalogue; activation in onboarding remains a Phase 3 decision.</p>'+
 action('catalogue',textField('key','Service code')+textField('title','Service title')+select('sector','Sector',Object.keys(FLOWS))+textField('ex','Illustrative amount excluding GST (cents)',{type:'number'})+textField('gst','Illustrative GST (cents)',{type:'number'})+textField('terms','Agreement version reference'))+
 dataTable('Existing onboarding catalogue',['Version','Sector','Service','Title','Active'],catalogues.map(x=>[x.version,x.sector,x.service_code,x.title,x.active?'Yes':'No'])))+
 panel('Knowledge base',action('knowledge',textField('key','Article reference')+textField('title','Article title')+textField('body','Article content',{type:'textarea',max:4000})+select('enabled','Availability',['Enabled','Disabled'])))+
 panel('Workflow policy',action('workflow',select('key','Category',[...Object.keys(categories),'Client support','Service instruction'])+select('required','Require outcome report',['Yes','No'])+textField('note','Policy rationale',{max:1000})))+
 panel('Integration configuration', '<p>Only simulated providers are available. Published availability settings are applied by the isolated job runner or the explicit apply-configuration command. Credentials and external endpoints cannot be entered.</p>'+action('integration',select('key','Simulated provider',providers)+select('enabled','Desired availability',['Enabled','Disabled'])+textField('note','Configuration rationale',{max:1000})))+
 panel('Versioned configuration register',rowsView(list,'No configuration versions.',c=>'<div><strong>'+esc(c.kind+' · '+c.key+' · v'+c.version)+'</strong><small>'+esc(c.author_name+' · '+date(c.created_at))+'</small><p class="preserve">'+esc(Object.entries(c.payload).map(([k,v])=>k+': '+v).join('\n'))+'</p>'+approval(c)+(c.note?'<p>'+esc(c.note)+'</p>':'')+'</div>')));
}
export async function changeSettings(db,u,command,f){
 await requireGlobal(db,u);
 if(command==='draft'){
  const kind=choice(f.get('kind'),types,'configuration type'),key=text(f,'key',150);
  let payload;
  if(kind==='catalogue'){
   if(!/^[a-z0-9][a-z0-9-]{0,79}$/.test(key))fail(400,'Use a lowercase service code with hyphens.');
   const terms=text(f,'terms',150);
   if(!await one(db,'SELECT version FROM portal.agreement_versions WHERE version=$1',[terms]))fail(400,'Choose an existing agreement version.');
   payload={title:text(f,'title',150),sector:choice(f.get('sector'),Object.keys(FLOWS),'sector'),ex_cents:safeInt(f.get('ex'),100000000),gst_cents:safeInt(f.get('gst'),100000000),terms,mode:'development'};
  }else if(kind==='knowledge'){
   payload={title:text(f,'title',150),body:text(f,'body',4000),enabled:choice(f.get('enabled'),['Enabled','Disabled'],'availability')==='Enabled'};
  }else if(kind==='workflow'){
   choice(key,[...Object.keys(categories),'Client support','Service instruction'],'category');
   payload={report_required:choice(f.get('required'),['Yes','No'],'report requirement')==='Yes',note:text(f,'note',1000)};
  }else{
   choice(key,providers,'provider');payload={enabled:choice(f.get('enabled'),['Enabled','Disabled'],'availability')==='Enabled',note:text(f,'note',1000)};
  }
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[kind+':'+key]);
  const version=await one(db,'SELECT coalesce(max(version),0)+1 AS n FROM foundation.development_configuration WHERE kind=$1 AND key=$2',[kind,key]);
  const v=await one(db,'INSERT INTO foundation.development_configuration(kind,key,version,payload,author) VALUES($1,$2,$3,$4,$5) RETURNING id',[kind,key,version.n,JSON.stringify(payload),u.id]);
  await audit(db,u.id,'configuration_drafted',v.id);
 }else if(command==='decision'){
  const id=validId(f.get('id'));
  const c=await one(db,'SELECT * FROM foundation.development_configuration WHERE id=$1',[id]);
  if(!c||c.author===u.id)missing();
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[c.kind+':'+c.key]);
  const latest=await one(db,'SELECT max(version) AS n FROM foundation.development_configuration WHERE kind=$1 AND key=$2',[c.kind,c.key]);
  if(c.version!==latest.n)fail(409,'Review the latest version instead.');
  const decision=choice(f.get('decision'),['Published','Rejected'],'decision');
  const result=await db.query('INSERT INTO foundation.configuration_decisions(configuration_id,reviewer,decision,note) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[id,u.id,decision,text(f,'note',1000)]);
  if(!result.rowCount)fail(409,'This version already has a decision.');
  if(decision==='Published'&&c.kind==='catalogue'){
   const p=c.payload;
   await db.query('INSERT INTO portal.quote_catalogue(version,sector,service_code,title,unit_ex_gst_cents,unit_gst_cents,terms_version,active) VALUES($1,$2,$3,$4,$5,$6,$7,false)', ['development-p2-'+c.id,p.sector,c.key,p.title,p.ex_cents,p.gst_cents,p.terms]);
  }
  await audit(db,u.id,'configuration_'+decision.toLowerCase(),id);
 }else missing();
 return '/admin/governance';
}
export async function publishedPolicy(db,kind,key){
 return one(db,"SELECT c.payload FROM foundation.development_configuration c JOIN foundation.configuration_decisions d ON d.configuration_id=c.id AND d.decision='Published' WHERE c.kind=$1 AND c.key=$2 ORDER BY c.version DESC LIMIT 1",[kind,key]);
}
export async function knowledgePanel(db){
 const list=await rows(db,"SELECT * FROM (SELECT DISTINCT ON(c.key) c.payload FROM foundation.development_configuration c JOIN foundation.configuration_decisions d ON d.configuration_id=c.id AND d.decision='Published' WHERE c.kind='knowledge' ORDER BY c.key,c.version DESC) a WHERE payload->>'enabled'='true'");
 return list.length?panel('Additional help articles',rowsView(list,'No articles.',a=>'<div><strong>'+esc(a.payload.title)+'</strong><p class="preserve">'+esc(a.payload.body)+'</p></div>')):'';
}
export async function exceptionPage(db,ctx,url){
 const u=ctx.user,visible=await tickets(db,u,'admin'),ids=visible.map(r=>r.id),byId=new Map(visible.map(r=>[r.id,r]));
 const jobs=await rows(db,"SELECT j.id,j.request_id,j.kind,j.event,j.state,j.attempts,e.action,e.owner_id,e.note,a.label AS owner FROM portal.outbox j LEFT JOIN LATERAL (SELECT * FROM foundation.exception_reviews e WHERE e.job_id=j.id ORDER BY id DESC LIMIT 1) e ON true LEFT JOIN portal.accounts a ON a.id=e.owner_id WHERE j.request_id=ANY($1::uuid[]) AND (j.state='dead_letter' OR e.id IS NOT NULL) ORDER BY j.available_at DESC LIMIT 100",[ids]);
 return shell(ctx,'Operational exceptions',panel('Delivery failures and follow-up',rowsView(jobs,'No scoped exceptions.',j=>{
  const r=byId.get(j.request_id);
  const actions=r.can_manage?form(u,'/admin/exceptions/'+j.id,select('action','Action',[['Assigned','Assign to me'],...(j.state==='dead_letter'?[['Retry requested','Retry isolated job'],['Acknowledged','Acknowledge failure']]:[]),...(j.state==='delivered'?[['Resolved','Resolve after delivery']]:[])])+textField('note','Action rationale',{max:1000}),'Record exception action'):'';
  return '<div>'+link('/admin/requests/'+r.id,r.ref+' · '+r.subject)+'<small>'+esc(j.kind+' · '+j.event+' · '+j.attempts+' attempts')+'</small>'+status(j.state)+(j.action?'<p>'+esc(j.action+' · '+(j.owner??'Unassigned'))+'</p>':'')+actions+'</div>';
 })));
}
export async function changeException(db,u,id,f){
 if(!uuid(id))missing();
 const j=await one(db,'SELECT id,request_id FROM portal.outbox WHERE id=$1',[id]);if(!j?.request_id)missing();
 const r=await ticket(db,u,'admin',j.request_id,true);if(!r.can_manage)missing();
 const current=await one(db,'SELECT * FROM portal.outbox WHERE id=$1 FOR UPDATE',[id]);if(!current)missing();
 const latest=await one(db,'SELECT * FROM foundation.exception_reviews WHERE job_id=$1 ORDER BY id DESC LIMIT 1',[id]);
 if(current.state!=='dead_letter'&&!latest)missing();
 const action=choice(f.get('action'),['Assigned','Retry requested','Acknowledged','Resolved'],'action'),note=text(f,'note',1000);
 if(action==='Retry requested'){
  if(current.state!=='dead_letter')fail(409,'Only a failed delivery can be retried.');
  await db.query("UPDATE portal.outbox SET state='pending',attempts=0,available_at=now(),lease=NULL,lease_until=NULL WHERE id=$1",[id]);
 }else if(action==='Resolved'&&current.state!=='delivered')fail(409,'Delivery must be confirmed before resolution.');
 else if(action==='Acknowledged'&&current.state!=='dead_letter')fail(409,'Only a failed delivery can be acknowledged.');
 const owner=action==='Assigned'?u.id:latest?.owner_id??u.id;
 await db.query('INSERT INTO foundation.exception_reviews(job_id,actor,owner_id,action,note) VALUES($1,$2,$3,$4,$5)',[id,u.id,owner,action,note]);
 await audit(db,u.id,'exception_'+action.toLowerCase().replaceAll(' ','_'),r.id);
 return '/admin/exceptions';
}
export async function scopedAudit(db,u,url){
 const list=await tickets(db,u,'admin'),ids=list.map(r=>r.id),q=(url.searchParams.get('q')??'').trim().slice(0,100);
 const homes=await propertiesFor(db,u,'admin');
 const managed=homes.filter(h=>h.can_manage||h.can_invite).map(h=>h.id);
 const records=await rows(db,`WITH visible AS (SELECT r.id AS record_id,'PI-'||r.number AS reference,'/admin/requests/'||r.id AS target FROM portal.requests r WHERE r.id=ANY($1::uuid[]) UNION SELECT p.id,p.label,'/admin/properties/'||p.id FROM portal.properties p WHERE p.id=ANY($3::uuid[]) UNION SELECT n.id,'Notice · '||p.label,'/admin/properties/'||p.id FROM portal.notices n JOIN portal.tenancies t ON t.id=n.tenancy_id JOIN portal.properties p ON p.id=t.property_id WHERE p.id=ANY($3::uuid[])) SELECT a.created,a.event,a.record_id,p.label AS actor,v.reference,v.target FROM portal.audit a JOIN portal.accounts p ON p.id=a.actor JOIN visible v ON v.record_id=a.record_id WHERE ($2='' OR position(lower($2) in lower(split_part(a.event,':',1)||' '||v.reference))>0) ORDER BY a.id DESC LIMIT 500`,[ids,q,managed]);
 return {records,q};
}
export async function auditPage(db,ctx,url){
 const {records,q}=await scopedAudit(db,ctx.user,url);
 return shell(ctx,'Operational audit',panel('Request and property audit history','<form method="get" action="/admin/audit" class="filter-form"><label>Find event or request reference<input name="q" maxlength="100" value="'+esc(q)+'"></label><button class="primary">Search</button></form>'+link('/admin/audit/export?'+new URLSearchParams({q}),'Export visible events (CSV)')+
 rowsView(records,'No matching events.',a=>'<div><strong>'+esc(a.event.split(':')[0])+'</strong><small>'+link(a.target,a.reference)+' · '+esc(a.actor+' · '+date(a.created))+'</small></div>')));
}
export async function auditCsv(db,u,url){
 const {records}=await scopedAudit(db,u,url);
 const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return [['Date','Event','Reference','Actor'],...records.map(a=>[new Date(a.created).toISOString(),a.event.split(':')[0],a.reference,a.actor])].map(r=>r.map(cell).join(',')).join('\r\n');
}
