import { RouterContextProvider, type createRequestHandler } from 'react-router';
import { platformOrigin } from './public-listing-gateway.server';
import { shouldIndexPublicPage } from '../../../../packages/marketing/public-routes';
import { runtimeContext } from '../../../../packages/database/context';

/** Portable request handling. The server build owns the context key used by route loaders. */
export async function handlePublicRequest(request:Request, env:Readonly<Record<string,string>>, clientIp:string|null, handle:ReturnType<typeof createRequestHandler>):Promise<Response>{
 const url=new URL(request.url);
 let response:Response;
 if(url.pathname==='/api/health'){
  response=['GET','HEAD'].includes(request.method)?Response.json({ok:true,application:'marketing',environment:env.APP_ENV,source:env.BUILD_SHA,sourceOrigin:env.SOURCE_ORIGIN,release:env.RELEASE,fingerprint:env.RELEASE_FINGERPRINT},{headers:{'Cache-Control':'no-store'}}):new Response('Method not allowed',{status:405});
 }else if(['GET','HEAD'].includes(request.method)&&['/open-home/check-in','/rental-application/recover'].includes(url.pathname)){
  const origin=platformOrigin(env.PLATFORM_ORIGIN,request.url);
  response=origin?Response.redirect(new URL(url.pathname,origin),302):new Response('The separate application is not configured for this preview.',{status:503});
 }else if(url.pathname.startsWith('/api/')){
  const origin=platformOrigin(env.PLATFORM_ORIGIN,request.url);
  if(!['GET','HEAD'].includes(request.method)||!/^\/api\/public\/leasing\/photos\/[a-zA-Z0-9_-]+(?:\/cover)?$/.test(url.pathname))response=new Response('Not found',{status:404});
  else if(!origin)response=new Response('Unavailable',{status:503});
  else try{
   const upstream=await fetch(new URL(url.pathname,origin),{method:request.method,redirect:'manual',signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)])});
   const type=upstream.headers.get('Content-Type')??'';
   if(!upstream.ok){await upstream.body?.cancel();response=new Response('Photo unavailable',{status:upstream.status===404?404:503});}
   else if(!/^image\/(jpeg|png|webp|gif|avif)(?:;|$)/i.test(type)){await upstream.body?.cancel();response=new Response('Photo unavailable',{status:502});}
   else response=new Response(upstream.body,{headers:{'Content-Type':type,'Cache-Control':'public, max-age=300','X-Robots-Tag':'noindex'}});
  }catch{response=new Response('Photo unavailable',{status:503});}
 }else if(!['GET','HEAD'].includes(request.method)&&!(request.method==='POST'&&['/contact','/contact.data'].includes(url.pathname))){
  response=new Response('Method not allowed',{status:405});
 }else{
  const context=new RouterContextProvider();
  context.set(runtimeContext,{env,clientIp,nonce:btoa(crypto.randomUUID())});
  response=await handle(request,context);
 }
 const headers=new Headers(response.headers);
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 headers.set('X-Frame-Options','DENY');
 headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 if(env.INDEXING_ENABLED!=='true'||!response.ok||!shouldIndexPublicPage(url.pathname,url.origin,env.APP_ENV))headers.set('X-Robots-Tag','noindex, nofollow');
 if(!response.ok||url.pathname==='/contact'||url.pathname==='/contact.data'||url.pathname==='/api/health')headers.set('Cache-Control','no-store');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
