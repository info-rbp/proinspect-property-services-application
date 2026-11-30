import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { PortalError, completed, transitions, choice, field, priorities, teams, attachmentType } from "./domain.mjs";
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
 })}
 function user(id){return get("SELECT id,name,role FROM users WHERE id=? AND enabled=1",id)}
 function memberships(u){return all("SELECT t.id,t.property,t.manager,t.active AS tenancy_active,m.active AS membership_active FROM tenancies t JOIN memberships m ON t.id=m.tenancy_id WHERE m.user_id=? ORDER BY t.id",u.id)}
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
  else if(u.role!=="admin")throw denied();
  return t;
 }
 function list(u){
  if(u.role==="admin")return all("SELECT k.*,p.property FROM tickets k JOIN tenancies p ON p.id=k.tenancy_id ORDER BY k.updated DESC,k.id DESC LIMIT 500");
  return all("SELECT k.*,p.property FROM tickets k JOIN tenancies p ON p.id=k.tenancy_id JOIN memberships m ON m.tenancy_id=k.tenancy_id AND m.user_id=k.owner_id WHERE k.owner_id=? AND m.active=1 ORDER BY k.updated DESC,k.id DESC LIMIT 500",u.id);
 }
 function event(t,u,type,detail=""){run("INSERT INTO events(ticket_id,actor_id,event,detail,created) VALUES(?,?,?,?,?)",t,u.id,type,detail,now())}
 function notify(t,type,recipient){run("INSERT INTO outbox(ticket_id,event,recipient_id,created) VALUES(?,?,?,?)",t,type,recipient??null,now())}
 function create(u,tenancy,input){if(u.role!=="tenant")throw new PortalError(403,"Tenant access required.");grant(u,tenancy,true);return tx(()=>{
  const existing=get("SELECT id,tenancy_id FROM tickets WHERE owner_id=? AND nonce=?",u.id,input.nonce);
  if(existing){if(existing.tenancy_id!==tenancy)throw new PortalError(409,"Submission already used.");return existing.id}
  const id=randomUUID(),ref="PI-"+id.slice(0,8).toUpperCase(),time=now();
  run("INSERT INTO tickets(id,ref,owner_id,tenancy_id,category,subtype,context,preference,title,priority,status,nonce,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",id,ref,u.id,tenancy,input.category,input.subtype,input.context,input.preference,input.title,input.priority,"Received",input.nonce,time,time);
  run("INSERT INTO messages(ticket_id,author_id,kind,body,created) VALUES(?,?,?,?,?)",id,u.id,"tenant",input.description,time);
  event(id,u,"created");notify(id,"request_received",u.id);notify(id,"triage_required",null);return id;
 })}
 function details(u,id){const t=ticket(u,id);const staff=u.role==="admin";return {ticket:t,messages:all("SELECT m.kind,m.body,m.created,u.name FROM messages m JOIN users u ON u.id=m.author_id WHERE m.ticket_id=?"+(staff?"":" AND m.kind!='note'")+" ORDER BY m.id",id),attachments:all("SELECT id,filename,mime,state,created"+(staff?",review_reference":"")+" FROM attachments WHERE ticket_id=?"+(staff?"":" AND (state='released' OR uploader_id=?)")+" ORDER BY created",...(staff?[id]:[id,u.id])),events:staff?all("SELECT event,detail,created FROM events WHERE ticket_id=? ORDER BY id",id):[],workOrder:staff?get("SELECT id,state,created FROM work_orders WHERE ticket_id=?",id):null,canReply:staff||(!completed(t.status)&&!!grant(u,t.tenancy_id).tenancy_active)}}
 function reply(u,id,body,kind){return tx(()=>{
  const t=ticket(u,id,true);if(u.role==="tenant"){if(completed(t.status))throw new PortalError(409,"This request is completed.");kind="tenant"}else kind=choice(kind,["public","note"],"message visibility");
  run("INSERT INTO messages(ticket_id,author_id,kind,body,created) VALUES(?,?,?,?,?)",id,u.id,kind,field(body,"Message",2000),now());
  event(id,u,kind==="note"?"internal_note":"message");
  if(kind!=="note"){run("UPDATE tickets SET updated=? WHERE id=?",now(),id);notify(id,kind==="public"?"staff_reply":"tenant_reply",kind==="public"?t.owner_id:null)}
 })}
 function update(u,id,change){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  const t=ticket(u,id);const status=choice(change.status,Object.keys(transitions),"status"),priority=choice(change.priority,priorities,"priority"),assigned=choice(change.assigned,teams,"assignment");
  if(status!==t.status&&!transitions[t.status]?.includes(status))throw new PortalError(409,"That status transition is not allowed.");
  run("UPDATE tickets SET status=?,priority=?,assigned=?,updated=? WHERE id=?",status,priority,assigned,now(),id);
  event(id,u,"triage_updated",JSON.stringify({from:t.status,to:status,priority,assigned}));if(status!==t.status)notify(id,"status_changed",t.owner_id);
 })}
 function upload(u,id,name,bytes){return tx(()=>{
  const t=ticket(u,id,true);if(u.role==="tenant"&&completed(t.status))throw new PortalError(409,"This request is completed.");
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>10*1024*1024)throw new PortalError(400,"Files must be between 1 byte and 10 MB.");
  if(get("SELECT COUNT(*) AS n FROM attachments WHERE ticket_id=?",id).n>=10)throw new PortalError(409,"Maximum 10 attachments per request.");
  const mime=attachmentType(bytes),file=field(name,"Filename",120).replace(/[^a-zA-Z0-9._ -]/g,"_"),aid=randomUUID();
  run("INSERT INTO attachments(id,ticket_id,uploader_id,filename,mime,bytes,state,created) VALUES(?,?,?,?,?,?,?,?)",aid,id,u.id,file,mime,bytes,"quarantined",now());event(id,u,"attachment_quarantined",aid);return aid;
 })}
 function review(u,id,aid,state,reference){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  ticket(u,id);choice(state,["released","rejected"],"review outcome");const a=get("SELECT state FROM attachments WHERE id=? AND ticket_id=?",aid,id);
  if(!a||a.state!=="quarantined")throw denied();
  run("UPDATE attachments SET state=?,review_reference=? WHERE id=?",state,field(reference,"Review reference",150),aid);event(id,u,"attachment_"+state,aid);
 })}
 function download(u,id,aid){ticket(u,id);const a=get("SELECT filename,mime,bytes FROM attachments WHERE id=? AND ticket_id=? AND state='released'",aid,id);if(!a)throw denied();return a}
 function workOrder(u,id){if(u.role!=="admin")throw new PortalError(403,"Staff access required.");return tx(()=>{
  const t=ticket(u,id);if(t.category!=="Maintenance & repairs"||completed(t.status)||t.assigned==="Unassigned")throw new PortalError(409,"Assign an active maintenance request before recording work-order approval.");
  const existing=get("SELECT id FROM work_orders WHERE ticket_id=?",id);if(existing)return existing.id;
  const wid=randomUUID();run("INSERT INTO work_orders(id,ticket_id,approved_by,created) VALUES(?,?,?,?)",wid,id,u.id,now());event(id,u,"local_work_order_approved",wid);return wid;
 })}
 function documents(u){if(u.role!=="tenant")return [];return all("SELECT d.id,d.title,t.property FROM documents d JOIN document_grants g ON g.document_id=d.id JOIN memberships m ON m.tenancy_id=d.tenancy_id AND m.user_id=g.user_id JOIN tenancies t ON t.id=d.tenancy_id WHERE g.user_id=? AND d.issued=1 AND m.active=1",u.id)}
 function document(u,id){if(u.role!=="tenant")throw denied();const d=get("SELECT d.title,d.body FROM documents d JOIN document_grants g ON g.document_id=d.id JOIN memberships m ON m.tenancy_id=d.tenancy_id AND m.user_id=g.user_id WHERE d.id=? AND g.user_id=? AND d.issued=1 AND m.active=1",id,u.id);if(!d)throw denied();return d}
 return {db,seed,invite,redeem,auth,logout,requireCsrf,memberships,list,create,details,reply,update,upload,review,download,workOrder,documents,document,close:()=>db.close()};
}
