import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readConfig} from './config.mjs';
import {FLOWS,SECTORS,getFlow,VERSION,SERVICE_INTERESTS} from '../public/workflows.mjs';
import {createLabStore} from './lab-store.mjs';
import {handleLab,labAllowed,tokenFrom} from './lab-http.mjs';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const security={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'"};
const assetPaths=Object.fromEntries(['onboarding.css','wizard.mjs','workflows.mjs','client.mjs','workspace.mjs'].map(file=>['/assets/'+file,['../public/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8']]));
function handoffs(config){
 const contact=config.marketingOrigin?'<a class="button secondary" href="'+escape(new URL('/contact',config.marketingOrigin).href)+'">Contact ProInspect</a>':'<p class="muted">Contact handover is not configured.</p>';
 const signIn=config.platformOrigin?'<a class="button secondary" href="'+escape(new URL('/signin',config.platformOrigin).href)+'">Existing account sign-in</a>':'<p class="muted">Operational sign-in is not connected.</p>';
 return '<section class="handoffs" aria-label="Existing application handover">'+contact+signIn+'</section>';
}
function shell(config,title,content,script='',actor=null){
 const lab=config.lab===true;
 const links=lab?'<a class="header-link" href="/lab">Sample account</a> '+(actor?.role==='applicant'?'<a class="header-link" href="/applications">My applications</a>':actor?'<a class="header-link" href="/admin">Admin workspace</a>':''):'';
 return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+escape(title)+' | ProInspect</title><link rel="stylesheet" href="/assets/onboarding.css">'+(script?'<script type="module" src="/assets/'+script+'"></script>':'')+'</head><body><a class="skip" href="#main">Skip to content</a><header><div class="header-inner"><a class="brand" href="/">ProInspect<span>PROPERTY SERVICES · ONBOARDING</span></a><nav aria-label="Application navigation"><a class="header-link" href="/">All solutions</a> '+links+'</nav></div></header><main id="main" tabindex="-1"><p class="eyebrow">'+(lab?'LOCAL SYNTHETIC OPERATIONS LAB':'PRIVATE STAGING DESIGN PREVIEW')+'</p><div class="notice">'+(lab?'Synthetic records only. Sample identities, decisions and payments are isolated from the operational platform. Never enter real customer information.':'Planning preview only. No customer records, bookings, agreements or payments are created.')+'</div>'+content+handoffs(config)+'</main><footer>ProInspect Property Services · '+escape(config.environment)+' · Workflow '+VERSION+'</footer></body></html>';
}
const uid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export function createOnboardingServer(config,{store:injected}={}){
 const store=config.lab?(injected??createLabStore(config.labDb)):null;
 const server=createServer(async(req,res)=>{
  function send(status,body,type='text/plain; charset=utf-8',extra={}){
   res.writeHead(status,{...security,...(config.lab?{'Content-Security-Policy':security['Content-Security-Policy'].replace("connect-src 'none'","connect-src 'self'")}:{ }),'Content-Type':type,...extra});res.end(req.method==='HEAD'?undefined:body);
  }
  function json(status,body,extra={}){return send(status,JSON.stringify(body),'application/json; charset=utf-8',extra);}
  let actor=null;
  const page=(status,title,body,script='')=>send(status,shell(config,title,body,script,actor),'text/html; charset=utf-8');
  try{
   if(config.lab&&!labAllowed(req,config))return send(404,'Not found');
   const raw=req.url??'';
   if(!raw.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||raw.length>2048)return send(400,'Invalid request target');
   const url=new URL(raw,config.appOrigin);if(url.origin!==config.appOrigin)return send(400,'Invalid request target');
   const path=url.pathname;
   if(config.lab&&path.startsWith('/api/v1/'))return await handleLab(req,res,path,config,store,json);
   if(!['GET','HEAD'].includes(req.method))return send(405,'Method not allowed','text/plain; charset=utf-8',{Allow:'GET, HEAD',Connection:'close'});
   if(path==='/api/health')return json(200,{ok:true,application:'onboarding',environment:config.environment,source:config.source,flowVersion:VERSION,transactionsEnabled:false,syntheticLab:config.lab===true});
   if(path==='/robots.txt')return send(200,'User-agent: *\nDisallow: /\n');
   if(Object.hasOwn(assetPaths,path)){const [file,type]=assetPaths[path];return send(200,await readFile(new URL(file,import.meta.url)),type);}
   if(config.lab)actor=store.actor(tokenFrom(req));
   if(path==='/'){
    const cards=SECTORS.map((id,i)=>{const f=FLOWS[id];return '<a class="tile" href="/'+id+'"><span class="tile-mark">'+String(i+1).padStart(2,'0')+'</span><h2>'+escape(f.title)+'</h2><p>'+escape(f.description)+'</p><span class="availability">'+escape(f.release.replaceAll('-',' '))+'</span><span class="link">Explore pathway &rarr;</span></a>';}).join('');
    return page(200,'Get started','<h1>How can we assist you?</h1><p class="intro">Choose your property, workspace, project or subscription journey.</p><div class="grid">'+cards+'</div><section class="panel"><h2>Already have a ProInspect account?</h2><p>Use an authorised sign-in or invitation. Selecting an engagement never grants property access.</p><div class="actions"><a class="button secondary" href="/invitation">Accept an invitation</a>'+(config.lab?'<a class="button secondary" href="/lab">Choose a synthetic test account</a>':'')+'</div></section>');
   }
   if(path==='/invitation')return page(200,'Invitation','<h1>Invitation-only access</h1><p>Use an invitation from your authorised property representative. No customer application is required.</p>'+(config.lab?'<div id="workspace" data-page="invitation"></div>':'<p class="notice">Invitation verification is not connected in this environment. Use the existing operational application.</p>'),config.lab?'workspace.mjs':'');
   if(config.lab&&path==='/lab')return page(200,'Sample account','<h1>Synthetic test identity</h1><div id="workspace" data-page="login"></div>','workspace.mjs');
   if(config.lab&&(path==='/applications'||path==='/admin')){
    const staff=path==='/admin';if(!actor||staff&&actor.role==='applicant'||!staff&&actor.role!=='applicant')return page(actor?403:401,'Access required','<h1>Sample account required</h1><a class="button" href="/lab">Choose an authorised sample identity</a>');
    return page(200,staff?'Onboarding administration':'My applications','<h1>'+(staff?'Onboarding management':'My applications')+'</h1><div id="workspace" data-page="'+(staff?'admin':'applications')+'"></div>','workspace.mjs');
   }
   const match=path.match(new RegExp('^/(applications|admin)/('+uid+')(/edit)?$'));
   if(config.lab&&match){
    const [,area,id,edit]=match,staff=area==='admin';
    if(!actor||staff&&actor.role==='applicant'||!staff&&actor.role!=='applicant'||staff&&edit)return page(actor?403:401,'Access required','<h1>Access required</h1><a class="button" href="/lab">Choose a sample identity</a>');
    let record;try{record=store.details(actor,id);}catch(e){if(e.status===404)return page(404,'Not found','<h1>Application not found</h1>');throw e;}
    if(edit){if(!['draft','information_required'].includes(record.status))return page(409,'Not editable','<h1>This application is not editable</h1><a class="button" href="/applications/'+id+'">View status</a>');return page(200,'Edit application','<h1>'+escape(FLOWS[record.sector].title)+'</h1><div id="wizard" data-sector="'+record.sector+'" data-mode="edit" data-application="'+id+'" data-interest="'+escape(Object.hasOwn(SERVICE_INTERESTS[record.sector],url.searchParams.get('service')??'')?url.searchParams.get('service'):'')+'"></div>','wizard.mjs');}
    return page(200,'Application details','<h1>'+escape(FLOWS[record.sector].title)+'</h1><div id="workspace" data-page="'+(staff?'admin-detail':'detail')+'" data-application="'+id+'"></div>','workspace.mjs');
   }
   const id=path.slice(1),flow=getFlow(id);
   if(flow){
    const interest=url.searchParams.get('service');const safeInterest=interest&&Object.hasOwn(SERVICE_INTERESTS[id],interest)?interest:'';
    if(config.lab&&(!actor||actor.role!=='applicant'))return page(200,flow.title,'<h1>'+escape(flow.title)+'</h1><p>Choose a synthetic applicant to create a persisted test application.</p><a class="button" href="/lab">Choose sample account</a>');
    return page(200,flow.title,'<a class="back" href="/">← All solutions</a><h1>'+escape(flow.title)+'</h1><p class="intro">'+escape(flow.description)+'</p><p class="availability">'+escape(flow.release.replaceAll('-',' '))+'</p><div id="wizard" data-sector="'+id+'" data-mode="'+(config.lab?'create':'preview')+'" data-interest="'+escape(safeInterest)+'"><noscript>Enable JavaScript to explore this journey.</noscript></div>','wizard.mjs');
   }
   return page(404,'Not found','<h1>Page not found</h1><a class="button" href="/">Return to solutions</a>');
  }catch(e){
   if(res.headersSent){res.destroy();return;}
   if(Number.isInteger(e.status)&&e.status>=400&&e.status<500)return json(e.status,{error:{code:e.code??'REQUEST_ERROR',message:e.message,details:e.details}},{...(e.status===413?{Connection:'close'}:{})});
   console.error(JSON.stringify({event:'onboarding.request_error'}));return json(500,{error:{code:'UNAVAILABLE',message:'Application unavailable'}});
  }
 });
 if(store)server.once('close',()=>store.close());
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=readConfig();if(config.lab)process.umask(0o077);const server=createOnboardingServer(config);
 server.listen(config.port,config.lab?'127.0.0.1':'0.0.0.0',()=>console.info(JSON.stringify({event:'onboarding.started',environment:config.environment,source:config.source,syntheticLab:config.lab})));
 process.on('SIGTERM',()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),9000).unref();});
}
