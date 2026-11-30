import { createServer } from "node:http";
import { makeHandler } from "./app.mjs";
import { strictOrigin,createServiceTokenProvider,createCoreClient } from "./core-client.mjs";
if(process.env.APP_ENV!=="staging"||process.env.TENANT_INTEGRATION_APPROVED!=="true")throw new Error("Restricted staging integration requires explicit approval. Production activation is disabled.");
const origin=strictOrigin(process.env.TENANT_ORIGIN),coreOrigin=strictOrigin(process.env.CORE_ORIGIN);
if(origin===coreOrigin)throw new Error("Operational API must be a distinct private authority");
const port=Number(process.env.PORT??8080);if(!Number.isInteger(port)||port<1||port>65535)throw new Error("Invalid PORT");
const makeStore=createCoreClient({coreOrigin,getServiceToken:createServiceTokenProvider(coreOrigin)});
const server=createServer(async(req,res)=>{
 try{
  if(!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.includes("\\")){res.writeHead(400);res.end("Invalid request");return}
  const chunks=[];let size=0;for await(const chunk of req.iterator({destroyOnReturn:false})){size+=chunk.length;if(size>30*1024*1024+65536){res.writeHead(413,{"Connection":"close"});res.end("Request too large");return}chunks.push(chunk)}
  const headers=new Headers(req.headers);for(const h of ["authorization","x-serverless-authorization","x-proinspect-session","x-proinspect-csrf","x-forwarded-host","x-forwarded-for"])headers.delete(h);
  const request=new Request(origin+req.url,{method:req.method,headers,body:["GET","HEAD"].includes(req.method)?undefined:Buffer.concat(chunks)});
  const response=await makeHandler(makeStore(),origin,{mode:"staging"})(request);
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(req.method==="HEAD"?undefined:Buffer.from(await response.arrayBuffer()));
 }catch{if(!res.headersSent)res.writeHead(503,{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"});res.end("Operational integration unavailable")}
});
server.requestTimeout=35000;server.headersTimeout=10000;server.listen(port,"0.0.0.0");
