// Development-only Phase 2 extension of the authoritative shared request model.
import { categories, priorities, statuses, teams, field, choice } from '../tenant-portal/domain.mjs';
import { tickets, ticket, propertiesFor } from './access.mjs';
import { accessAdmin } from './account-access.mjs';
import { rows, one, fail, missing, uuid, audit } from './db.mjs';
import { changeRequest } from './operations.mjs';
import { shell, panel, rowsView, empty, esc, link, form, select, textField, status, date, ticketList, visitsList, approvalList, dataTable } from './views.mjs';
import { approvals } from './access.mjs';

const active = r => !['Resolved','Closed'].includes(r.status);
const requireStaff = u => { if (!u?.mfa) missing(); };
const categoriesForRules = [...Object.keys(categories), 'Client support', 'Service instruction'];
const queues = ['all','mine','unassigned','overdue','followup','revoked','urgent','unanswered'];
const event = async (db,u,id,name,details={}) => {
  await db.query('INSERT INTO foundation.ticket_events(request_id,actor,event,details) VALUES($1,$2,$3,$4)',[id,u.id,name,JSON.stringify(details)]);
  await audit(db,u.id,name,id);
};
const touch = (db,id) => db.query('UPDATE portal.requests SET revision=revision+1,updated=now() WHERE id=$1',[id]);
const revision = (r,f) => { if (String(r.revision)!==f.get('revision')) fail(409,'This record has changed. Reload before saving.'); };
const validId = v => uuid(v) ? v : fail(400,'Select a valid record.');
const due = v => v && new Date(v).getTime() <= Date.now();
const filters = get => {
 const allowed=(v,options,fallback='')=>options.includes(v)?v:fallback;
 return { q:String(get('q')??'').trim().slice(0,120), status:allowed(get('status'),statuses),
   team:allowed(get('team'),teams), category:allowed(get('category'),categoriesForRules), priority:allowed(get('priority'),priorities), queue:allowed(get('queue'),queues,'all') };
};
const fquery = f => new URLSearchParams(f).toString();

export async function routeNewRequest(db,u,id) {
 const r=await one(db,'SELECT * FROM portal.requests WHERE id=$1',[id]);
 if(!r) missing();
 const rule=await one(db,'SELECT * FROM foundation.routing_rules WHERE property_id=$1 AND category=$2 AND priority=$3 ORDER BY version DESC LIMIT 1',[r.property_id,r.category,r.priority]);
 if(!rule?.enabled) return;
 await db.query('UPDATE portal.requests SET team=$2 WHERE id=$1',[id,rule.team]);
 await db.query("INSERT INTO foundation.ticket_controls(request_id,response_due,rule_id) VALUES($1,$2::timestamptz+make_interval(mins=>$3),$4)",[id,r.created,rule.response_minutes,rule.id]);
 await event(db,u,id,'request_routed',{team:rule.team,rule:rule.id,response_minutes:rule.response_minutes});
}
export async function activeEditor(db,id){
 return one(db,"SELECT s.account_id,s.expires_at,a.label FROM foundation.ticket_edit_sessions s JOIN portal.accounts a ON a.id=s.account_id JOIN portal.requests r ON r.id=s.request_id JOIN portal.property_access g ON g.property_id=r.property_id AND g.account_id=s.account_id AND g.role='admin' WHERE s.request_id=$1 AND s.expires_at>now() AND a.enabled AND g.can_manage AND (NOT r.sensitive OR g.can_sensitive)",[id]);
}
export async function checkEditor(db,u,id){
 const session=await activeEditor(db,id);
 if(session&&session.account_id!==u.id)fail(409,'Another authorised staff member is editing this request. Reload or wait until their editing session expires.');
}
export async function recordStaffResponse(db,u,id,audience) {
 if(!['tenant','client'].includes(audience)) return;
 const result=await db.query('UPDATE foundation.ticket_controls SET first_response_at=now() WHERE request_id=$1 AND first_response_at IS NULL AND response_due IS NOT NULL RETURNING request_id',[id]);
 if(result.rowCount) await event(db,u,id,'first_staff_response');
}

async function controls(db,u,list) {
 const ids=list.map(r=>r.id);
 if(!ids.length) return [];
 const records=await rows(db,
  "SELECT c.*,a.label AS assignee_name, (a.enabled AND EXISTS(SELECT 1 FROM portal.property_access g WHERE g.account_id=c.assignee AND g.property_id=r.property_id AND g.role='admin' AND g.can_manage AND (NOT r.sensitive OR g.can_sensitive))) AS assignment_valid FROM foundation.ticket_controls c JOIN portal.requests r ON r.id=c.request_id LEFT JOIN portal.accounts a ON a.id=c.assignee WHERE c.request_id=ANY($1::uuid[])",[ids]);
 const map=new Map(records.map(c=>[c.request_id,c]));
 return list.map(r=>({...r,...map.get(r.id),id:r.id}));
}
function queueMatch(r,u,q) {
 if(q==='all')return true;
 if(!active(r))return false;
 if(q==='mine')return r.assignee===u.id&&r.assignment_valid;
 if(q==='unassigned')return !r.assignee;
 if(q==='overdue')return !r.first_response_at&&due(r.response_due);
 if(q==='followup')return due(r.followup_at);
 if(q==='revoked')return Boolean(r.assignee&&!r.assignment_valid);
 if(q==='urgent')return r.priority==='Urgent'&&!r.urgent_ack;
 if(q==='unanswered')return !r.first_response_at&&r.status==='Received';
 return false;
}
const opsList = list => rowsView(list,'No matching requests.',r=>
 '<div>'+link('/admin/requests/'+r.id,r.subject)+'<small>'+esc(r.ref+' · '+r.property+' · '+r.team)+'</small><small>'+
 esc(r.assignee?(r.assignment_valid?r.assignee_name:'Assignment requires review'):'Unassigned')+
 (r.response_due?' · Response target '+esc(date(r.response_due)):'')+
 (r.followup_at?' · Follow-up '+esc(date(r.followup_at)):'')+
 '</small></div><div>'+status(r.status)+(!r.first_response_at&&due(r.response_due)&&active(r)?status('Overdue'):'')+'</div>');
const metrics = items => '<div class="metrics">'+items.map(([label,n,url])=>'<a class="metric" href="'+esc(url)+'"><strong>'+esc(n)+'</strong><span>'+esc(label)+'</span></a>').join('')+'</div>';

export async function adminToday(db,ctx) {
 const u=ctx.user;requireStaff(u);
 const list=await controls(db,u,await tickets(db,u,'admin'));
 const open=list.filter(active), byQueue=q=>list.filter(r=>queueMatch(r,u,q));
 const ids=list.map(r=>r.id);
 const [visits,decisions,exceptions,trend]=await Promise.all([
  rows(db,'SELECT a.*,p.label AS property FROM portal.appointments a JOIN portal.requests r ON r.id=a.request_id JOIN portal.properties p ON p.id=r.property_id WHERE a.request_id=ANY($1::uuid[]) AND a.active AND a.ends>now() ORDER BY a.starts LIMIT 8',[ids]),
  approvals(db,u,'admin'),
  rows(db,"SELECT request_id, count(*)::int AS n FROM portal.outbox WHERE request_id=ANY($1::uuid[]) AND state='dead_letter' GROUP BY request_id",[ids]),
  rows(db,`WITH weeks AS (SELECT generate_series(date_trunc('week',now() AT TIME ZONE 'Australia/Perth')-interval '3 weeks',date_trunc('week',now() AT TIME ZONE 'Australia/Perth'),interval '1 week') AS start_at) SELECT to_char(w.start_at,'DD Mon YYYY') AS week,(SELECT count(*)::int FROM portal.requests r WHERE r.id=ANY($1::uuid[]) AND r.created AT TIME ZONE 'Australia/Perth'>=w.start_at AND r.created AT TIME ZONE 'Australia/Perth'<w.start_at+interval '1 week') AS opened,(SELECT count(DISTINCT e.request_id)::int FROM foundation.ticket_events e WHERE e.request_id=ANY($1::uuid[]) AND e.event='status_transition' AND e.details->>'next' IN ('Resolved','Closed') AND e.created_at AT TIME ZONE 'Australia/Perth'>=w.start_at AND e.created_at AT TIME ZONE 'Australia/Perth'<w.start_at+interval '1 week') AS resolved FROM weeks w ORDER BY w.start_at`,[ids])
 ]);
 const exceptionIds=new Set(exceptions.map(x=>x.request_id));
 return shell(ctx,'Today',
  metrics([['Open requests',open.length,'/admin/requests'],['My tasks',byQueue('mine').length,'/admin/requests?queue=mine'],['Unassigned',byQueue('unassigned').length,'/admin/requests?queue=unassigned'],['Overdue responses',byQueue('overdue').length,'/admin/requests?queue=overdue'],['Follow-ups due',byQueue('followup').length,'/admin/requests?queue=followup'],['Assignments to review',byQueue('revoked').length,'/admin/requests?queue=revoked']])+
  panel('Urgent and newly received',opsList(open.filter(r=>r.priority==='Urgent'||r.status==='Received').slice(0,8)))+
  panel('My task queue',opsList(byQueue('mine').slice(0,8)))+
  panel('Overdue responses and follow-ups',opsList(open.filter(r=>queueMatch(r,u,'overdue')||queueMatch(r,u,'followup')).slice(0,8)))+
  panel('Operational exceptions',link('/admin/exceptions','Open exception register')+opsList(list.filter(r=>exceptionIds.has(r.id)||queueMatch(r,u,'revoked')).slice(0,8)))+
  panel('Team workload',dataTable('Visible requests by team',['Team','Open','Unassigned','Overdue'],teams.map(team=>{const t=open.filter(r=>r.team===team);return [team,t.length,t.filter(r=>!r.assignee).length,t.filter(r=>queueMatch(r,u,'overdue')).length];})))+
  panel('First-response performance (visible requests)',dataTable('Response targets by current team',['Team','Measured responses','Within target','Late'],teams.map(team=>{const t=list.filter(r=>r.team===team&&r.first_response_at&&r.response_due);const onTime=t.filter(r=>new Date(r.first_response_at)<=new Date(r.response_due)).length;return [team,t.length,onTime,t.length-onTime];})))+
  panel('Decisions awaiting review',approvalList('admin',decisions.filter(a=>a.status==='Pending').slice(0,8)))+
  panel('Four-week request trends','<p>Resolution counts include recorded Phase 2 transitions only; historical transitions are not reconstructed.</p>'+dataTable('Visible request activity by week',['Week beginning','New requests','Recorded resolutions or closures'],trend.map(w=>[w.week,w.opened,w.resolved])))+
  panel('Recent request activity',opsList([...list].sort((a,b)=>new Date(b.updated)-new Date(a.updated)).slice(0,8)))+
  panel('Upcoming appointments',visitsList('admin',visits)));
}
export async function adminInbox(db,ctx,url) {
 const u=ctx.user;requireStaff(u);
 const f=filters(k=>url.searchParams.get(k));
 const list=await controls(db,u,await tickets(db,u,'admin',{search:f.q,status:f.status}));
 const matches=list.filter(r=>(!f.team||r.team===f.team)&&(!f.category||r.category===f.category)&&(!f.priority||r.priority===f.priority)&&queueMatch(r,u,f.queue));
 const raw=Number(url.searchParams.get('page')||1);
 const page=Number.isSafeInteger(raw)?Math.max(1,Math.min(raw,100000)):1;
 const view=await rows(db,'SELECT id,name,filters FROM foundation.ticket_views WHERE account_id=$1 ORDER BY name',[u.id]);
 const filterForm='<form class="filter-form" method="get" action="/admin/requests"><label>Find a request<input type="search" maxlength="120" name="q" value="'+esc(f.q)+'"></label>'+
 select('status','Status',[['','All statuses'],...statuses],f.status)+select('team','Team',[['','All teams'],...teams],f.team)+
 select('category','Category',[['','All categories'],...categoriesForRules],f.category)+select('priority','Priority',[['','All priorities'],...priorities],f.priority)+select('queue','Queue',[['all','All requests'],['urgent','Urgent awaiting acknowledgement'],['unanswered','New unanswered requests'],['mine','My tasks'],['unassigned','Unassigned'],['overdue','Overdue responses'],['followup','Follow-ups due'],['revoked','Assignments to review']],f.queue)+
 '<button type="submit" class="primary">Filter</button></form>';
 const pages='<nav class="actions" aria-label="Register pages">'+(page>1?link('/admin/requests?'+fquery({...f,page:page-1}),'Previous page'):'')+(matches.length>page*25?link('/admin/requests?'+fquery({...f,page:page+1}),'Next page'):'')+'</nav>';
 return shell(ctx,'Ticket inbox',panel('Saved views',
  rowsView(view,'No saved views.',x=>'<div>'+link('/admin/requests?'+fquery(filters(k=>x.filters[k])),x.name)+'</div>'+form(u,'/admin/operations/delete-view','','Delete view',{fields:{view:x.id}}))+
  form(u,'/admin/operations/save-view',textField('name','Name this filtered view',{max:80}),'Save current view',{fields:f}))+
  panel('Register',filterForm+'<p>'+matches.length+' matching requests.</p>'+opsList(matches.slice((page-1)*25,page*25))+pages));
}

async function assignees(db,r) {
 return rows(db,"SELECT a.id,a.label FROM portal.property_access g JOIN portal.accounts a ON a.id=g.account_id WHERE g.property_id=$1 AND g.role='admin' AND g.can_manage AND a.enabled AND (NOT $2 OR g.can_sensitive) ORDER BY a.label,a.id",[r.property_id,r.sensitive]);
}
async function templates(db,property) {
 return rows(db,'SELECT * FROM (SELECT DISTINCT ON(title) * FROM foundation.response_templates WHERE property_id=$1 ORDER BY title,version DESC) t WHERE enabled ORDER BY title',[property]);
}
export async function ticketOperationsPanel(db,ctx,r) {
 const u=ctx.user;requireStaff(u);
 const [control]=await controls(db,u,[r]);
 const confidential=await one(db,"SELECT can_sensitive FROM portal.property_access WHERE account_id=$1 AND property_id=$2 AND role='admin'",[u.id,r.property_id]);
 const [history,all,relations,editor]=await Promise.all([
  rows(db,'SELECT e.event,e.created_at,a.label FROM foundation.ticket_events e JOIN portal.accounts a ON a.id=e.actor WHERE request_id=$1 ORDER BY e.id DESC LIMIT 30',[r.id]),
  tickets(db,u,'admin',{property:r.property_id}),
  rows(db,'SELECT CASE WHEN left_id=$1 THEN right_id ELSE left_id END AS target,kind FROM foundation.ticket_links WHERE left_id=$1 OR right_id=$1',[r.id]),
  activeEditor(db,r.id)
 ]);
 const visible=all.filter(x=>x.id!==r.id);
 const byId=new Map(visible.map(x=>[x.id,x]));
 const linked=relations.filter(x=>byId.has(x.target));
 const candidates=visible.filter(x=>x.subject.trim().toLowerCase()===r.subject.trim().toLowerCase()&&x.category===r.category&&active(x)&&!linked.some(l=>l.target===x.id));
 const f=(command,body,label,fields={})=>form(u,'/admin/requests/'+r.id+'/ops-'+command,body,label,{revision:r.revision,fields});
 const facts='<dl class="facts"><div><dt>Assigned staff</dt><dd>'+esc(control.assignee?(control.assignment_valid?control.assignee_name:'Assignment requires review'):'Unassigned')+'</dd></div><div><dt>First-response target</dt><dd>'+esc(control.response_due?date(control.response_due):'No configured target')+'</dd></div><div><dt>First response</dt><dd>'+esc(control.first_response_at?date(control.first_response_at):'Not recorded')+'</dd></div><div><dt>Follow-up</dt><dd>'+esc(control.followup_at?date(control.followup_at):'Not scheduled')+'</dd></div></dl>';
 let actions='';
 if(editor)actions+='<p>'+esc('Editing session: '+editor.label+' until '+date(editor.expires_at))+'</p>';
 if(r.can_manage&&active(r)){
  if(!editor||editor.account_id===u.id)actions+=f('claim','','Reserve editing for five minutes')+(editor?f('release','','Release editing session'):'');
  if(editor&&editor.account_id!==u.id)actions+='<p>Another staff member holds the editing session. Changing this record is temporarily restricted.</p>';
  const people=await assignees(db,r);
  actions+=f('assign',select('assignee','Responsible staff',[['none','Unassigned'],...people.map(x=>[x.id,x.label])],control.assignee||'none'),'Save assignment');
  actions+=f('followup',textField('when','Follow-up date and time (Perth)',{type:'datetime-local',required:false}),'Save or clear follow-up');
  if(confidential?.can_sensitive&&r.source==='tenant'&&!r.shared_client&&!r.sensitive)actions+=f('confidential',textField('reason','Confidential escalation rationale',{max:1000}),'Restrict to confidential support');
  if(visible.length)actions+=f('link',select('target','Related request',visible.map(x=>[x.id,x.ref+' · '+x.subject]))+select('kind','Relationship',['Related','Possible duplicate']),'Link request');
  const available=await templates(db,r.property_id);
  if(available.length){
   actions+='<details><summary>Approved response templates</summary>'+available.map(t=>'<article><strong>'+esc(t.title)+'</strong><p class="preserve">'+esc(t.body)+'</p>'+f('template',select('audience','Visible to',[[r.source,r.source==='tenant'?'Tenant and staff':'Client and staff'],...(r.source==='tenant'&&r.shared_client?[['client','Client and staff']]:[]),['staff','Staff only']]),'Send this template',{template:t.id})+'</article>').join('')+'</details>';
  }
 }
 return panel('Operational control',facts+actions+
  '<h3>Linked requests</h3>'+rowsView(linked,'No linked requests.',x=>'<div>'+link('/admin/requests/'+x.target,byId.get(x.target).ref+' · '+byId.get(x.target).subject)+'<small>'+esc(x.kind)+'</small></div>')+
  '<h3>Possible duplicates</h3>'+ticketList('admin',candidates)+
  '<h3>Operational history</h3>'+rowsView(history,'No operational control events.',x=>'<div><strong>'+esc(x.event.replaceAll('_',' '))+'</strong><small>'+esc(x.label+' · '+date(x.created_at))+'</small></div>'));
}
export async function changeTicketOperations(db,u,id,action,data) {
 requireStaff(u);
 const r=await ticket(db,u,'admin',id,true);
 if(!r.can_manage||!active(r))missing();
 revision(r,data);
 await checkEditor(db,u,id);
 if(action==='claim'){
  await db.query("INSERT INTO foundation.ticket_edit_sessions(request_id,account_id,acquired_at,expires_at) VALUES($1,$2,now(),now()+interval '5 minutes') ON CONFLICT(request_id) DO UPDATE SET account_id=excluded.account_id,acquired_at=excluded.acquired_at,expires_at=excluded.expires_at",[id,u.id]);
  await event(db,u,id,'edit_session_claimed');
 }else if(action==='release'){
  if(!(await db.query('DELETE FROM foundation.ticket_edit_sessions WHERE request_id=$1 AND account_id=$2',[id,u.id])).rowCount)missing();
  await event(db,u,id,'edit_session_released');
 }else if(action==='assign'){
  const value=data.get('assignee'), target=value==='none'?null:validId(value);
  if(target&&!(await assignees(db,r)).some(a=>a.id===target))missing();
  const previous=await one(db,'SELECT assignee FROM foundation.ticket_controls WHERE request_id=$1',[id]);
  await db.query('INSERT INTO foundation.ticket_controls(request_id,assignee) VALUES($1,$2) ON CONFLICT(request_id) DO UPDATE SET assignee=excluded.assignee',[id,target]);
  await event(db,u,id,'assignment_changed',{previous:previous?.assignee??null,next:target});
 }else if(action==='confidential'){
  const g=await one(db,"SELECT can_sensitive FROM portal.property_access WHERE account_id=$1 AND property_id=$2 AND role='admin' FOR SHARE",[u.id,r.property_id]);
  if(!g?.can_sensitive||r.source!=='tenant'||r.shared_client||r.sensitive)missing();
  if(await one(db,"SELECT id FROM portal.approvals WHERE request_id=$1 LIMIT 1",[id])||await one(db,"SELECT id FROM portal.messages WHERE request_id=$1 AND audience='client' LIMIT 1",[id]))fail(409,'A previously shared case requires separate confidential review.');
  await db.query('UPDATE portal.requests SET sensitive=true WHERE id=$1',[id]);
  await event(db,u,id,'confidential_escalation',{reason:field(data.get('reason'),'Escalation rationale',1000)});
 }else if(action==='followup'){
  const raw=data.get('when')||'';
  if(raw&&!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(raw))fail(400,'Enter a valid Perth date and time.');
  const when=raw?new Date(raw+':00+08:00'):null;
  if(when&&(!Number.isFinite(when.getTime())||when<=new Date()))fail(400,'Choose a future follow-up.');
  await db.query('INSERT INTO foundation.ticket_controls(request_id,followup_at) VALUES($1,$2) ON CONFLICT(request_id) DO UPDATE SET followup_at=excluded.followup_at',[id,when]);
  await event(db,u,id,'followup_changed',{when:when?.toISOString()??null});
 }else if(action==='link'){
  const target=validId(data.get('target'));
  const other=await ticket(db,u,'admin',target);
  if(target===id||other.property_id!==r.property_id||!other.can_manage)missing();
  const kind=choice(data.get('kind'),['Related','Possible duplicate'],'relationship');
  const [left,right]=[id,target].sort();
  const added=await db.query('INSERT INTO foundation.ticket_links(left_id,right_id,property_id,kind,author) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[left,right,r.property_id,kind,u.id]);
  if(!added.rowCount)fail(409,'These requests are already linked.');
  await event(db,u,id,'request_linked',{target,kind});
 }else if(action==='template'){
  const t=(await templates(db,r.property_id)).find(x=>x.id===data.get('template'));
  if(!t)missing();
  data.set('message',t.body);
  await changeRequest(db,u,'admin',id,'reply',data,{phase2:true});
  await recordStaffResponse(db,u,id,data.get('audience'));
  await event(db,u,id,'template_sent',{template:t.id});
  return '/admin/requests/'+id;
 }else missing();
 await touch(db,id);
 return '/admin/requests/'+id;
}

async function configProperties(db,u) {
 if(!await accessAdmin(db,u))missing();
 return rows(db,'SELECT p.id,p.label FROM foundation.access_scopes s JOIN portal.properties p ON p.id=s.property_id WHERE s.administrator=$1 ORDER BY p.label',[u.id]);
}
export async function adminConfiguration(db,ctx) {
 const u=ctx.user,homes=await configProperties(db,u);
 const ids=homes.map(x=>x.id),opts=homes.map(x=>[x.id,x.label]);
 const [rules,templates]=await Promise.all([
  rows(db,'SELECT DISTINCT ON(r.property_id,r.category,r.priority) r.*,p.label AS property FROM foundation.routing_rules r JOIN portal.properties p ON p.id=r.property_id WHERE r.property_id=ANY($1::uuid[]) ORDER BY r.property_id,r.category,r.priority,r.version DESC',[ids]),
  rows(db,'SELECT DISTINCT ON(t.property_id,t.title) t.*,p.label AS property FROM foundation.response_templates t JOIN portal.properties p ON p.id=t.property_id WHERE t.property_id=ANY($1::uuid[]) ORDER BY t.property_id,t.title,t.version DESC',[ids])
 ]);
 const picker=()=>select('property','Property',opts);
 const ruleForm=(r=null)=>form(u,'/admin/operations/rule',
  (r?'<p>'+esc(r.property+' · '+r.category+' · '+r.priority+' · v'+r.version)+'</p>':picker()+select('category','Request category',categoriesForRules)+select('priority','Priority',priorities))+
  select('team','Responsible team',teams,r?.team??'Unassigned')+textField('minutes','First-response target (minutes)',{type:'number',max:5})+select('enabled','Policy',['Enabled','Disabled'],r?.enabled?'Enabled':'Disabled'),
  r?'Publish new version':'Create routing rule',{fields:r?{property:r.property_id,category:r.category,priority:r.priority,version:r.version}:{version:'0'}});
 const templateForm=(t=null)=>form(u,'/admin/operations/template',
  (t?'<p>'+esc(t.property+' · '+t.title+' · v'+t.version)+'</p>':picker()+textField('title','Template name',{max:80}))+
  textField('body','Response text',{type:'textarea',max:2000})+select('enabled','Availability',['Enabled','Disabled'],t?.enabled?'Enabled':'Disabled'),
  t?'Publish new version':'Create response template',{fields:t?{property:t.property_id,title:t.title,version:t.version}:{version:'0'}});
 return shell(ctx,'Operational configuration',panel('Development policies','<p>Rules apply to new requests only. No default response-time commitment or live communication is activated. Existing versions are retained.</p>')+
 panel('Routing and first-response targets',homes.length?ruleForm()+rowsView(rules,'No configured rules.',r=>'<div><strong>'+esc(r.team+' · '+r.response_minutes+' minutes · '+(r.enabled?'Enabled':'Disabled'))+'</strong>'+ruleForm(r)+'</div>'):empty('No properties assigned for configuration.'))+
 panel('Response templates',homes.length?templateForm()+rowsView(templates,'No configured templates.',t=>'<div><p class="preserve">'+esc(t.body)+'</p>'+templateForm(t)+'</div>'):empty('No properties assigned for configuration.')));
}
export async function changeAdminOperations(db,u,action,data) {
 requireStaff(u);
 if(action==='save-view'){
  const name=field(data.get('name'),'View name',80);
  const f=filters(k=>data.get(k));
  if(!(await db.query('INSERT INTO foundation.ticket_views(account_id,name,filters) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[u.id,name,JSON.stringify(f)])).rowCount)fail(409,'A saved view with this name already exists.');
  return '/admin/requests?'+fquery(f);
 }
 if(action==='delete-view'){
  if(!(await db.query('DELETE FROM foundation.ticket_views WHERE account_id=$1 AND id=$2',[u.id,validId(data.get('view'))])).rowCount)missing();
  return '/admin/requests';
 }
 const property=validId(data.get('property'));
 if(!(await configProperties(db,u)).some(x=>x.id===property))missing();
 // Serialize policy revisions per property; only immutable versions are added.
 await db.query('SELECT id FROM portal.properties WHERE id=$1 FOR UPDATE',[property]);
 const expected=data.get('version'), enabled=choice(data.get('enabled'),['Enabled','Disabled'],'policy state')==='Enabled';
 if(action==='rule'){
  const category=choice(data.get('category'),categoriesForRules,'category'),priority=choice(data.get('priority'),priorities,'priority'),team=choice(data.get('team'),teams,'team');
  const raw=data.get('minutes'),minutes=Number(raw);
  if(!/^\d{1,5}$/.test(raw||'')||minutes<1||minutes>43200)fail(400,'Enter a response target between 1 and 43,200 minutes.');
  const current=await one(db,'SELECT version FROM foundation.routing_rules WHERE property_id=$1 AND category=$2 AND priority=$3 ORDER BY version DESC LIMIT 1',[property,category,priority]);
  const version=current?.version??0;if(String(version)!==expected)fail(409,'This policy has changed. Reload before saving.');
  const created=await one(db,'INSERT INTO foundation.routing_rules(property_id,category,priority,version,team,response_minutes,enabled,author) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[property,category,priority,version+1,team,minutes,enabled,u.id]);
  await audit(db,u.id,'routing_policy_published',created.id);
 }else if(action==='template'){
  const title=field(data.get('title'),'Template name',80),body=field(data.get('body'),'Response text',2000);
  const current=await one(db,'SELECT version FROM foundation.response_templates WHERE property_id=$1 AND title=$2 ORDER BY version DESC LIMIT 1',[property,title]);
  const version=current?.version??0;if(String(version)!==expected)fail(409,'This template has changed. Reload before saving.');
  const created=await one(db,'INSERT INTO foundation.response_templates(property_id,title,body,version,enabled,author) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[property,title,body,version+1,enabled,u.id]);
  await audit(db,u.id,'response_template_published',created.id);
 }else missing();
 return '/admin/operations';
}
