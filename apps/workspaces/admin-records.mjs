import { field, choice } from '../tenant-portal/domain.mjs';
import { FLOWS } from '../onboarding/public/workflows.mjs';
import { startApplication } from './onboarding.mjs';
import { propertiesFor, tickets, intakeRole } from './access.mjs';
import { one, rows, fail, missing, uuid, audit } from './db.mjs';
import { shell, panel, rowsView, dataTable, textField, select, form, esc, link, empty, status, date, money, ticketList } from './views.mjs';
const sectors=Object.keys(FLOWS);
async function enquiryAuthority(db,u){
 const g=await intakeRole(db,u);
 if(!g.can_assess&&!g.can_approve&&!g.can_register)missing();
 return g;
}
async function enquiryEvent(db,u,id,event,note=''){
 await db.query('INSERT INTO foundation.enquiry_events(enquiry_id,actor,event,note) VALUES($1,$2,$3,$4)',[id,u.id,event,note]);
 await audit(db,u.id,'enquiry_'+event,id);
}
async function assessors(db){
 return rows(db,'SELECT a.id,a.label FROM portal.intake_staff s JOIN portal.accounts a ON a.id=s.account_id WHERE a.enabled AND (s.can_assess OR s.can_register) ORDER BY a.label');
}
export async function enquiriesPage(db,ctx,url,id){
 const u=ctx.user,g=await enquiryAuthority(db,u);
 const editable=g.can_assess||g.can_register;
 if(id){
  if(!uuid(id))missing();
  const e=await one(db,'SELECT * FROM foundation.enquiries WHERE id=$1',[id]);if(!e)missing();
  const history=await rows(db,'SELECT e.event,e.note,e.created_at,a.label FROM foundation.enquiry_events e JOIN portal.accounts a ON a.id=e.actor WHERE e.enquiry_id=$1 ORDER BY e.id DESC',[id]);
  const staff=await assessors(db);
  const f=(command,fields,label)=>form(u,'/admin/enquiries/'+id+'/'+command,fields,label,{revision:e.revision});
  const candidate=await rows(db,'SELECT id,label FROM portal.accounts WHERE enabled AND lower(verified_email)=lower($1) AND id<>$2',[e.email,u.id]);
  return shell(ctx,e.subject,link('/admin/enquiries','Return to enquiries')+panel('Prospective customer','<dl class="facts">'+[['Name',e.name],['Organisation',e.organisation],['Email',e.email],['Sector',e.sector],['Status',e.status]].map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl><p class="preserve">'+esc(e.details)+'</p>')+
  (editable&&!['Converted','Closed'].includes(e.status)?panel('Assessment',
  f('update',select('assignee','Assigned assessor',[['none','Unassigned'],...staff.map(x=>[x.id,x.label])],e.assignee??'none')+select('status','Status',['New','Assessing','Awaiting customer','Closed'],e.status)+textField('note','Assessment note',{max:1000}),'Save assessment')+
  (candidate.length?f('convert',select('applicant','Verified matching account',candidate.map(a=>[a.id,a.label]))+textField('consent','Evidence of applicant instruction to create a draft',{max:500})+'<label class="field"><input type="checkbox" name="confirm" value="yes" required> The applicant authorised a draft; they must complete and submit it themselves.</label>','Create applicant draft'):empty('A verified account matching the enquiry email is required before conversion.'))):'')+
  (e.application_id?panel('Linked application','<p>Draft or submitted application reference: '+esc(e.application_id)+'. No property or service access was granted.</p>'):'')+
  panel('Assessment history',rowsView(history,'No recorded events.',h=>'<div><strong>'+esc(h.event)+'</strong><small>'+esc(h.label+' · '+date(h.created_at))+'</small><p class="preserve">'+esc(h.note)+'</p></div>')));
 }
 const q=(url.searchParams.get('q')??'').trim().slice(0,100);
 const list=await rows(db,"SELECT e.*,a.label AS assigned FROM foundation.enquiries e LEFT JOIN portal.accounts a ON a.id=e.assignee WHERE $1='' OR position(lower($1) in lower(e.name||' '||e.organisation||' '||e.subject))>0 ORDER BY e.updated_at DESC LIMIT 100",[q]);
 return shell(ctx,'Prospective enquiries', (editable?panel('Record an enquiry',form(u,'/admin/enquiries/new',textField('name','Customer name')+textField('organisation','Organisation',{required:false})+textField('email','Contact email',{type:'email',max:254})+select('sector','Service category',sectors)+textField('subject','Subject')+textField('details','Enquiry details',{type:'textarea',max:2000}),'Create enquiry')):'')+
 panel('Enquiry register','<form method="get" action="/admin/enquiries" class="filter-form"><label>Search enquiries<input name="q" type="search" value="'+esc(q)+'" maxlength="100"></label><button class="primary">Search</button></form>'+rowsView(list,'No matching enquiries.',e=>'<div>'+link('/admin/enquiries/'+e.id,e.subject)+'<small>'+esc(e.name+' · '+(e.assigned??'Unassigned'))+'</small></div>'+status(e.status))));
}
export async function changeEnquiry(db,u,id,command,f){
 const g=await enquiryAuthority(db,u);if(!g.can_assess&&!g.can_register)missing();
 if(command==='new'){
  const email=field(f.get('email'),'Email',254).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.example\.test$|^[^\s@]+@example\.test$/.test(email))fail(400,'Use a synthetic example.test email.');
  const e=await one(db,'INSERT INTO foundation.enquiries(name,organisation,email,sector,subject,details,owner_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[field(f.get('name'),'Name',150),field(f.get('organisation')??'','Organisation',150,false),email,choice(f.get('sector'),sectors,'sector'),field(f.get('subject'),'Subject',150),field(f.get('details'),'Details',2000),u.id]);
  await enquiryEvent(db,u,e.id,'created');return '/admin/enquiries/'+e.id;
 }
 if(!uuid(id))missing();
 const e=await one(db,'SELECT * FROM foundation.enquiries WHERE id=$1 FOR UPDATE',[id]);if(!e)missing();
 if(String(e.revision)!==f.get('revision')||['Converted','Closed'].includes(e.status))fail(409,'The enquiry is no longer editable. Reload.');
 if(command==='update'){
  const assignee=f.get('assignee')==='none'?null:f.get('assignee');
  if(assignee&&!(await assessors(db)).some(a=>a.id===assignee))missing();
  const state=choice(f.get('status'),['New','Assessing','Awaiting customer','Closed'],'status');
  await db.query('UPDATE foundation.enquiries SET assignee=$2,status=$3,revision=revision+1,updated_at=now() WHERE id=$1',[id,assignee,state]);
  await enquiryEvent(db,u,id,'assessment_updated',field(f.get('note'),'Assessment note',1000));
 }else if(command==='convert'){
  if(f.get('confirm')!=='yes'||!uuid(f.get('applicant')))fail(400,'Confirm verified applicant authority.');
  const a=await one(db,'SELECT id FROM portal.accounts WHERE id=$1 AND enabled AND lower(verified_email)=lower($2) AND id<>$3 FOR SHARE',[f.get('applicant'),e.email,u.id]);if(!a)missing();
  const consent=field(f.get('consent'),'Evidence of instruction',500);
  // Draft only. Applicant must authenticate, complete and submit; no automatic grants.
  const app=await startApplication(db,a,e.sector);
  await db.query("UPDATE foundation.enquiries SET status='Converted',application_id=$2,revision=revision+1,updated_at=now() WHERE id=$1",[id,app.id]);
  await enquiryEvent(db,u,id,'converted_to_draft',consent);
 }else missing();
 return '/admin/enquiries/'+id;
}
async function customerProperties(db,u){
 return (await propertiesFor(db,u,'admin')).filter(h=>h.can_manage||h.can_invite||h.can_finance);
}
export async function customersPage(db,ctx,url,id){
 const homes=await customerProperties(db,ctx.user),ids=homes.map(h=>h.id);
 const q=(url.searchParams.get('q')??'').trim().slice(0,100);
 const customers=await rows(db,"SELECT DISTINCT c.id,c.name,c.reference,o.name AS organisation FROM foundation.customers c LEFT JOIN foundation.organisations o ON o.id=c.organisation_id WHERE EXISTS(SELECT 1 FROM foundation.property_parties p WHERE p.customer_id=c.id AND p.property_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM foundation.portfolios f JOIN foundation.portfolio_properties p ON p.portfolio_id=f.id WHERE f.customer_id=c.id AND p.property_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM foundation.occupancies o WHERE o.customer_id=c.id AND o.property_id=ANY($1::uuid[])) ORDER BY c.name",[ids]);
 if(id){
  const c=customers.find(x=>x.id===id);if(!c)missing();
  const [parties,portfolios,occupants,enrolments,finance]=await Promise.all([
   rows(db,'SELECT p.property_id,p.relationship,p.starts::text,p.ends::text FROM foundation.property_parties p WHERE p.customer_id=$1 AND p.property_id=ANY($2::uuid[])',[id,ids]),
   rows(db,'SELECT f.name,p.property_id FROM foundation.portfolios f JOIN foundation.portfolio_properties p ON p.portfolio_id=f.id WHERE f.customer_id=$1 AND p.property_id=ANY($2::uuid[])',[id,ids]),
   rows(db,'SELECT o.property_id,t.label,o.relationship,o.starts::text,o.ends::text FROM foundation.occupancies o JOIN portal.tenancies t ON t.id=o.tenancy_id WHERE o.customer_id=$1 AND o.property_id=ANY($2::uuid[])',[id,ids]),
   rows(db,'SELECT e.property_id,q.title,e.starts::text,e.ends::text FROM foundation.enrolments e JOIN portal.quote_catalogue q ON q.id=e.product_id WHERE e.customer_id=$1 AND e.property_id=ANY($2::uuid[])',[id,ids]),
   rows(db,'SELECT o.reference,o.property_id,o.due_on::text,o.cents FROM foundation.obligations o WHERE o.customer_id=$1 AND o.property_id=ANY($2::uuid[]) ORDER BY o.due_on',[id,homes.filter(h=>h.can_finance).map(h=>h.id)])
  ]);
  const names=new Map(homes.map(h=>[h.id,h.label]));
  const property=(pid)=>link('/admin/properties/'+pid,names.get(pid));
  return shell(ctx,c.name,link('/admin/customers','Return to customer register')+panel('Customer record','<p>'+esc(c.reference+(c.organisation?' · '+c.organisation:''))+'</p>')+
   panel('Property relationships',rowsView(parties,'No authorised property relationships.',p=>'<div>'+property(p.property_id)+'<small>'+esc(p.relationship+' · '+p.starts+' – '+(p.ends??'Current'))+'</small></div>'))+
   panel('Portfolios',rowsView(portfolios,'No authorised portfolio properties.',p=>'<div><strong>'+esc(p.name)+'</strong><small>'+property(p.property_id)+'</small></div>'))+
   panel('Occupancy relationships',rowsView(occupants,'No authorised occupancy records.',o=>'<div>'+property(o.property_id)+'<small>'+esc(o.label+' · '+o.relationship+' · '+o.starts+' – '+(o.ends??'Current'))+'</small></div>'))+
   panel('Service enrolments',rowsView(enrolments,'No authorised service enrolments.',e=>'<div>'+property(e.property_id)+'<small>'+esc(e.title+' · '+e.starts+' – '+(e.ends??'Current'))+'</small></div>'))+
   (homes.some(h=>h.can_finance)?panel('Financial references',rowsView(finance,'No authorised financial references.',o=>'<div>'+property(o.property_id)+'<small>'+esc(o.reference+' · '+o.due_on+' · '+money(o.cents))+'</small></div>')):''));
 }
 return shell(ctx,'Customer register',panel('Clients, organisations and occupants','<form method="get" action="/admin/customers" class="filter-form"><label>Find customer<input name="q" value="'+esc(q)+'" maxlength="100"></label><button class="primary">Search</button></form>'+rowsView(customers.filter(c=>(c.name+' '+c.reference+' '+(c.organisation??'')).toLowerCase().includes(q.toLowerCase())).slice(0,100),'No authorised customers.',c=>'<div>'+link('/admin/customers/'+c.id,c.name)+'<small>'+esc(c.reference+' · '+(c.organisation??'Individual'))+'</small></div>')));
}
export async function propertyRelationships(db,ctx,h){
 if(!h.can_manage&&!h.can_invite&&!h.can_finance)return '';
 const [people,portfolios,assets,occupancies,enrolments,finance]=await Promise.all([
  rows(db,'SELECT c.id,c.name,p.relationship,p.starts::text,p.ends::text FROM foundation.property_parties p JOIN foundation.customers c ON c.id=p.customer_id WHERE p.property_id=$1 ORDER BY p.starts DESC',[h.id]),
  rows(db,'SELECT f.name,c.id,c.name AS customer FROM foundation.portfolio_properties p JOIN foundation.portfolios f ON f.id=p.portfolio_id JOIN foundation.customers c ON c.id=f.customer_id WHERE p.property_id=$1',[h.id]),
  rows(db,'SELECT reference,name,kind FROM foundation.assets WHERE property_id=$1 ORDER BY name',[h.id]),
  rows(db,'SELECT c.id,c.name,t.label,o.relationship,o.starts::text,o.ends::text FROM foundation.occupancies o JOIN portal.tenancies t ON t.id=o.tenancy_id JOIN foundation.customers c ON c.id=o.customer_id WHERE o.property_id=$1 ORDER BY o.starts DESC',[h.id]),
  rows(db,'SELECT c.name,q.title,e.starts::text,e.ends::text FROM foundation.enrolments e JOIN foundation.customers c ON c.id=e.customer_id JOIN portal.quote_catalogue q ON q.id=e.product_id WHERE e.property_id=$1',[h.id]),
  h.can_finance?rows(db,'SELECT o.reference,c.name,o.due_on::text,o.cents,COALESCE(sum(a.cents),0)::bigint AS allocated FROM foundation.obligations o JOIN foundation.customers c ON c.id=o.customer_id LEFT JOIN foundation.allocation_refs a ON a.obligation_id=o.id AND a.property_id=o.property_id WHERE o.property_id=$1 GROUP BY o.id,c.name ORDER BY o.due_on',[h.id]):[]
 ]);
 return panel('Customer and portfolio relationships',rowsView(people,'No recorded relationships.',p=>'<div>'+link('/admin/customers/'+p.id,p.name)+'<small>'+esc(p.relationship+' · '+p.starts+' – '+(p.ends??'Current'))+'</small></div>')+rowsView(portfolios,'No portfolio records.',p=>'<div><strong>'+esc(p.name)+'</strong><small>'+link('/admin/customers/'+p.id,p.customer)+'</small></div>'))+
 panel('Asset register',dataTable('Property assets',['Reference','Asset','Type'],assets.map(a=>[a.reference,a.name,a.kind])))+
 panel('Occupancy register',rowsView(occupancies,'No occupancy records.',o=>'<div>'+link('/admin/customers/'+o.id,o.name)+'<small>'+esc(o.label+' · '+o.relationship+' · '+o.starts+' – '+(o.ends??'Current'))+'</small></div>'))+
 panel('Service enrolments',dataTable('Recorded enrolments',['Customer','Service','From','To'],enrolments.map(e=>[e.name,e.title,e.starts,e.ends??'Current'])))+
 (h.can_finance?panel('Financial references',dataTable('Recorded obligations (not a settlement ledger)',['Reference','Customer','Due','Amount','Allocated'],finance.map(x=>[x.reference,x.name,x.due_on,money(x.cents),money(x.allocated)]))):'');
}
