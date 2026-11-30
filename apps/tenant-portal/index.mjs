import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { openStore } from "./store.mjs";
import { makeHandler } from "./app.mjs";
if(process.env.K_SERVICE||process.env.APP_ENV&&process.env.APP_ENV!=="local")throw new Error("The Tenant Portal development adapter is local-only. Approved production identity and data adapters are required.");
const port=Number(process.env.TENANT_PORT??5175);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error("Invalid TENANT_PORT");
process.umask(0o077);
const dir=resolve(".tenant-local");mkdirSync(dir,{recursive:true,mode:0o700});
const store=openStore(resolve(dir,"portal.sqlite"));store.seed();
const args=process.argv.slice(2);
if(args[0]==="invite"){
 if(!["tenant-a","tenant-b","admin-a"].includes(args[1]))throw new Error("Choose tenant-a, tenant-b or admin-a.");
 console.log("One-time local invitation (expires in 15 minutes): "+store.invite(args[1]));store.close();
}else{
 const origin="http://127.0.0.1:"+port,handler=makeHandler(store,origin);
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host||!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.includes("\\")){res.writeHead(400);res.end("Invalid request");return}
   const chunks=[];let n=0;
   for await(const chunk of req.iterator({destroyOnReturn:false})){n+=chunk.length;if(n>10*1024*1024+65536){res.writeHead(413,{"Connection":"close"});res.end("Request too large");return}chunks.push(chunk)}
   const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:["GET","HEAD"].includes(req.method)?undefined:Buffer.concat(chunks)});
   const r=await handler(request);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(req.method==="HEAD"?undefined:Buffer.from(await r.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(500,{"Cache-Control":"no-store"});res.end("Request failed")}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;server.listen(port,"127.0.0.1",()=>console.log("Tenant Portal (local, synthetic data): "+origin));
 for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close(()=>{store.close();process.exit(0)}));
}
