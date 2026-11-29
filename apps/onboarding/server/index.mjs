import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readConfig} from './config.mjs';
import {FLOWS,SECTORS,getFlow,FLOW_VERSION} from '../public/flows.mjs';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const security={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'"};
const assetPaths={'/assets/onboarding.css':['../public/onboarding.css','text/css; charset=utf-8'],'/assets/wizard.mjs':['../public/wizard.mjs','text/javascript; charset=utf-8'],'/assets/flows.mjs':['../public/flows.mjs','text/javascript; charset=utf-8']};
function handoffs(config){
 const contact=config.marketingOrigin?'<a class="button secondary" href="'+escape(new URL('/contact',config.marketingOrigin).href)+'">Contact ProInspect</a>':'<p class="muted">Contact handover is not configured in this environment.</p>';
 const signIn=config.platformOrigin?'<a class="button secondary" href="'+escape(new URL('/signin',config.platformOrigin).href)+'">Existing account sign-in</a>':'<p class="muted">Operational sign-in is not connected.</p>';
 return '<section class="handoffs" aria-label="Existing application handover">'+contact+signIn+'</section>';
}
function shell(config,title,content,sector=''){
 return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+escape(title)+' | ProInspect</title><link rel="stylesheet" href="/assets/onboarding.css">'+(sector?'<script type="module" src="/assets/wizard.mjs"></script>':'')+'</head><body><a class="skip" href="#main">Skip to content</a><header><div class="header-inner"><a class="brand" href="/">ProInspect<span>PROPERTY SERVICES · ONBOARDING</span></a><a class="header-link" href="/">All solutions</a></div></header><main id="main" tabindex="-1"><p class="eyebrow">PRIVATE STAGING DESIGN PREVIEW</p><div class="notice">Planning preview only. Use general selections, not real customer information. No records, bookings, agreements or payments are created.</div>'+content+handoffs(config)+'</main><footer>ProInspect Property Services · '+escape(config.environment)+' · Design '+FLOW_VERSION+'</footer></body></html>';
}
export function createOnboardingServer(config){
 return createServer(async(req,res)=>{
  function send(status,body,type='text/plain; charset=utf-8',extra={}){
   res.writeHead(status,{...security,'Content-Type':type,...extra});res.end(req.method==='HEAD'?undefined:body);
  }
  try{
   if(!['GET','HEAD'].includes(req.method))return send(405,'Method not allowed','text/plain; charset=utf-8',{Allow:'GET, HEAD',Connection:'close'});
   const raw=req.url??'';
   if(!raw.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||raw.length>2048)return send(400,'Invalid request target');
   const url=new URL(raw,config.appOrigin);if(url.origin!==config.appOrigin)return send(400,'Invalid request target');
   const path=url.pathname;
   if(path==='/api/health')return send(200,JSON.stringify({ok:true,application:'onboarding',environment:config.environment,source:config.source,flowVersion:FLOW_VERSION,transactionsEnabled:false}),'application/json; charset=utf-8');
   if(path==='/robots.txt')return send(200,'User-agent: *\nDisallow: /\n');
   if(Object.hasOwn(assetPaths,path)){const [file,type]=assetPaths[path];return send(200,await readFile(new URL(file,import.meta.url)),type);}
   if(path==='/'){
    const cards=SECTORS.map(id=>{const f=FLOWS[id];return '<a class="tile" href="/'+id+'"><span class="tile-mark">'+f.mark+'</span><h2>'+escape(f.title)+'</h2><p>'+escape(f.description)+'</p><span class="availability">'+escape(f.status)+'</span><span class="link">Explore pathway &rarr;</span></a>';}).join('');
    return send(200,shell(config,'Get started','<h1>How can we assist you?</h1><p class="intro">Choose your property, workspace, project or subscription journey.</p><div class="grid">'+cards+'</div><section class="panel"><h2>Already have a ProInspect account?</h2><p>Use the existing authorised sign-in or the invitation sent by your property representative. This preview never grants occupant access.</p></section>'),'text/html; charset=utf-8');
   }
   const id=path.slice(1),flow=getFlow(id);
   if(flow)return send(200,shell(config,flow.title,'<a class="back" href="/">← All solutions</a><h1>'+escape(flow.title)+'</h1><p class="intro">'+escape(flow.description)+'</p><p class="availability">'+escape(flow.status)+'</p><div id="wizard" data-sector="'+id+'"><noscript><p>Enable JavaScript to explore the interactive planning screens. No application is created.</p></noscript></div>',id),'text/html; charset=utf-8');
   return send(404,shell(config,'Not found','<h1>Page not found</h1><a class="button" href="/">Return to solutions</a>'),'text/html; charset=utf-8');
  }catch{if(!res.headersSent)send(500,'Application unavailable');else res.destroy();console.error(JSON.stringify({event:'onboarding.request_error'}));}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=readConfig();const server=createOnboardingServer(config);
 server.listen(config.port,'0.0.0.0',()=>console.info(JSON.stringify({event:'onboarding.started',environment:config.environment,source:config.source})));
 process.on('SIGTERM',()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),9000).unref();});
}
