import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat,readFile } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createRequestHandler } from 'react-router';
import * as build from '../build/server/index.js';
import { readConfig,clientAddress } from './config.mjs';
import { createWorkspaceHandler, isWorkspacePath } from '../../workspaces/handler.mjs';
const release=JSON.parse(await readFile(new URL('../build/server/release.json',import.meta.url),'utf8'));
export function startServer(input=process.env,dependencies={},localIdentity=null) {
const config=readConfig({...input,BUILD_SHA:release.source||input.BUILD_SHA});
if(localIdentity && (config.env.APP_ENV!=='local'||new URL(config.env.APP_ORIGIN).hostname!=='127.0.0.1')) throw Error('Development identity requires loopback.');
const workspaces=createWorkspaceHandler(input,config.env.APP_ORIGIN,dependencies);
const handler=createRequestHandler(build,'production');
const publicRequest=build.entry.module.handlePublicRequest;
if(typeof publicRequest!=='function')throw new Error('Server build is missing portable request entry');
const clientRoot=fileURLToPath(new URL('../build/client/',import.meta.url)).replace(/\/$/,'');
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.avif':'image/avif','.gif':'image/gif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.json':'application/json','.txt':'text/plain; charset=utf-8','.pdf':'application/pdf'};
function plain(res,status,message){if(res.headersSent){res.destroy();return;}res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',...(status===413?{'Connection':'close'}:{})});res.end(message);}
async function staticFile(req,res,url){
 if(!['GET','HEAD'].includes(req.method))return false;
 const pathname=decodeURIComponent(url.pathname);
 if(!pathname.startsWith('/assets/')&&!pathname.startsWith('/marketing-media/')&&!['/favicon.ico','/favicon.svg','/logo.svg'].includes(pathname))return false;
 const file=resolve(clientRoot,'.'+pathname);
 if(!file.startsWith(clientRoot+sep)||!mime[extname(file)]||pathname.split('/').some(p=>p.startsWith('.'))){plain(res,404,'Not found');return true;}
 try{
  const info=await stat(file);if(!info.isFile()){plain(res,404,'Not found');return true;}
  const headers={'Content-Type':mime[extname(file)],'Content-Length':String(info.size),'X-Content-Type-Options':'nosniff','Cache-Control':pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'public, max-age=300'};
  if(config.env.INDEXING_ENABLED!=='true'||req.headers.host!==new URL(config.env.APP_ORIGIN).host)headers['X-Robots-Tag']='noindex, nofollow';
  res.writeHead(200,headers);if(req.method==='HEAD')res.end();else await pipeline(createReadStream(file),res);return true;
 }catch{if(!res.headersSent)plain(res,404,'Not found');else res.destroy();return true;}
}
async function body(req){
 const chunks=[];let size=0;
 for await(const chunk of req.iterator({destroyOnReturn:false})){size+=chunk.length;if(size>20000){const e=new Error('Body too large');e.status=413;throw e;}chunks.push(chunk);}
 return Buffer.concat(chunks);
}
async function sendResponse(req,res,response){
 const responseHeaders={};
  for(const [key,value] of response.headers)if(key!=='set-cookie')responseHeaders[key]=value;
  const cookies=response.headers.getSetCookie();if(cookies.length)responseHeaders['set-cookie']=cookies;
  res.writeHead(response.status,responseHeaders);
  if(req.method==='HEAD'||!response.body){await response.body?.cancel();res.end();}else await pipeline(Readable.fromWeb(response.body),res);
}
const server=createServer(async(req,res)=>{
 const controller=new AbortController();
 res.once('close',()=>{if(!res.writableEnded)controller.abort();});
 try{
  if(!req.url||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\'))return plain(res,400,'Invalid request target');
  // Never derive the public origin from arbitrary Host or forwarded headers.
  const url=new URL(config.env.APP_ORIGIN+req.url);
  if(localIdentity && url.pathname.startsWith('/development/identity/')){
    if(req.headers.host!==new URL(config.env.APP_ORIGIN).host) return plain(res,400,'Invalid development host');
    const data=req.method==='POST'?await body(req):undefined;
    const request=new Request(url,{method:req.method,headers:req.headers,body:data});
    return await sendResponse(req,res,await localIdentity(request));
  }
  if(isWorkspacePath(url.pathname)){
    const headers=new Headers();for(const [name,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(name,v);
    const request=new Request(url,{method:req.method,headers,signal:controller.signal,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
    return await sendResponse(req,res,await workspaces.handle(request));
  }
  if(await staticFile(req,res,url))return;
  if(!['GET','HEAD','POST'].includes(req.method))return plain(res,405,'Method not allowed');
  if(req.method==='POST'&&!['/contact','/contact.data'].includes(url.pathname)&&!url.pathname.startsWith('/api/'))return plain(res,405,'Method not allowed');
  if(req.method==='POST'&&Number(req.headers['content-length']??0)>20000)return plain(res,413,'Request too large');
  const headers=new Headers();
  for(const [key,value] of Object.entries(req.headers)){if(typeof value==='string')headers.set(key,value);else if(Array.isArray(value))for(const item of value)headers.append(key,item);}
  // Infrastructure credentials and spoofable proxy identity are not passed to route loaders.
  for(const h of ['authorization','x-serverless-authorization','x-proinspect-client-ip','cf-connecting-ip','x-forwarded-for','x-forwarded-host','x-forwarded-proto'])headers.delete(h);
  const request=new Request(url,{method:req.method,headers,body:req.method==='POST'?await body(req):undefined,signal:controller.signal});
  const requestEnv={...config.env,RELEASE:release.release,RELEASE_FINGERPRINT:release.fingerprint,SOURCE_ORIGIN:release.source?'image':'environment',INDEXING_ENABLED:config.env.INDEXING_ENABLED==='true'&&req.headers.host===new URL(config.env.APP_ORIGIN).host?'true':'false'};
  const response=await publicRequest(request,requestEnv,clientAddress(config,req.headers,req.socket.remoteAddress),handler);
  await sendResponse(req,res,response);
 }catch(error){
  console.error(JSON.stringify({severity:'ERROR',event:'marketing_request_error',error:error?.status===413?'body_limit':'request_failed'}));
  plain(res,error?.status===413?413:500,error?.status===413?'Request too large':'Request failed');
 }
});
server.requestTimeout=35000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
server.listen(config.port,localIdentity?'127.0.0.1':'0.0.0.0',()=>console.log(JSON.stringify({severity:'INFO',event:'marketing_ready',port:config.port,environment:config.env.APP_ENV,source:config.env.BUILD_SHA})));
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{server.close(async()=>{await workspaces.close();process.exit(0);});setTimeout(()=>process.exit(1),9000).unref();});

return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) startServer();
