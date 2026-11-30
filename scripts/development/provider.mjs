// Development-only OIDC issuer. The production image has no import path to this module.
import {randomUUID,randomInt,createHash,createHmac} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {identityProvider,cookieValue} from '../../apps/workspaces/identity.mjs';
import {digest,same,one,secret,transaction} from '../../apps/workspaces/db.mjs';
import {shell,esc,textField,select,panel} from '../../apps/workspaces/views.mjs';
import {devIssuer} from './environment.mjs';

export function authenticator(s,subject,time=Date.now()) {
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(time/30000)));
 const key=createHmac('sha256',s.clientSecret).update('totp:'+subject).digest();
 const bytes=createHmac('sha1',key).update(counter).digest(), offset=bytes[19]&15;
 return String((bytes.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
const base='/development/identity', clientId='proinspect-development';
const html=(title,body,status=200)=>new Response(shell({},title,panel('Development identity provider',body)),{status,headers:{
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
const form=(action,handle,fields,label)=>'<form method="post" action="'+base+'/'+action+'"><input type="hidden" name="handle" value="'+esc(handle)+'">'+fields+'<button class="primary">'+label+'</button></form>';
export async function developmentProvider(db,s) {
 const {privateKey,publicKey}=await generateKeyPair('RS256'),jwk=await exportJWK(publicKey);
 const attempts=new Map(),codes=new Map(), exp=()=>Date.now()+600000;
 function prune(map) {for(const [k,v] of map) if(v.expires<=Date.now()) map.delete(k);}
 async function backend(input,opts={}) {
  const url=new URL(input);if(url.origin!==devIssuer) throw Error('Unknown local identity endpoint.');
  if(url.pathname==='/.well-known/openid-configuration') return Response.json({issuer:devIssuer,authorization_endpoint:devIssuer+'/authorize',
   token_endpoint:devIssuer+'/token',jwks_uri:devIssuer+'/keys',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_post','client_secret_basic']});
  if(url.pathname==='/keys') return Response.json({keys:[{...jwk,kid:'local',use:'sig',alg:'RS256'}]});
  if(url.pathname!=='/token'||opts.method!=='POST') return new Response(null,{status:404});
  const data=new URLSearchParams(opts.body), code=data.get('code'), c=codes.get(code);
  const basic=new Headers(opts.headers).get('authorization'), validClient=(same(data.get('client_secret'),s.clientSecret)&&data.get('client_id')===clientId) || same(basic,'Basic '+Buffer.from(clientId+':'+s.clientSecret).toString('base64'));
  if(!validClient||!c||c.expires<Date.now()||data.get('redirect_uri')!==s.origin+'/auth/callback'||data.get('grant_type')!=='authorization_code'||
     !same(createHash('sha256').update(data.get('code_verifier')||'').digest('base64url'),c.params.get('code_challenge'))) return Response.json({error:'invalid_grant'},{status:400});
  codes.delete(code);
  const id_token=await new SignJWT({email:c.email,email_verified:true,name:c.label,nonce:c.params.get('nonce'),amr:c.mfa?['otp','mfa']:['otp']})
   .setProtectedHeader({alg:'RS256',kid:'local'}).setSubject(c.subject).setIssuer(devIssuer).setAudience(clientId).setIssuedAt().setExpirationTime('3m').sign(privateKey);
  return Response.json({token_type:'Bearer',access_token:secret(),id_token});
 }
 const upstream=identityProvider({issuer:devIssuer,clientId,clientSecret:s.clientSecret},s.origin,backend);
 const provider={...upstream,async start(pool,destination) {
  const result=await upstream.start(pool,destination);
  result.location=s.origin+base+'/authorize'+new URL(result.location).search;return result;
 }};
 async function handle(req) {
  const url=new URL(req.url), action=url.pathname.slice(base.length+1), browser=cookieValue(req,s.origin,'login');
  const bad=()=>html('Sign-in could not continue','<p role="alert">Start again from <a href="/signin">Sign in</a>.</p>',400);
  prune(attempts);prune(codes);
  if(!browser || url.origin!==s.origin) return bad();
  if(action==='authorize' && req.method==='GET') {
   const p=url.searchParams;
   if(p.get('client_id')!==clientId||p.get('redirect_uri')!==s.origin+'/auth/callback'||p.get('code_challenge_method')!=='S256'||
     !await one(db,'SELECT 1 FROM portal.logins WHERE state_hash=$1 AND browser_hash=$2 AND expires>now()',[digest(p.get('state')||''),digest(browser)])) return bad();
   if(attempts.size>=2000) return bad();
   const id=secret();attempts.set(id,{browser:digest(browser),params:p,expires:exp(),tries:0});
   return html('Access your development account',form('challenge',id,textField('email','Synthetic email',{type:'email',max:254})+
    select('mode','Account action',[['signin','Sign in'],['register','Register a new account'],['recover','Recover access and revoke existing sessions']]),'Send verification code'));
  }
  if(req.method!=='POST'||req.headers.get('origin')!==s.origin||req.headers.get('sec-fetch-site')==='cross-site') return bad();
  const data=new URLSearchParams(await req.text()),id=data.get('handle'),c=attempts.get(id);
  if(!c||!same(c.browser,digest(browser))) return bad();
  if(action==='challenge' && !c.email) {
   const email=String(data.get('email')||'').trim().toLowerCase(), mode=data.get('mode');
   if(!/^[a-z0-9][a-z0-9._+-]{0,80}@example\.test$/.test(email)||!['signin','register','recover'].includes(mode)) return bad();
   c.email=email;c.mode=mode;
   const identity=await one(db,'SELECT * FROM dev_capture.identities WHERE email=$1',[email]);
   if((mode==='register')===!identity) {
    const otp=String(randomInt(100000,1000000));
    const delivered=await transaction(db,async tx=>{
     await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))',[email]);
     await tx.query('DELETE FROM dev_capture.mailbox WHERE expires<=now()');
     const quota=await one(tx,'SELECT count(*)::int AS n FROM dev_capture.mailbox WHERE recipient=$1',[email]);
     if(quota.n>=20) return false;
     await tx.query("INSERT INTO dev_capture.mailbox(recipient,content,expires) VALUES($1,$2,now()+interval '10 minutes')",[email,otp]);
     return true;
    });
    if(delivered) c.otp=digest(otp);
   }
   return html('Verify your identity','<p>Read your code in the local development mailbox. Staff also enter their development authenticator code.</p>'+form('verify',id,textField('otp','Verification code',{max:6})+textField('factor','Authenticator code',{required:false,max:6}),'Verify and continue'));
  }
  if(action!=='verify'||!c.email||!c.otp||++c.tries>5||!same(c.otp,digest(data.get('otp')||''))) return bad();
  const identity=await one(db,'SELECT * FROM dev_capture.identities WHERE email=$1',[c.email]);
  if(c.mode==='register' && identity || c.mode!=='register' && !identity) return bad();
  const subject=identity?.subject||randomUUID(), mfa=[0,-30000,30000].some(d=>same(authenticator(s,subject,Date.now()+d),data.get('factor')));
  if(identity?.staff && !mfa) return bad();
  attempts.delete(id);
  if(c.mode==='register') await db.query('INSERT INTO dev_capture.identities(email,subject,label) VALUES($1,$2,$3)',[c.email,subject,c.email.split('@')[0]]);
  if(c.mode==='recover') await transaction(db,async tx=>{
   const a=await one(tx,'SELECT id FROM portal.accounts WHERE issuer=$1 AND subject=$2 FOR UPDATE',[devIssuer,subject]);
   if(a) {await tx.query('DELETE FROM portal.sessions WHERE account_id=$1',[a.id]);await tx.query("INSERT INTO portal.audit(actor,event,record_id) VALUES($1,'provider_recovery',$1)",[a.id]);}
  });
  const code=secret();codes.set(code,{...c,subject,label:identity?.label||c.email.split('@')[0],mfa,expires:Date.now()+60000});
  const callback=new URL('/auth/callback',s.origin);callback.searchParams.set('state',c.params.get('state'));callback.searchParams.set('code',code);
  return new Response(null,{status:303,headers:{Location:callback.href,'Cache-Control':'no-store'}});
 }
 return {provider,handle};
}
