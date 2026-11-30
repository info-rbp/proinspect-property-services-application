import { readFile } from "node:fs/promises";
import { PortalError, requestInput, field } from "./domain.mjs";
import { page,signin,listPage,newPage,detailPage,tenancyPage,documentsPage,helpPage,accountPage } from "./ui.mjs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const response=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8",...extra}});
const redirect=(location,extra={})=>response(null,303,{Location:location,...extra});
const cookie=(token,secure)=>"pi_session="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(token?28800:0)+(secure?"; Secure":"");
const session=request=>request.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith("pi_session="))?.slice(11)??"";
const css=await readFile(new URL("./portal.css",import.meta.url),"utf8");
const MAX=10*1024*1024+65536;
export function makeHandler(store,origin){
 const secure=new URL(origin).protocol==="https:";
 return async function handler(request){
  const url=new URL(request.url),p=url.pathname,method=request.method,token=session(request);
  let u=store.auth(token),form;
  try{
   if(url.origin!==origin)throw new PortalError(400,"Invalid request origin.");
   if(!["GET","HEAD","POST"].includes(method))throw new PortalError(405,"Method not allowed.");
   if(p==="/healthz"&&method!=="POST")return response(JSON.stringify({service:"tenant-portal",mode:"local",productionReady:false}),200,{"Content-Type":"application/json"});
   if(p==="/portal.css"&&method!=="POST")return response(css,200,{"Content-Type":"text/css; charset=utf-8"});
   if(method==="POST"){
    if(request.headers.get("origin")!==origin)throw new PortalError(403,"Invalid submission origin.");
    const type=request.headers.get("content-type")??"",isUpload=/^\/requests\/[^/]+\/attachments$/.test(p);
    if(isUpload?!type.startsWith("multipart/form-data;"):!type.startsWith("application/x-www-form-urlencoded"))throw new PortalError(415,"Unsupported form format.");
    const limit=isUpload?MAX:32*1024;
    if(Number(request.headers.get("content-length")??0)>limit)throw new PortalError(413,"Request too large.");
    const bytes=await request.arrayBuffer();if(bytes.byteLength>limit)throw new PortalError(413,"Request too large.");
    try{form=await new Response(bytes,{headers:{"Content-Type":type}}).formData()}catch{throw new PortalError(400,"Invalid form submission.")}
    if(p==="/signin"){
     const a=store.redeem(form.get("code"));return redirect("/",{"Set-Cookie":cookie(a.token,secure)})
    }
    if(!u)throw new PortalError(401,"Sign in to continue.");
    store.requireCsrf(u,form.get("csrf"));
    if(p==="/signout"){store.logout(token);return redirect("/signin",{"Set-Cookie":cookie("",secure)})}
   }
   if(!u){if(method==="POST")throw new PortalError(401,"Sign in to continue.");return p==="/signin"?response(signin()):redirect("/signin")}
   if(p==="/signin"&&method!=="POST")return redirect("/");
   if(method!=="POST"){
    if(p==="/account")return response(accountPage(u));
    if(p==="/")return response(listPage(u,store.list(u),url,store.memberships(u)));
    if(p==="/new"&&u.role==="tenant")return response(newPage(u,store.memberships(u),url.searchParams.get("category")));
    if(p==="/tenancy"&&u.role==="tenant")return response(tenancyPage(u,store.memberships(u)));
    if(p==="/documents"&&u.role==="tenant")return response(documentsPage(u,store.documents(u)));
    if(p==="/help"&&u.role==="tenant")return response(helpPage(u));
    const doc=p.match(/^\/documents\/([^/]+)$/);if(doc){const d=store.document(u,doc[1]);return response(d.body,200,{"Content-Type":"text/plain; charset=utf-8","Content-Disposition":'attachment; filename="tenancy-information.txt"'})}
    const file=p.match(/^\/requests\/([^/]+)\/attachments\/([^/]+)$/);
    if(file){const a=store.download(u,file[1],file[2]);return response(a.bytes,200,{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+a.filename.replaceAll('"',"_")+'"'})}
    const detail=p.match(/^\/requests\/([^/]+)$/);if(detail)return response(detailPage(u,store.details(u,detail[1]),"",u.role==="admin"?store.list(u):[]));
   }else{
    if(p==="/requests"){
     const id=store.create(u,field(form.get("tenancy"),"Property",80),requestInput(form));return redirect("/requests/"+id)
    }
    const m=p.match(/^\/requests\/([^/]+)\/(reply|triage|attachments|work-order)$/);
    if(m){
     const [,id,action]=m;
     if(action==="reply")store.reply(u,id,form.get("body"),form.get("kind"));
     if(action==="triage")store.update(u,id,{status:form.get("status"),priority:form.get("priority"),assigned:form.get("assigned")});
     if(action==="work-order")store.workOrder(u,id);
     if(action==="attachments"){const f=form.get("file");if(!(f instanceof File))throw new PortalError(400,"Choose a file.");if(f.size>10*1024*1024)throw new PortalError(413,"File too large.");store.upload(u,id,f.name,Buffer.from(await f.arrayBuffer()))}
     return redirect("/requests/"+id);
    }
    const m2=p.match(/^\/requests\/([^/]+)\/attachments\/([^/]+)\/review$/);
    if(m2){store.review(u,m2[1],m2[2],form.get("state"),form.get("reference"));return redirect("/requests/"+m2[1])}
   }
   throw new PortalError(404,"Request or record not found.");
  }catch(e){
   const status=e instanceof PortalError?e.status:500,msg=status===500?"The request could not be completed.":e.message;
   if(p==="/signin"&&!u)return response(signin(msg),status);
   if(p==="/requests"&&method==="POST"&&u?.role==="tenant"&&status===400&&form){const values=Object.fromEntries([...form.entries()].filter(([k,v])=>typeof v==="string"&&k!=="csrf"));return response(newPage(u,store.memberships(u),values.category,msg,values),status)}
   return response(page("Request not completed",'<h1>Request not completed</h1><p><a href="/">Return to workspace</a></p>',u,"",msg),status);
  }
 };
}
