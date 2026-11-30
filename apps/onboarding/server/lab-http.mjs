// Local fixture service only. No production identity, network integrations or real payments.
const cookie='pi_onboarding_lab';
const actorIds=['applicant-a','applicant-b','reviewer','approver'];
const idPattern='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const localAddress=ip=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip);
export function tokenFrom(req){const tokens=(req.headers.cookie??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookie+'=')).map(s=>s.slice(cookie.length+1));return tokens.length===1&&/^[A-Za-z0-9_-]{43}$/.test(tokens[0])?tokens[0]:null;}
export function labAllowed(req,config){return config.lab===true&&config.environment==='local'&&localAddress(req.socket.remoteAddress)&&req.headers.host===new URL(config.appOrigin).host;}
function problem(status,code,message){throw Object.assign(Error(message),{status,code});}
async function jsonBody(req){
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']??''))problem(415,'CONTENT_TYPE','JSON required');
 if(Number(req.headers['content-length']??0)>32768)problem(413,'BODY_LIMIT','Request too large');
 const chunks=[];let count=0;
 for await(const chunk of req.iterator({destroyOnReturn:false})){count+=chunk.length;if(count>32768)problem(413,'BODY_LIMIT','Request too large');chunks.push(chunk);}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{problem(400,'INVALID_JSON','Invalid JSON');}
 if(!body||Array.isArray(body)||typeof body!=='object')problem(400,'INVALID_JSON','JSON object required');
 return body;
}
function keys(body,allowed){if(Object.keys(body).some(k=>!allowed.includes(k)))problem(422,'UNKNOWN_FIELD','Unexpected request field');}
const actions={
 submit:['revision'],withdraw:['revision'],claim:['revision'],verify:['revision','authority','evidence','note'],'request-information':['revision','question'],respond:['revision','requestId','answer'],'draft-proposal':['revision','scope','totalCents','paymentRequired'],'issue-proposal':['revision','proposalId'],'accept-proposal':['revision','proposalId','proposalVersion','contentHash','accept'],'record-test-payment':['revision','proposalId'],'approve-registration':['revision'],decline:['revision','reason'],activate:['revision']
};
export async function handleLab(req,res,path,config,store,send){
 if(!labAllowed(req,config))return send(404,{error:{code:'NOT_FOUND',message:'Not found'}});
 const method=req.method;
 if(!['GET','POST','PATCH'].includes(method))return send(405,{error:{code:'METHOD',message:'Method not allowed'}},{Allow:'GET, POST, PATCH',Connection:'close'});
 const token=tokenFrom(req),actor=store.actor(token);
 if(method!=='GET'&&(req.headers.origin!==config.appOrigin||req.headers['sec-fetch-site']==='cross-site'))return send(403,{error:{code:'ORIGIN',message:'Same-origin request required'}},{Connection:'close'});
 const body=method==='GET'?{}:await jsonBody(req),key=req.headers['idempotency-key'];
 if(path==='/api/v1/session'){
  if(method==='GET')return send(200,{actor:actor??null,fixtures:actorIds,mode:'synthetic-local-only'});
  if(method==='POST'){keys(body,['actorId','signout']);if(body.signout===true){store.logout(token);return send(200,{actor:null},{'Set-Cookie':cookie+'=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'});}
   if(!actorIds.includes(body.actorId))problem(422,'INVALID_ACTOR','Choose a sample identity');
   const s=store.session(body.actorId,token);return send(200,{actor:s.actor},{'Set-Cookie':cookie+'='+s.token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800'});
  }
 }
 if(!actor)return send(401,{error:{code:'SIGN_IN',message:'Select a local synthetic account first'}});
 if(path==='/api/v1/assets'&&method==='GET')return send(200,{assets:store.assets(actor)});
 if(path==='/api/v1/applications'){
  if(method==='GET')return send(200,{applications:store.list(actor)});
  if(method==='POST'){keys(body,['sector']);return send(201,store.create(actor,body,key));}
 }
 if(path==='/api/v1/invitations/accept'&&method==='POST'){keys(body,['code']);return send(200,store.acceptInvitation(actor,body,key));}
 const detail=path.match(new RegExp('^/api/v1/applications/('+idPattern+')$'));
 if(detail&&method==='GET')return send(200,store.details(actor,detail[1]));
 const step=path.match(new RegExp('^/api/v1/applications/('+idPattern+')/steps/([a-z-]+)$'));
 if(step&&method==='PATCH'){keys(body,['revision','values','partial']);if(body.partial!==undefined&&typeof body.partial!=='boolean')problem(422,'INVALID_INPUT','Invalid partial flag');return send(200,store.save(actor,step[1],step[2],body,key));}
 const command=path.match(new RegExp('^/api/v1/applications/('+idPattern+')/commands/([a-z-]+)$'));
 if(command&&method==='POST'&&Object.hasOwn(actions,command[2])){keys(body,actions[command[2]]);return send(200,store.command(actor,command[1],command[2],body,key));}
 return send(404,{error:{code:'NOT_FOUND',message:'Not found'}});
}
