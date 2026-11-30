import { readFile } from "node:fs/promises";
import { PortalError, requestInput, field } from "./domain.mjs";
import { page,signin,listPage,newPage,detailPage,tenancyPage,documentsPage,helpPage,accountPage,staffPropertiesPage,staffAppointmentsPage } from "./ui.mjs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin","Content-Security-Policy":"default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const response=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8",...extra}});
const redirect=(location,extra={})=>response(null,303,{Location:location,...extra});
const cookie=(token,secure)=>"pi_session="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(token?28800:0)+(secure?"; Secure":"");
const session=request=>request.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith("pi_session="))?.slice(11)??"";
const css=await readFile(new URL("./portal.css",import.meta.url),"utf8");
const MAX=20*1024*1024+65536;
const clientScript=await readFile(new URL("./portal.js",import.meta.url),"utf8");
export const safeReturn=value=>typeof value==="string"&&(/^\/requests\/[A-Za-z0-9_-]{1,120}$/.test(value)||["/","/tenancy","/documents","/help","/account"].includes(value))?value:"/";
export function makeHandler(store,origin,{mode="local"}={}){
 const secure=new URL(origin).protocol==="https:";
 return async function handler(request){
  const url=new URL(request.url),p=url.pathname,method=request.method,token=session(request);
  let u=null,form;
  try{
   u=await store.auth(token);if(u&&mode!=="local")u={...u,integrationCandidate:true};
   if(url.origin!==origin)throw new PortalError(400,"Invalid request origin.");
   if(!["GET","HEAD","POST"].includes(method))throw new PortalError(405,"Method not allowed.");
   if(p==="/healthz"&&method!=="POST")return response(JSON.stringify({service:"tenant-portal",mode,productionReady:false}),200,{"Content-Type":"application/json"});
   if(p==="/portal.css"&&method!=="POST")return response(css,200,{"Content-Type":"text/css; charset=utf-8"});
   if(p==="/portal.js"&&method!=="POST")return response(clientScript,200,{"Content-Type":"application/javascript; charset=utf-8"});
   if(method==="POST"){
    if(request.headers.get("origin")!==origin)throw new PortalError(403,"Invalid submission origin.");
    const type=request.headers.get("content-type")??"",isUpload=/^\/requests\/[^/]+\/attachments$/.test(p);
    if(isUpload?!type.startsWith("multipart/form-data;"):!type.startsWith("application/x-www-form-urlencoded"))throw new PortalError(415,"Unsupported form format.");
    const limit=isUpload?MAX:32*1024;
    if(p!=="/signin"&&!u)throw new PortalError(401,"Sign in to continue.");
    if(Number(request.headers.get("content-length")??0)>limit)throw new PortalError(413,"Request too large.");
    const bytes=await request.arrayBuffer();if(bytes.byteLength>limit)throw new PortalError(413,"Request too large.");
    try{form=await new Response(bytes,{headers:{"Content-Type":type}}).formData()}catch{throw new PortalError(400,"Invalid form submission.")}
    if(p==="/signin"){
     if(u)throw new PortalError(409,"Sign out before redeeming a new invitation.");
     const a=await store.redeem(form.get("code"));return redirect(safeReturn(form.get("returnTo")),{"Set-Cookie":cookie(a.token,secure)})
    }
    if(!u)throw new PortalError(401,"Sign in to continue.");
    await store.requireCsrf(u,form.get("csrf"));
    if(p==="/signout"){await store.logout(token);return redirect("/signin",{"Set-Cookie":cookie("",secure)})}
   }
   if(!u){if(method==="POST")throw new PortalError(401,"Sign in to continue.");return p==="/signin"?response(signin("",mode,safeReturn(url.searchParams.get("returnTo")))):redirect(safeReturn(p)==="/"?"/signin":"/signin?"+new URLSearchParams({returnTo:safeReturn(p)}))}
   if(p==="/signin"&&method!=="POST")return redirect("/");
   if(method!=="POST"){
    if(p==="/account")return response(accountPage(u));
    if(p==="/staff/properties"&&u.role==="admin")return response(staffPropertiesPage(u,await store.staffProperties(u)));
    if(p==="/staff/appointments"&&u.role==="admin")return response(staffAppointmentsPage(u,await store.staffAppointments(u)));
    if(p==="/")return response(listPage(u,await store.list(u,Object.fromEntries(url.searchParams)),url,await store.memberships(u),await store.appointments(u)));
    if(p==="/new"&&u.role==="tenant")return response(newPage(u,await store.memberships(u),url.searchParams.get("category")));
    if(p==="/tenancy"&&u.role==="tenant")return response(tenancyPage(u,await store.memberships(u),await store.appointments(u),await store.notices(u)));
    if(p==="/documents"&&u.role==="tenant")return response(documentsPage(u,await store.documents(u),url));
    if(p==="/help"&&u.role==="tenant")return response(helpPage(u,url,await store.memberships(u)));
    const doc=p.match(/^\/documents\/([^/]+)$/);if(doc){const d=await store.document(u,doc[1]);return response(d.body,200,{"Content-Type":"text/plain; charset=utf-8","Content-Disposition":'attachment; filename="tenancy-information.txt"'})}
    const file=p.match(/^\/requests\/([^/]+)\/attachments\/([^/]+)$/);
    if(file){const a=await store.download(u,file[1],file[2]);return response(a.bytes,200,{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+a.filename.replaceAll('"',"_")+'"'})}
    const detail=p.match(/^\/requests\/([^/]+)$/);if(detail){const d=await store.details(u,detail[1]);if(method==="GET"&&u.role==="tenant")await store.markRead(u,detail[1]);return response(detailPage(u,d,"",u.role==="admin"?(await store.list(u)).rows:[]));}
   }else{
    if(p==="/requests"){
     const id=await store.create(u,field(form.get("tenancy"),"Property",80),requestInput(form));return redirect("/requests/"+id)
    }
    const contact=p.match(/^\/staff\/properties\/([^/]+)\/contacts$/);if(contact){await store.verifyContacts(u,contact[1],{label:form.get("label"),channel:form.get("channel"),afterHours:form.get("afterHours"),reference:form.get("reference"),confirmed:form.get("confirmed")});return redirect("/staff/properties")}
    const appointment=p.match(/^\/appointments\/([^/]+)\/response$/);if(appointment){await store.appointmentResponse(u,appointment[1],form.get("response"),form.get("details"));return redirect("/tenancy#appointments")}
    const m=p.match(/^\/requests\/([^/]+)\/(reply|triage|attachments|work-order|resolution|urgent-ack)$/);
    if(m){
     const [,id,action]=m;
     if(action==="reply")await store.reply(u,id,form.get("body"),form.get("kind"));
     if(action==="triage")await store.update(u,id,{status:form.get("status"),priority:form.get("priority"),assigned:form.get("assigned"),revision:form.get("revision")});
     if(action==="work-order")await store.workOrder(u,id);
     if(action==="urgent-ack")await store.acknowledgeUrgent(u,id,form.get("details"));
     if(action==="resolution")await store.resolution(u,id,form.get("decision"),form.get("details"));
     if(action==="attachments"){const files=form.getAll("file");if(!files.length||files.length>10||files.some(f=>!(f instanceof File)||!f.size||f.size>10*1024*1024))throw new PortalError(400,"Choose up to 10 files, each up to 10 MB.");const evidence=await Promise.all(files.map(async f=>({name:f.name,bytes:Buffer.from(await f.arrayBuffer())})));await store.uploadMany(u,id,evidence)}
     return redirect("/requests/"+id);
    }
    const m2=p.match(/^\/requests\/([^/]+)\/attachments\/([^/]+)\/review$/);
    if(m2){await store.review(u,m2[1],m2[2],form.get("state"),form.get("reference"));return redirect("/requests/"+m2[1])}
   }
   throw new PortalError(404,"Request or record not found.");
  }catch(e){
   const status=e instanceof PortalError?e.status:500,msg=status>=500?"The request could not be completed. Please try again.":e.message;
   if(p==="/signin"&&!u)return response(signin(msg,mode,safeReturn(form?.get("returnTo"))),status);
   if(p==="/requests"&&method==="POST"&&u?.role==="tenant"&&status===400&&form){const values=Object.fromEntries([...form.entries()].filter(([k,v])=>typeof v==="string"&&k!=="csrf"));return response(newPage(u,await store.memberships(u),values.category,msg,values),status)}
   return response(page("Request not completed",'<h1>Request not completed</h1><p><a href="/">Return to workspace</a></p>',u,"",msg),status);
  }
 };
}
