import { timingSafeEqual } from "node:crypto";
import { PortalError, requestInput, field } from "./domain.mjs";
const OP_METHODS=Object.freeze({
 memberships:"memberships",list:"list",create:"create",details:"details",markRead:"markRead",reply:"reply",update:"update",resolution:"resolution",uploadMany:"uploadMany",download:"download",workOrder:"workOrder",documents:"documents",document:"document",appointments:"appointments",appointmentResponse:"appointmentResponse",notices:"notices",staffProperties:"staffProperties",verifyContacts:"verifyContacts",staffAppointments:"staffAppointments",acknowledgeUrgent:"acknowledgeUrgent"
});
const READ_OPS=new Set(["memberships","list","details","download","documents","document","appointments","notices","staffProperties","staffAppointments"]);
const validToken=t=>typeof t==="string"&&/^[A-Za-z0-9_-]{43}$/.test(t);
export function strictOrigin(value){
 let u;try{u=new URL(value)}catch{throw new Error("An approved HTTPS origin is required")}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||u.hostname.endsWith(".invalid"))throw new Error("An approved bare HTTPS origin is required");
 return u.origin;
}
export function createServiceTokenProvider(audience,{fetcher=fetch,clock=Date.now}={}){
 const origin=strictOrigin(audience);let cached,until=0;
 return async()=>{
  if(cached&&clock()<until)return cached;
  // Only Google's fixed metadata identity endpoint, never a user-supplied URL.
  const url=new URL("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity");url.searchParams.set("audience",origin);url.searchParams.set("format","full");
  const r=await fetcher(url,{headers:{"Metadata-Flavor":"Google"},redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!r.ok||r.headers.get("metadata-flavor")!=="Google")throw new PortalError(503,"Service identity unavailable.");
  const token=await r.text();if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw new PortalError(503,"Service identity unavailable.");
  cached=token;until=clock()+4*60_000;return token;
 };
}
export function createCoreClient({coreOrigin,getServiceToken,fetcher=fetch}){
 const url=strictOrigin(coreOrigin)+"/v1/tenant-portal/rpc";
 return function forRequest(){
  let session="",identity=null,csrfVerified=false;
  async function call(operation,args=[],options={}){
   try{
    const serviceToken=await getServiceToken();if(!serviceToken)throw Error("Missing service token");
    const r=await fetcher(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(25000),headers:{"Authorization":"Bearer "+serviceToken,"Content-Type":"application/json",...(session?{"X-ProInspect-Session":session}:{}),...(csrfVerified&&!READ_OPS.has(operation)?{"X-ProInspect-CSRF":identity.csrf}:{})},body:JSON.stringify({version:1,operation,args})});
    if(!r.ok){const status=[400,401,403,404,409,413,415,429].includes(r.status)?r.status:503;throw new PortalError(status,status===404?"Request or record not found.":status===401?"Sign in to continue.":status===403?"Access denied.":status===409?"The record changed or the action is no longer available.":status===429?"Too many requests. Try again later.":"The operational service could not complete this request.")}
    const j=await r.json();if(j?.version!==1||j.ok!==true||!("result" in j))throw Error("Invalid response");
    return j.result;
   }catch(e){if(e instanceof PortalError)throw e;throw new PortalError(503,"The operational service is unavailable.")}
  }
  function userCheck(u){if(!identity||!u||u.id!==identity.id||u.role!==identity.role)throw new PortalError(403,"Access denied.")}
  const api={
   async auth(token){session=validToken(token)?token:"";identity=null;csrfVerified=false;if(!session)return null;
    try{const u=await call("auth");if(!u||typeof u.id!=="string"||typeof u.name!=="string"||!["tenant","admin"].includes(u.role)||!validToken(u.csrf))throw new PortalError(401,"Invalid session.");identity=u;return {...u};}
    catch(e){if(e.status===401){session="";return null}throw e}
   },
   async redeem(code){if(!validToken(code))throw new PortalError(401,"Invalid or expired invitation.");const result=await call("redeem",[code]);if(!validToken(result?.token))throw new PortalError(503,"Invalid operational session.");return result;},
   async requireCsrf(u,value){userCheck(u);if(!validToken(value)||!timingSafeEqual(Buffer.from(value),Buffer.from(identity.csrf)))throw new PortalError(403,"Invalid form session.");csrfVerified=true;},
   async logout(token){if(!csrfVerified||token!==session)throw new PortalError(403,"Invalid form session.");await call("logout");},
   async uploadMany(u,id,files){userCheck(u);if(!csrfVerified)throw new PortalError(403,"Invalid form session.");return call("uploadMany",[id,files.map(f=>({name:f.name,base64:f.bytes.toString("base64")}))]);},
   async download(u,id,aid){userCheck(u);const a=await call("download",[id,aid]);if(!a||typeof a.base64!=="string"||a.base64.length>14*1024*1024)throw new PortalError(503,"Invalid attachment response.");return {filename:String(a.filename).replace(/[^a-zA-Z0-9._ -]/g,"_").slice(0,120),bytes:Buffer.from(a.base64,"base64"),mime:a.mime};},
   // Only the authenticated scanner can release production attachments.
   async review(){throw new PortalError(403,"Production attachments are released only by the approved scanner.")}
  };
  for(const op of Object.keys(OP_METHODS)){
   if(Object.hasOwn(api,op))continue;
   api[op]=async(u,...args)=>{userCheck(u);if(!READ_OPS.has(op)&&op!=="markRead"&&!csrfVerified)throw new PortalError(403,"Invalid form session.");return call(op,args)}
  }
  return api;
 };
}
// The service endpoint must be private and independently authenticate the service identity.
// This handler consumes an authoritative store adapter; never expose the synthetic local store.
export function makeCoreGateway(store,{authorizeService,allowSynthetic=false}={}){
 if(typeof authorizeService!=="function")throw new Error("Service identity verifier required");
 if(store.db&&!allowSynthetic)throw new Error("Synthetic store cannot serve the production gateway");
 const respond=(status,result)=>new Response(JSON.stringify(status===200?{version:1,ok:true,result:result??null}:{version:1,ok:false}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 return async request=>{
  try{
   if(new URL(request.url).pathname!=="/v1/tenant-portal/rpc"||request.method!=="POST")return respond(404);
   if(!await authorizeService(request))return respond(403);
   if(!request.headers.get("content-type")?.startsWith("application/json"))return respond(415);
   const len=Number(request.headers.get("content-length")??0);if(len>43*1024*1024)return respond(413);
   const raw=await request.text();if(Buffer.byteLength(raw)>43*1024*1024)return respond(413);
   const {version,operation,args}=JSON.parse(raw);if(version!==1||!Array.isArray(args)||typeof operation!=="string")return respond(400);
   if(operation==="redeem"){if(args.length!==1||!validToken(args[0]))return respond(400);return respond(200,await store.redeem(args[0]))}
   const token=request.headers.get("x-proinspect-session");if(!validToken(token))return respond(401);
   const u=await store.auth(token);if(!u)return respond(401);
   if(operation==="auth")return respond(200,{id:u.id,name:u.name,role:u.role,csrf:u.csrf});
   if(!READ_OPS.has(operation)&&operation!=="markRead")await store.requireCsrf(u,request.headers.get("x-proinspect-csrf"));
   if(operation==="logout"){await store.logout(token);return respond(200,null)}
   if(!Object.hasOwn(OP_METHODS,operation))return respond(404);
   if(operation==="uploadMany"){
    const [id,files]=args;if(!Array.isArray(files)||files.length<1||files.length>10||files.some(f=>!f||typeof f.name!=="string"||typeof f.base64!=="string"||f.base64.length>14*1024*1024))return respond(400);
    return respond(200,await store.uploadMany(u,id,files.map(f=>({name:f.name,bytes:Buffer.from(f.base64,"base64")}))))
   }
   if(operation==="download"){const a=await store.download(u,...args);return respond(200,{filename:a.filename,mime:a.mime,base64:Buffer.from(a.bytes).toString("base64")})}
   if(operation==="create"){
    const [tenancy,input]=args;if(!input||typeof input!=="object")return respond(400);
    const fields=new Map([["category",input.category],["subtype",input.subtype],["context",input.context],["preference",input.preference],["subject",input.title],["description",input.description],["priority",input.priority],["urgentKind",input.urgentKind],["nonce",input.nonce]]);
    return respond(200,await store.create(u,field(tenancy,"Property",80),requestInput(fields)))
   }
   const result=await store[OP_METHODS[operation]](u,...args);
   if(u.role==="tenant"&&(operation==="details"||operation==="list")){
    const clean=t=>{const {owner_id,nonce,assigned,...visible}=t;return visible};
    if(operation==="list")return respond(200,{...result,rows:result.rows.map(clean)});
    return respond(200,{...result,ticket:clean(result.ticket),events:[],workOrder:null,canManage:false});
   }
   return respond(200,result);
  }catch(e){return respond(e instanceof PortalError?e.status:e instanceof SyntaxError?400:503)}
 };
}
