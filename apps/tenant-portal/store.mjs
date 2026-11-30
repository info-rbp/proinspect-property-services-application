import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { PortalError, completed, transitions, choice, field, priorities, teams, attachmentType, urgentKinds } from "./domain.mjs";
const now=()=>new Date().toISOString();
const hash=s=>createHash("sha256").update(s).digest("hex");
const secret=()=>randomBytes(32).toString("base64url");
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&/^[A-Za-z0-9_-]{43}$/.test(a)&&/^[A-Za-z0-9_-]{43}$/.test(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const denied=()=>new PortalError(404,"Request or record not found.");
const schema=String.raw
`
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('tenant','admin')), enabled INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS tenancies(id TEXT PRIMARY KEY, property TEXT NOT NULL, manager TEXT NOT NULL, active INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS memberships(user_id TEXT REFERENCES users(id), tenancy_id TEXT REFERENCES tenancies(id), active INTEGER NOT NULL, PRIMARY KEY(user_id,tenancy_id));
 CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,ref TEXT UNIQUE,owner_id TEXT NOT NULL REFERENCES users(id),tenancy_id TEXT NOT NULL REFERENCES tenancies(id),category TEXT NOT NULL,subtype TEXT NOT NULL,context TEXT NOT NULL,preference TEXT NOT NULL,title TEXT NOT NULL,priority TEXT NOT NULL,status TEXT NOT NULL,assigned TEXT NOT NULL DEFAULT 'Unassigned',nonce TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,UNIQUE(owner_id,nonce));
 CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES tickets(id),author_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('tenant','public','note')),body TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES tickets(id),uploader_id TEXT NOT NULL REFERENCES users(id),filename TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,state TEXT NOT NULL CHECK(state IN ('quarantined','released','rejected')),review_reference TEXT,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,tenancy_id TEXT NOT NULL REFERENCES tenancies(id),title TEXT NOT NULL,body TEXT NOT NULL,issued INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS document_grants(user_id TEXT REFERENCES users(id),document_id TEXT REFERENCES documents(id),PRIMARY KEY(user_id,document_id));
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES tickets(id),actor_id TEXT NOT NULL REFERENCES users(id),event TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES tickets(id),event TEXT NOT NULL,recipient_id TEXT REFERENCES users(id),state TEXT NOT NULL DEFAULT 'pending',created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS work_orders(id TEXT PRIMARY KEY,ticket_id TEXT UNIQUE NOT NULL REFERENCES tickets(id),approved_by TEXT NOT NULL REFERENCES users(id),state TEXT NOT NULL DEFAULT 'reviewed-local',created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS staff_grants(user_id TEXT NOT NULL REFERENCES users(id),tenancy_id TEXT NOT NULL REFERENCES tenancies(id),can_manage INTEGER NOT NULL,can_sensitive INTEGER NOT NULL,PRIMARY KEY(user_id,tenancy_id));
 CREATE TABLE IF NOT EXISTS tenancy_info(tenancy_id TEXT PRIMARY KEY REFERENCES tenancies(id),starts TEXT,ends TEXT,agreement_type TEXT,contact_label TEXT,contact_channel TEXT,after_hours TEXT,verified_at TEXT);
 CREATE TABLE IF NOT EXISTS appointments(id TEXT PRIMARY KEY,tenancy_id TEXT NOT NULL REFERENCES tenancies(id),title TEXT NOT NULL,starts TEXT NOT NULL,ends TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('confirmed','completed','cancelled')),instructions TEXT NOT NULL,attending_org TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS appointment_grants(user_id TEXT REFERENCES users(id),appointment_id TEXT REFERENCES appointments(id),PRIMARY KEY(user_id,appointment_id));
 CREATE TABLE IF NOT EXISTS appointment_responses(appointment_id TEXT REFERENCES appointments(id),user_id TEXT REFERENCES users(id),response TEXT NOT NULL,details TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(appointment_id,user_id));
 CREATE TABLE IF NOT EXISTS ticket_reads(user_id TEXT REFERENCES users(id),ticket_id TEXT REFERENCES tickets(id),last_public_id INTEGER NOT NULL,PRIMARY KEY(user_id,ticket_id));
 CREATE TABLE IF NOT EXISTS public_activity(id INTEGER PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES tickets(id),label TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS resolution_feedback(ticket_id TEXT REFERENCES tickets(id),user_id TEXT REFERENCES users(id),decision TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(ticket_id,user_id));
 CREATE TABLE IF NOT EXISTS doc_info(document_id TEXT PRIMARY KEY REFERENCES documents(id),category TEXT NOT NULL,issued_at TEXT NOT NULL,version TEXT NOT NULL,action_required INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS ticket_triage(ticket_id TEXT PRIMARY KEY REFERENCES tickets(id),urgent_kind TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS contact_verifiers(user_id TEXT REFERENCES users(id),tenancy_id TEXT REFERENCES tenancies(id),PRIMARY KEY(user_id,tenancy_id));
 CREATE TABLE IF NOT EXISTS contact_verifications(id INTEGER PRIMARY KEY,tenancy_id TEXT NOT NULL REFERENCES tenancies(id),actor_id TEXT NOT NULL REFERENCES users(id),reference TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS urgent_ack(ticket_id TEXT PRIMARY KEY REFERENCES tickets(id),actor_id TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,details TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS appointment_events(id INTEGER PRIMARY KEY,appointment_id TEXT NOT NULL REFERENCES appointments(id),user_id TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,kind TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY,tenancy_id TEXT NOT NULL REFERENCES tenancies(id),title TEXT NOT NULL,body TEXT NOT NULL,issued_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS notice_grants(user_id TEXT REFERENCES users(id),notice_id TEXT REFERENCES notices(id),PRIMARY KEY(user_id,notice_id));
 CREATE INDEX IF NOT EXISTS ticket_owner_idx ON tickets(owner_id,updated);
 CREATE INDEX IF NOT EXISTS message_ticket_idx ON messages(ticket_id,id);
 CREATE INDEX IF NOT EXISTS session_expiry_idx ON sessions(expires);
`;
export function openStore(path=":memory:"){
 const db=new DatabaseSync(path);db.exec("PRAGMA busy_timeout=5000;");db.exec(schema);
 const run=(q,...p)=>db.prepare(q).run(...p),get=(q,...p)=>db.prepare(q).get(...p),all=(q,...p)=>db.prepare(q).all(...p);
 const tx=f=>{db.exec("BEGIN IMMEDIATE");try{const r=f();db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}};
 function seed(){tx(()=>{
  run("INSERT OR IGNORE INTO users VALUES ('tenant-a','Example tenant','tenant',1),('tenant-b','Second example tenant','tenant',1),('admin-a','Example support manager','admin',1)");
  run("INSERT OR IGNORE INTO tenancies VALUES ('home-a','Example property A','Example management team',1),('home-b','Example property B','Example management team',1)");
  run("INSERT OR IGNORE INTO memberships VALUES ('tenant-a','home-a',1),('tenant-b','home-b',1)");
  run("INSERT OR IGNORE INTO documents VALUES ('doc-a','home-a','Example tenancy information','SYNTHETIC DEMONSTRATION ONLY. This is not a tenancy agreement or an issued report.',1),('doc-b','home-b','Second example document','SYNTHETIC DEMONSTRATION ONLY.',1)");
  run("INSERT OR IGNORE INTO document_grants VALUES ('tenant-a','doc-a'),('tenant-b','doc-b')");
  run("INSERT OR IGNORE INTO staff_grants VALUES ('admin-a','home-a',1,1)");
  run("INSERT OR IGNORE INTO contact_verifiers VALUES ('admin-a','home-a')");
  run("INSERT OR IGNORE INTO tenancy_info VALUES ('home-a','2026-07-01','2027-06-30','Fixed term','Example management team',NULL,NULL,NULL),('home-b',NULL,NULL,'Residential','Example management team',NULL,NULL,NULL)");
  run("INSERT OR IGNORE INTO appointments VALUES ('visit-a','home-a','Routine property inspection','2026-12-08T02:00:00.000Z','2026-12-08T04:00:00.000Z','confirmed','Synthetic example. Discuss access with management.','Example inspection team')");
  run("INSERT OR IGNORE INTO appointment_grants VALUES ('tenant-a','visit-a')");
  run("INSERT OR IGNORE INTO doc_info VALUES ('doc-a','Tenancy information','2026-07-01','1',0),('doc-b','Tenancy information','2026-07-01','1',0)");
 })}
 function user(id){return get("SELECT id,name,role FROM users WHERE id=? AND enabled=1",id)}
 function memberships(u){return all("SELECT t.id,t.property,t.manager,t.active AS tenancy_active,m.active AS membership_active,i.starts,i.ends,i.agreement_type,i.contact_label,i.contact_channel,i.after_hours,i.verified_at FROM tenancies t JOIN memberships m ON t.id=m.tenancy_id LEFT JOIN tenancy_info i ON i.tenancy_id=t.id WHERE m.user_id=? ORDER BY t.id",u.id)}
 function grant(u,id,write=false){
  const m=get("SELECT t.id,t.property,t.manager,t.active AS tenancy_active,m.active AS membership_active FROM memberships m JOIN tenancies t ON t.id=m.tenancy_id WHERE m.user_id=? AND t.id=?",u.id,id);
  if(!m||!m.membership_active||write&&!m.tenancy_active)throw denied();return m;
 }
 function auth(token){if(!token||token.length!==43)return null;return get("SELECT u.id,u.name,u.role,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.digest=? AND s.expires>? AND u.enabled=1",hash(token),Date.now())??null}
 function invite(id){if(!user(id))throw denied();const code=secret();run("INSERT INTO invites(digest,user_id,expires) VALUES(?,?,?)",hash(code),id,Date.now()+15*60_000);return code}
 function redeem(code){return tx(()=>{
  if(typeof code!=="string"||code.length!==43)throw new PortalError(401,"Invalid or expired invitation.");
  const d=hash(code),i=get("SELECT * FROM invites WHERE digest=? AND used=0 AND expires>?",d,Date.now());
  if(!i||!user(i.user_id))throw new PortalError(401,"Invalid or expired invitation.");
  run("UPDATE invites SET used=1 WHERE digest=?",d);const token=secret(),csrf=secret();
  run("DELETE FROM sessions WHERE expires<=?",Date.now());
  run("INSERT INTO sessions VALUES(?,?,?,?)",hash(token),i.user_id,csrf,Date.now()+8*60*60_000);return {token,csrf,role:user(i.user_id).role};
 })}
 function logout(token){if(token)run("DELETE FROM sessions WHERE digest=?",hash(token))}
 function requireCsrf(u,value){if(!equal(u.csrf,value))throw new PortalError(403,"Invalid form session. Reload and try again.")}
 function ticket(u,id,write=false){
  const t=get("SELECT k.*,p.property FROM tickets k JOIN tenancies p ON k.tenancy_id=p.id WHERE k.id=?",id);
  if(!t)throw denied();
  if(u.role==="tenant"){if(t.owner_id!==u.id)throw denied();grant(u,t.tenancy_id,write)}
  else if(u.role==="admin"){
   const scope=get("SELECT can_manage,can_sensitive FROM staff_grants WHERE user_id=? AND tenancy_id=?",u.id,t.tenancy_id);
   if(!scope||write&&!scope.can_manage||t.category==="Other assistance"&&["Complaint","Accessibility requirements"].includes(t.subtype)&&!scope.can_sensitive)throw denied();
  }else throw denied();
  return t;
 }
 function list(u,query={}){
  const admin=u.role==="admin";
  const scoped=admin?" FROM tickets k JOIN tenancies p ON p.id=k.tenancy_id JOIN staff_grants s ON s.tenancy_id=k.tenancy_id WHERE s.user_id=? AND (s.can_sensitive=1 OR NOT(k.category='Other assistance' AND k.subtype IN ('Complaint','Accessibility requirements')))":" FROM tickets k JOIN tenancies p ON p.id=k.tenancy_id JOIN memberships m ON m.tenancy_id=k.tenancy_id AND m.user_id=k.owner_id WHERE k.owner_id=? AND m.active=1";
  const params=[u.id],clauses=[],q=String(query.q??"").trim().slice(0,120).toLowerCase(),status=query.status??"all",queue=query.queue??"all";
  if(q){clauses.push("instr(lower(k.ref||' '||k.title||' '||k.category||' '||p.property),?)>0");params.push(q)}
  if(status==="active")clauses.push("k.status NOT IN ('Resolved','Closed')");
  else if(status==="completed")clauses.push("k.status IN ('Resolved','Closed')");
  else if(["Received","In progress","Action required","Resolved","Closed"].includes(status)){clauses.push("k.status=?");params.push(status)}
  const queues={unassigned:"k.assigned='Unassigned'",mine:"k.assigned='Tenant support'",action:"k.status='Action required'",completed:"k.status IN ('Resolved','Closed')",urgent:"k.priority='Urgent' AND k.status NOT IN ('Resolved','Closed')"};
  if((admin||queue==="action")&&Object.hasOwn(queues,queue))clauses.push(queues[queue]);
  const where=scoped+(clauses.length?" AND "+clauses.join(" AND "):"");
  const total=get("SELECT COUNT(*) AS n"+where,...params).n;
  const counts=get("SELECT COALESCE(SUM(k.status NOT IN ('Resolved','Closed')),0) AS active,COALESCE(SUM(k.status='Action required'),0) AS action,COALESCE(SUM(k.status IN ('Resolved','Closed')),0) AS completed"+scoped,u.id);
  const page=Math.min(Math.max(1,Number.isSafeInteger(Number(query.page))?Number(query.page):1),Math.max(1,Math.ceil(total/25)));
  const rows=all("SELECT k.*,p.property,EXISTS(SELECT 1 FROM messages x WHERE x.ticket_id=k.id AND x.kind='public' AND x.id>COALESCE((SELECT last_public_id FROM ticket_reads WHERE user_id=k.owner_id AND ticket_id=k.id),0)) AS unread"+where+" ORDER BY "+(admin?"(k.priority='Urgent' AND k.status NOT IN ('Resolved','Closed')) DESC,":"(k.status='Action required') DESC,")+"k.updated DESC,k.id DESC LIMIT 25 OFFSET ?",...params,(page-1)*25);
  return {rows,total,page,pages:Math.max(1,Math.ceil(total/25)),counts};
 }
 function activity(id,label){run("INSERT INTO public_activity(ticket_id,label,created) VALUES(?,?,?)",id,label,now())}
 function markRead(u,id){if(u.role!=="tenant")return;ticket(u,id);run("INSERT INTO ticket_reads VALUES (?,?,COALESCE((SELECT MAX(id) FROM messages WHERE ticket_id=? AND kind='public'),0)) ON CONFLICT(user_id,ticket_id) DO UPDATE SET last_public_id=excluded.last_public_id",u.id,id,id)}
 function appointments(u){if(u.role!=="tenant")return [];return all("SELECT a.*,t.property,r.response,r.details FROM appointments a JOIN appointment_grants g ON g.appointment_id=a.id JOIN memberships m ON m.tenancy_id=a.tenancy_id AND m.user_id=g.user_id JOIN tenancies t ON t.id=a.tenancy_id LEFT JOIN appointment_responses r ON r.appointment_id=a.id AND r.user_id=g.user_id WHERE g.user_id=? AND m.active=1 ORDER BY a.starts",u.id)}
 function appointmentResponse(u,id,answer,details){return tx(()=>{
  if(u.role!=="tenant")throw denied();const a=appointments(u).find(x=>x.id===id);if(!a||a.state!=="confirmed"||Date.parse(a.ends)<=Date.now())throw denied();grant(u,a.tenancy_id,true);
  choice(answer,["Available","Request a change","Discuss access"],"response");
  run("INSERT INTO appointment_responses VALUES(?,?,?,?,?) ON CONFLICT(appointment_id,user_id) DO UPDATE SET response=excluded.response,details=excluded.details,created=excluded.created",id,u.id,answer,field(details??"","Details",500,false),now());
  run("INSERT INTO appointment_events(appointment_id,user_id,created,kind) VALUES(?,?,?,'availability_updated')",id,u.id,now());
 })}
 function event(t,u,type,detail=""){run("INSERT INTO events(ticket_id,actor_id,event,detail,created) VALUES(?,?,?,?,?)",t,u.id,type,detail,now())}
 function notify(t,type,recipient){
  if(recipient){run("INSERT INTO outbox(ticket_id,event,recipient_id,created) VALUES(?,?,?,?)",t,type,recipient,now());return}
  const ticket=get("SELECT tenancy_id,category,subtype FROM tickets WHERE id=?",t);
  const sensitive=ticket.category==="Other assistance"&&["Complaint","Accessibility requirements"].includes(ticket.subtype);
  const staff=all("SELECT s.user_id FROM staff_grants s JOIN users u ON u.id=s.user_id WHERE s.tenancy_id=? AND s.can_manage=1 AND u.enabled=1 AND u.role='admin' AND (?=0 OR s.can_sensitive=1)",ticket.tenancy_id,sensitive?1:0);
  if(!staff.length){run("INSERT INTO outbox(ticket_id,event,recipient_id,state,created) VALUES(?,?,NULL,'routing_required',?)",t,type,now());return}
  for(const s of staff)run("INSERT INTO outbox(ticket_id,event,recipient_id,created) VALUES(?,?,?,?)",t,type,s.user_id,now())
 }
 function acknowledgeUrgent(u,id,details){return tx(()=>{
  if(u.role!=="admin")throw denied();const t=ticket(u,id,true);
  if(t.priority!=="Urgent"||completed(t.status))throw new PortalError(409,"Only an active urgent request can be acknowledged.");
  if(get("SELECT ticket_id FROM urgent_ack WHERE ticket_id=?",id))return;
  run("INSERT INTO urgent_ack VALUES(?,?,?,?)",id,u.id,now(),field(details,"Acknowledgement details",500));
  event(id,u,"urgent_acknowledged");activity(id,"Urgent request acknowledged by management");notify(id,"urgent_acknowledged",t.owner_id)
 })}
 function staffProperties(u){if(u.role!=="admin")throw denied();return all("SELECT t.id,t.property,t.manager,i.contact_label,i.contact_channel,i.after_hours,i.verified_at,EXISTS(SELECT 1 FROM contact_verifiers v WHERE v.user_id=s.user_id AND v.tenancy_id=t.id) AS can_verify FROM tenancies t JOIN staff_grants s ON s.tenancy_id=t.id LEFT JOIN tenancy_info i ON i.tenancy_id=t.id WHERE s.user_id=? ORDER BY t.property",u.id)}
 function verifyContacts(u,id,input){return tx(()=>{
  if(u.role!=="admin"||!get("SELECT 1 AS ok FROM contact_verifiers v JOIN staff_grants s ON s.user_id=v.user_id AND s.tenancy_id=v.tenancy_id WHERE v.user_id=? AND v.tenancy_id=? AND s.can_manage=1",u.id,id))throw denied();
  const label=field(input.label,"Contact name",120),channel=field(input.channel,"Contact instructions",300),after=field(input.afterHours,"After-hours instructions",300),reference=field(input.reference,"Verification evidence reference",150);
  if(input.confirmed!=="yes")throw new PortalError(400,"Confirm verification against an approved property record.");
  run("INSERT INTO tenancy_info(tenancy_id,contact_label,contact_channel,after_hours,verified_at) VALUES (?,?,?,?,?) ON CONFLICT(tenancy_id) DO UPDATE SET contact_label=excluded.contact_label,contact_channel=excluded.contact_channel,after_hours=excluded.after_hours,verified_at=excluded.verified_at",id,label,channel,after,now());
  run("INSERT INTO contact_verifications(tenancy_id,actor_id,reference,created) VALUES(?,?,?,?)",id,u.id,reference,now())
 })}
 function staffAppointments(u){if(u.role!=="admin")throw denied();return all("SELECT a.id,a.title,a.starts,a.ends,a.state,t.property,r.response,r.details,r.created,u.name FROM appointments a JOIN staff_grants s ON s.tenancy_id=a.tenancy_id JOIN tenancies t ON t.id=a.tenancy_id LEFT JOIN appointment_responses r ON r.appointment_id=a.id LEFT JOIN users u ON u.id=r.user_id WHERE s.user_id=? ORDER BY a.starts",u.id)}
 function notices(u){if(u.role!=="tenant")return [];return all("SELECT n.title,n.body,n.issued_at,t.property FROM notices n JOIN notice_grants g ON g.notice_id=n.id JOIN memberships m ON m.tenancy_id=n.tenancy_id AND m.user_id=g.user_id JOIN tenancies t ON t.id=n.tenancy_id WHERE g.user_id=? AND m.active=1 ORDER BY n.issued_at DESC",u.id)}

 function create(u,tenancy,input){if(u.role!=="tenant")throw new PortalError(403,"Tenant access required.");grant(u,tenancy,true);return tx(()=>{
  const existing=get("SELECT id,tenancy_id FROM tickets WHERE owner_id=? AND nonce=?",u.id,input.nonce);
  if(existing){if(existing.tenancy_id!==tenancy)throw new PortalError(409,"Submission already used.");return existing.id}
  const id=randomUUID(),ref="PI-"+id.slice(0,8).toUpperCase(),time=now();
  run("INSERT INTO tickets(id,ref,owner_id,tenancy_id,category,subtype,context,preference,title,priority,status,nonce,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",id,ref,u.id,tenancy,input.category,input.subtype,input.context,input.preference,input.title,input.priority,"Received",input.nonce,time,time);
  run("INSERT INTO messages(ticket_id,author_id,kind,body,created) VALUES(?,?,?,?,?)",id,u.id,"tenant",input.description,time);
  const kind=choice(input.urgentKind??"Not applicable",urgentKinds,"repair classification");
  if(kind!=="Not applicable"&&input.priority!=="Urgent")throw new PortalError(400,"Select urgent priority for this repair classification.");
  run("INSERT INTO ticket_triage(ticket_id,urgent_kind) VALUES (?,?)",id,kind);
  event(id,u,"created");activity(id,"Request received");notify(id,"request_received",u.id);notify(id,input.priority==="Urgent"?"urgent_triage_required":"triage_required",null);return id;
 })}
 function details(u,id){const t=ticket(u,id);const staff=u.role==="admin";const canManage=staff&&!!get("SELECT can_manage FROM staff_grants WHERE user_id=? AND tenancy_id=?",u.id,t.tenancy_id)?.can_manage;return {ticket:t,canManage,urgentKind:get("SELECT urgent_kind FROM ticket_triage WHERE ticket_id=?",id)?.urgent_kind??"Not applicable",urgentAck:get("SELECT created FROM urgent_ack WHERE ticket_id=?",id)??null,resolutionFeedback:staff?get("SELECT decision,detail,created FROM resolution_feedback WHERE ticket_id=?",id)??null:get("SELECT decision,created FROM resolution_feedback WHERE ticket_id=? AND user_id=?",id,u.id)??null,revision:get("SELECT revision FROM ticket_triage WHERE ticket_id=?",id)?.revision??0,timeline:all("SELECT label,created FROM public_activity WHERE ticket_id=? ORDER BY id",id),canResolve:!staff&&t.status==="Resolved"&&!!grant(u,t.tenancy_id).tenancy_active,messages:all("SELECT m.kind,m.body,m.created,u.name FROM messages m JOIN users u ON u.id=m.author_id WHERE m.ticket_id=?"+(staff?"":" AND m.kind!='note'")+" ORDER BY m.id",id),attachments:all("SELECT id,filename,mime,state,created"+(staff?",review_reference":"")+" FROM attachments WHERE ticket_id=?"+(staff?"":" AND (state='released' OR uploader_id=?)")+" ORDER BY created",...(staff?[id]:[id,u.id])),events:staff?all("SELECT event,detail,created FROM events WHERE ticket_id=? ORDER BY id",id):[],workOrder:staff?get("SELECT id,state,created FROM work_orders WHERE ticket_id=?",id):null,canReply:canManage||(!staff&&!completed(t.status)&&!!grant(u,t.tenancy_id).tenancy_active)}}
 function reply(u,id,body,kind){return tx(()=>{
  const t=ticket(u,id,true);if(u.role==="tenant"){if(completed(t.status))throw new PortalError(409,"This request is completed.");kind="tenant"}else kind=choice(kind,["public","note"],"message visibility");
  run("INSERT INTO messages(ticket_id,author_id,kind,body,created) VALUES(?,?,?,?,?)",id,u.id,kind,field(body,"Message",2000),now());
  event(id,u,kind==="note"?"internal_note":"message");
  if(kind!=="note"){
   if(kind==="tenant"&&t.status==="Action required"){run("UPDATE tickets SET status='In progress' WHERE id=?",id);activity(id,"Tenant responded — management review pending")}
   run("UPDATE tickets SET updated=? WHERE id=?",now(),id);activity(id,kind==="public"?"Management response added":"Tenant update added");
   notify(id,kind==="public"?"staff_reply":"tenant_reply",kind==="public"?t.owner_id:null);
   run("UPDATE ticket_triage SET revision=revision+1 WHERE ticket_id=?",id);
  }
 })}
 function update(u,id,change){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  const t=ticket(u,id,true);const revision=get("SELECT revision FROM ticket_triage WHERE ticket_id=?",id)?.revision??0;
  if(change.revision!=null&&String(revision)!==String(change.revision))throw new PortalError(409,"The request changed. Reload before saving.");
  const status=choice(change.status,Object.keys(transitions),"status"),priority=choice(change.priority,priorities,"priority"),assigned=choice(change.assigned,teams,"assignment");
  if(status!==t.status&&!transitions[t.status]?.includes(status))throw new PortalError(409,"That status transition is not allowed.");
  run("UPDATE tickets SET status=?,priority=?,assigned=?,updated=? WHERE id=?",status,priority,assigned,now(),id);
  run("INSERT INTO ticket_triage(ticket_id,urgent_kind,revision) VALUES (?,'Not applicable',1) ON CONFLICT(ticket_id) DO UPDATE SET revision=revision+1",id);
  event(id,u,"triage_updated",JSON.stringify({from:t.status,to:status,priority,assigned}));if(status!==t.status){activity(id,"Status: "+status);notify(id,status==="Action required"?"action_required":status==="Resolved"?"request_resolved":"status_changed",t.owner_id);}
  if(priority==="Urgent"&&t.priority!=="Urgent"){run("DELETE FROM urgent_ack WHERE ticket_id=?",id);notify(id,"urgent_triage_required",null);}
  if(status==="Resolved"&&t.status!=="Resolved")run("DELETE FROM resolution_feedback WHERE ticket_id=?",id);
 })}
 function resolution(u,id,decision,detail){return tx(()=>{
  if(u.role!=="tenant")throw denied();const t=ticket(u,id,true);if(t.status!=="Resolved")throw new PortalError(409,"Only a resolved request can be confirmed or reopened.");
  choice(decision,["confirmed","reopen"],"resolution response");const body=field(detail??"","Resolution details",1000,decision==="reopen");
  const previous=get("SELECT decision FROM resolution_feedback WHERE ticket_id=? AND user_id=?",id,u.id);
  if(previous?.decision==="confirmed"&&decision==="confirmed")return;
  run("INSERT INTO resolution_feedback VALUES(?,?,?,?,?) ON CONFLICT(ticket_id,user_id) DO UPDATE SET decision=excluded.decision,detail=excluded.detail,created=excluded.created",id,u.id,decision,body,now());
  if(decision==="reopen"){run("UPDATE tickets SET status='In progress',updated=? WHERE id=?",now(),id);run("INSERT INTO messages(ticket_id,author_id,kind,body,created) VALUES(?,?,?,?,?)",id,u.id,"tenant",body,now())}
  else run("UPDATE tickets SET updated=? WHERE id=?",now(),id);
  event(id,u,"resolution_"+decision);activity(id,decision==="reopen"?"Tenant reopened the request":"Tenant confirmed the resolution; management to close");notify(id,decision==="reopen"?"request_reopened":"resolution_confirmed",null);
  run("UPDATE ticket_triage SET revision=revision+1 WHERE ticket_id=?",id);
 })}
 function uploadOne(u,id,name,bytes){
  const t=ticket(u,id,true);if(u.role==="tenant"&&completed(t.status))throw new PortalError(409,"This request is completed.");
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>10*1024*1024)throw new PortalError(400,"Files must be between 1 byte and 10 MB.");
  if(get("SELECT COUNT(*) AS n FROM attachments WHERE ticket_id=?",id).n>=10)throw new PortalError(409,"Maximum 10 attachments per request.");
  const mime=attachmentType(bytes),file=field(name,"Filename",120).replace(/[^a-zA-Z0-9._ -]/g,"_"),aid=randomUUID();
  run("INSERT INTO attachments(id,ticket_id,uploader_id,filename,mime,bytes,state,created) VALUES(?,?,?,?,?,?,?,?)",aid,id,u.id,file,mime,bytes,"quarantined",now());event(id,u,"attachment_quarantined",aid);return aid;
 }
 function uploadMany(u,id,files){return tx(()=>{
  if(!Array.isArray(files)||!files.length||files.length>10||files.reduce((n,f)=>n+f.bytes.length,0)>30*1024*1024)throw new PortalError(400,"Choose up to 10 files with a combined limit of 30 MB.");
  return files.map(f=>uploadOne(u,id,f.name,f.bytes));
 })}
 function upload(u,id,name,bytes){return uploadMany(u,id,[{name,bytes}])[0]}
 function review(u,id,aid,state,reference){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  ticket(u,id,true);choice(state,["released","rejected"],"review outcome");const a=get("SELECT state FROM attachments WHERE id=? AND ticket_id=?",aid,id);
  if(!a||a.state!=="quarantined")throw denied();
  run("UPDATE attachments SET state=?,review_reference=? WHERE id=?",state,field(reference,"Review reference",150),aid);event(id,u,"attachment_"+state,aid);
 })}
 function download(u,id,aid){ticket(u,id);const a=get("SELECT filename,mime,bytes FROM attachments WHERE id=? AND ticket_id=? AND state='released'",aid,id);if(!a)throw denied();return a}
 function workOrder(u,id){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  const t=ticket(u,id,true);if(t.category!=="Maintenance & repairs"||completed(t.status)||t.assigned==="Unassigned")throw new PortalError(409,"Assign an active maintenance request before recording work-order approval.");
  const existing=get("SELECT id FROM work_orders WHERE ticket_id=?",id);if(existing)return existing.id;
  const wid=randomUUID();run("INSERT INTO work_orders(id,ticket_id,approved_by,created) VALUES(?,?,?,?)",wid,id,u.id,now());event(id,u,"local_work_order_approved",wid);return wid;
 })}
 function documents(u){if(u.role!=="tenant")return [];return all("SELECT d.id,d.title,t.property,i.category,i.issued_at,i.version,i.action_required FROM documents d LEFT JOIN doc_info i ON i.document_id=d.id JOIN document_grants g ON g.document_id=d.id JOIN memberships m ON m.tenancy_id=d.tenancy_id AND m.user_id=g.user_id JOIN tenancies t ON t.id=d.tenancy_id WHERE g.user_id=? AND d.issued=1 AND m.active=1",u.id)}
 function document(u,id){if(u.role!=="tenant")throw denied();const d=get("SELECT d.title,d.body FROM documents d JOIN document_grants g ON g.document_id=d.id JOIN memberships m ON m.tenancy_id=d.tenancy_id AND m.user_id=g.user_id WHERE d.id=? AND g.user_id=? AND d.issued=1 AND m.active=1",id,u.id);if(!d)throw denied();return d}
 return {db,seed,invite,redeem,auth,logout,requireCsrf,memberships,list,create,details,markRead,reply,update,resolution,upload,uploadMany,review,download,workOrder,documents,document,appointments,appointmentResponse,staffProperties,verifyContacts,staffAppointments,notices,acknowledgeUrgent,close:()=>db.close()};
}
