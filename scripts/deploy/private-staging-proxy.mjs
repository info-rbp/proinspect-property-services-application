/** CI-only loopback proxy: send the short-lived Cloud Run token only to the
 * exact approved staging service. Browser and acceptance logs never receive it. */
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
const origin=new URL(process.env.STAGING_SERVICE_URL??'');
if(origin.protocol!=='https:'||!origin.hostname.endsWith('.run.app')||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash)throw new Error('Expected Cloud Run HTTPS service URL');
const token=process.env.STAGING_ID_TOKEN;
if(!token)throw new Error('Missing short-lived staging identity token');
const server=createServer(async(req,res)=>{
 try{
  if(!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')){res.writeHead(400);res.end();return;}
  const headers=new Headers();
  for(const [k,v] of Object.entries(req.headers))if(typeof v==='string'&&!['host','connection','authorization','x-serverless-authorization','content-length','transfer-encoding','accept-encoding'].includes(k))headers.set(k,v);
  headers.set('X-Serverless-Authorization','Bearer '+token);
  const upstream=new URL(origin.origin+req.url);
  if(upstream.origin!==origin.origin)throw new Error('Invalid target');
  const opts={method:req.method,headers,redirect:'manual',signal:AbortSignal.timeout(45000)};
  if(!['GET','HEAD'].includes(req.method)){opts.body=Readable.toWeb(req);opts.duplex='half';}
  const r=await fetch(upstream,opts);
  const output={};
  for(const [k,v] of r.headers)if(!['connection','transfer-encoding','content-encoding','content-length','set-cookie'].includes(k))output[k]=v;
  if(output.location){
   const loc=new URL(output.location,origin);
   if(loc.origin!==origin.origin){await r.body?.cancel();res.writeHead(502);res.end('External redirect blocked during private acceptance');return;}
   // Preserve relative canonical redirects, rewrite absolute same-origin redirects.
   if(/^https?:\/\//.test(output.location))output.location=loc.pathname+loc.search+loc.hash;
  }
  res.writeHead(r.status,output);
  if(r.body&&req.method!=='HEAD')await pipeline(Readable.fromWeb(r.body),res);else{await r.body?.cancel();res.end();}
 }catch{if(!res.headersSent){res.writeHead(502);res.end('Private staging unavailable');}else res.destroy();}
});
server.listen(5174,'127.0.0.1');
