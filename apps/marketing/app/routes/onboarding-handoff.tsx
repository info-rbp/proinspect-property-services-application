import { redirectDocument, type LoaderFunctionArgs } from 'react-router';
import { runtimeContext } from '../../../../packages/database/context';
import { platformOrigin } from '../lib/public-listing-gateway.server';
const sectors=new Set(['residential','commercial','co-living','co-working','construction','subscriptions']);
export function loader({request,context}:LoaderFunctionArgs){
 const env=context.get(runtimeContext).env;
 if(env.APP_ENV!=='local'&&env.APP_ENV!=='staging')throw new Response('Not found',{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 const origin=platformOrigin(env.ONBOARDING_ORIGIN,request.url);
 if(!origin)throw new Response('Onboarding preview is not configured.',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 const sector=new URL(request.url).searchParams.get('sector');
 if(sector!==null&&!sectors.has(sector))throw new Response('Invalid onboarding category',{status:400,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 return redirectDocument(new URL(sector?'/'+sector:'/',origin).href,{status:302,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
}
export default function OnboardingHandoff(){return null;}
