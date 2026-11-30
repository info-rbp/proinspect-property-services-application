import { createHash, createPublicKey, verify } from "node:crypto";
import { strictOrigin,createServiceTokenProvider } from "./core-client.mjs";
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const hex=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,120}$/.test(s);
const bucketName=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(s);
const generation=s=>typeof s==="string"&&/^[0-9]{1,30}$/.test(s);
const bytesMax=10*1024*1024;
const approvedTypes=new Set(["image/jpeg","image/png","application/pdf"]);
export function createGoogleServiceVerifier({audience,principals,fetcher=fetch,clock=Date.now}){
 const aud=strictOrigin(audience);if(!Array.isArray(principals)||!principals.length||principals.some(p=>typeof p?.sub!=="string"||typeof p?.email!=="string"))throw Error("Explicit service principal IDs and emails required");
 let keys=null,expires=0;
 async function getKeys(){if(keys&&clock()<expires)return keys;
  const r=await fetcher("https://www.googleapis.com/oauth2/v3/certs",{redirect:"error",signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error("Identity keys unavailable");
  const j=await r.json();if(!Array.isArray(j.keys))throw Error("Invalid identity keys");keys=j.keys;expires=clock()+5*60_000;return keys;
 }
 return async request=>{try{
  const token=request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_.-]{1,12000})$/)?.[1];if(!token)return false;
  const parts=token.split(".");if(parts.length!==3)return false;
  const [head,payload,signature]=parts,h=JSON.parse(Buffer.from(head,"base64url")),p=JSON.parse(Buffer.from(payload,"base64url"));
  const now=Math.floor(clock()/1000);
  if(h.alg!=="RS256"||typeof h.kid!=="string"||!["https://accounts.google.com","accounts.google.com"].includes(p.iss)||p.aud!==aud||typeof p.exp!=="number"||p.exp<=now||typeof p.iat!=="number"||p.iat>now+60||p.iat<now-3700||p.nbf&&p.nbf>now+60||p.email_verified!==true||!principals.some(x=>x.sub===p.sub&&x.email===p.email))return false;
  let key=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==="RSA");
  if(!key){keys=null;key=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==="RSA")}
  return !!key&&verify("RSA-SHA256",Buffer.from(head+"."+payload),createPublicKey({key,format:"jwk"}),Buffer.from(signature,"base64url"));
 }catch{return false}};
}
export function createStorageTokenProvider({fetcher=fetch,clock=Date.now}={}){
 let token,until=0;
 return async()=>{if(token&&clock()<until)return token;
  const r=await fetcher("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",{headers:{"Metadata-Flavor":"Google"},redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!r.ok||r.headers.get("metadata-flavor")!=="Google")throw Error("Storage identity unavailable");
  const j=await r.json();if(typeof j.access_token!=="string"||typeof j.expires_in!=="number"||j.expires_in<120)throw Error("Storage identity unavailable");
  token=j.access_token;until=clock()+Math.min(240_000,(j.expires_in-60)*1000);return token;
 };
}
export function createQuarantineStorage({bucket,getAccessToken=createStorageTokenProvider(),fetcher=fetch}){
 if(!bucketName(bucket))throw Error("Private evidence bucket required");
 const base="https://storage.googleapis.com",headers=async()=>({"Authorization":"Bearer "+await getAccessToken()});
 function validate(ref){if(!ref||ref.bucket!==bucket||!/^tenant-evidence\/[a-zA-Z0-9_-]{1,120}\/[a-zA-Z0-9_-]{1,120}$/.test(ref.object)||!generation(ref.generation)||!hex(ref.sha256)||!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>bytesMax||!approvedTypes.has(ref.mime))throw Error("Invalid immutable evidence reference");}
 return {
  async put({ticketId,attachmentId,mime,bytes}){
   if(!id(ticketId)||!id(attachmentId)||!approvedTypes.has(mime)||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>bytesMax)throw Error("Invalid evidence");
   const object="tenant-evidence/"+ticketId+"/"+attachmentId;
   const url=new URL(base+"/upload/storage/v1/b/"+encodeURIComponent(bucket)+"/o");url.searchParams.set("uploadType","media");url.searchParams.set("name",object);url.searchParams.set("ifGenerationMatch","0");
   const r=await fetcher(url,{method:"POST",headers:{...await headers(),"Content-Type":mime},body:bytes,redirect:"error",signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error("Evidence upload failed");
   const j=await r.json(),ref={bucket,object,generation:String(j.generation),sha256:digest(bytes),size:bytes.length,mime};
   if(j.name!==object||String(j.size)!==String(bytes.length)||j.bucket!==bucket)throw Error("Evidence metadata mismatch");
   validate(ref);return ref;
  },
  async read(ref){validate(ref);
   const url=new URL(base+"/storage/v1/b/"+encodeURIComponent(bucket)+"/o/"+encodeURIComponent(ref.object));url.searchParams.set("alt","media");url.searchParams.set("generation",ref.generation);url.searchParams.set("ifGenerationMatch",ref.generation);
   const r=await fetcher(url,{headers:await headers(),redirect:"error",signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error("Evidence read failed");
   const length=Number(r.headers.get("content-length")??0);if(length>bytesMax||length&&length!==ref.size)throw Error("Evidence size mismatch");
   const reader=r.body?.getReader();if(!reader)throw Error("Evidence missing");
   const chunks=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>ref.size)throw Error("Evidence size mismatch");chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{})}
   const bytes=Buffer.concat(chunks);if(bytes.length!==ref.size||digest(bytes)!==ref.sha256)throw Error("Evidence integrity mismatch");return bytes;
  }
 };
}
function jsonClient(origin,tokenProvider,fetcher=fetch){
 const base=strictOrigin(origin);
 return async(path,body,idempotency)=>{
  const token=await tokenProvider();const r=await fetcher(base+path,{method:"POST",redirect:"error",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json",...(idempotency?{"Idempotency-Key":idempotency}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error("Provider request unsuccessful");return r.json();
 };
}
export function createJobProcessor({coreOrigin,scannerOrigin,emailOrigin,tenantOrigin,bucket,fetcher=fetch,serviceTokens,storage,jobRepository,clock=Date.now}){
 const tenant=jobRepository && /^http:\/\/127\.0\.0\.1:[0-9]+$/.test(tenantOrigin) ? tenantOrigin : strictOrigin(tenantOrigin);
 const tokenFor=serviceTokens??(origin=>createServiceTokenProvider(origin,{fetcher,clock}));
 const core=jobRepository??jsonClient(coreOrigin,tokenFor(coreOrigin),fetcher);
 const mail=emailOrigin?jsonClient(emailOrigin,tokenFor(emailOrigin),fetcher):null;
 const scanner=scannerOrigin?strictOrigin(scannerOrigin):null,scanToken=scanner?tokenFor(scanner):null;
 const objects=storage??(bucket?createQuarantineStorage({bucket,fetcher}):null);
 const safeEvents=new Set(["request_received","staff_reply","tenant_reply","action_required","request_resolved","status_changed","urgent_acknowledged","urgent_triage_required","triage_required","request_reopened","resolution_confirmed","appointment_confirmed","appointment_reminder","appointment_response","document_issued","property_notice","onboarding_update","staff_followup_due","staff_response_overdue"]);
 async function process(job){
  if(!job||!id(job.id)||!id(job.lease)||!Number.isSafeInteger(job.attempt)||job.attempt<1||job.attempt>10)throw Error("Invalid job lease");
  const key="tenant-job-"+job.id;
  if(job.kind==="scan"){
   const ref=job.evidence;if(!id(job.attachmentId)||!ref||ref.bucket!==bucket||!hex(ref.sha256)||!generation(ref.generation))throw Error("Invalid scan job");
   const bytes=await objects.read(ref);
   if(digest(bytes)!==ref.sha256)throw Error("Evidence integrity mismatch");
   const r=await fetcher(scanner+"/v1/scan",{method:"POST",headers:{"Authorization":"Bearer "+await scanToken(),"Content-Type":"application/octet-stream","X-Evidence-SHA256":ref.sha256,"X-Evidence-Generation":ref.generation,"Idempotency-Key":key},body:bytes,redirect:"error",signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error("Scanner unavailable");const j=await r.json();
   if(j.sha256!==ref.sha256||String(j.generation)!==ref.generation||!["clean","infected"].includes(j.verdict)||!id(j.scanId))throw Error("No verified scan verdict");
   // Core must compare the same immutable generation/hash and consume the lease atomically.
   return {kind:"scan",attachmentId:job.attachmentId,sha256:ref.sha256,generation:ref.generation,verdict:j.verdict,scanId:j.scanId};
  }
  if(job.kind==="email"){
   if(job.recipientVerified!==true||typeof job.to!=="string"||job.to.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(job.to)||!safeEvents.has(job.event)||job.ticketId&&!id(job.ticketId))throw Error("Invalid approved delivery destination");
   // Generic content, never a ticket subject, note, property address, file or sensitive information.
   const workspace=["tenant","admin","client"].includes(job.workspace)?"/"+job.workspace:"";
   const target=job.event==="onboarding_update"?tenant+"/account":jobRepository&&job.event==="property_notice"?tenant+"/tenant/tenancies":job.ticketId?tenant+workspace+"/requests/"+encodeURIComponent(job.ticketId):tenant+workspace;
   const j=await mail("/v1/send",{to:job.to,subject:"ProInspect — a portal update is available",text:"There is an update in your authorised ProInspect workspace. Sign in securely to view it: "+target},key);
   if(j.accepted!==true||!id(j.messageId))throw Error("Provider did not acknowledge delivery");
   return {kind:"email",providerMessageId:j.messageId};
  }
  throw Error("Unknown job kind");
 }
 return async function runOnce(){
  const leased=await core("/v1/tenant-jobs/lease",{version:1,limit:1});if(!Array.isArray(leased.jobs)||leased.jobs.length>1)throw Error("Invalid job lease response");
  if(!leased.jobs.length)return {processed:0};
  const job=leased.jobs[0];if(!id(job?.id)||!id(job?.lease))throw Error("Invalid job lease");
  let result;
  try{result=await process(job)}catch{
   const attempt=Number.isSafeInteger(job.attempt)?job.attempt:10,dead=attempt>=10;
   const retryAfterSeconds=Math.min(3600,30*2**Math.min(7,Math.max(0,attempt-1)));
   await core("/v1/tenant-jobs/retry",{version:1,id:job.id,lease:job.lease,dead,retryAfterSeconds,reason:"provider_or_validation_failure"});
   return {processed:1,status:dead?"dead_letter":"retry"};
  }
  // An acknowledgement failure is left leased for retry using the same provider idempotency key.
  await core("/v1/tenant-jobs/complete",{version:1,id:job.id,lease:job.lease,result});
  return {processed:1,status:"completed"};
 };
}
