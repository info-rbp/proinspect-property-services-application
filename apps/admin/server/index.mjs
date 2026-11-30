import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readConfig} from './config.mjs';
import {ROLES} from '../public/model.mjs';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'"};
const assets={'/assets/app.mjs':['app.mjs','text/javascript; charset=utf-8'],'/assets/model.mjs':['model.mjs','text/javascript; charset=utf-8'],'/assets/admin.css':['admin.css','text/css; charset=utf-8']};
const html='<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>ProInspect | Admin Operations</title><link rel="stylesheet" href="/assets/admin.css"><script type="module" src="/assets/app.mjs"></script></head><body><a href="#app" class="skip">Skip to content</a><header class="top"><div class="brand">ProInspect<small>PROPERTY SERVICES · ADMIN OPERATIONS</small></div><label>Demonstration role <select id="role">'+Object.entries(ROLES).map(([id,r])=>'<option value="'+id+'">'+r.label+'</option>').join('')+'</select></label></header><div class="shell"><aside class="sidebar"><p class="nav-title">OPERATIONS</p><nav id="navigation" aria-label="Admin workspace"></nav><div class="sidefoot"><small>Private design preview</small><p class="muted">Tenant · Client · Onboarding · Operations</p></div></aside><main id="app" tabindex="-1"><h1>Admin Operations</h1><p>Loading demonstration. Use fictitious information only.</p><noscript>JavaScript is required for this preview.</noscript></main></div><footer>ProInspect Property Services · Synthetic records only · No operational transactions</footer></body></html>';
export function createAdminServer(config){
 return createServer(async(req,res)=>{
  const send=(code,body,type='text/plain; charset=utf-8',extra={})=>{res.writeHead(code,{...headers,'Content-Type':type,...extra});res.end(req.method==='HEAD'?undefined:body)};
  try{
   if(!['GET','HEAD'].includes(req.method))return send(405,'Method not allowed','text/plain; charset=utf-8',{Allow:'GET, HEAD',Connection:'close'});
   const raw=req.url??'';if(!raw.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||raw.length>2048)return send(400,'Invalid request target');
   const url=new URL(raw,'http://admin.invalid');if(url.origin!=='http://admin.invalid')return send(400,'Invalid request target');
   const path=url.pathname;
   if(path==='/api/health')return send(200,JSON.stringify({ok:true,application:'admin',environment:config.environment,source:config.source,transactionsEnabled:false,productionReady:false}),'application/json; charset=utf-8');
   if(path==='/robots.txt')return send(200,'User-agent: *\nDisallow: /\n');
   if(Object.hasOwn(assets,path)){const [file,type]=assets[path];return send(200,await readFile(new URL('../public/'+file,import.meta.url)),type)}
   if(path==='/')return send(200,html,'text/html; charset=utf-8');
   return send(404,'Not found');
  }catch{if(!res.headersSent)send(500,'Application unavailable');else res.destroy();console.error(JSON.stringify({event:'admin.request_error'}))}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=readConfig(),server=createAdminServer(config);
 server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=5000;
 server.listen(config.port,config.environment==='local'?'127.0.0.1':'0.0.0.0',()=>console.info(JSON.stringify({event:'admin.started',environment:config.environment,source:config.source})));
 process.once('SIGTERM',()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),9000).unref()});
}
