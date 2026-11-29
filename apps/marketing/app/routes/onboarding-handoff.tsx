import { redirectDocument, type LoaderFunctionArgs } from 'react-router';
import { runtimeContext } from '../../../../packages/database/context';
import { onboardingEntry } from '../../../../packages/marketing/onboarding-entry';
import { platformOrigin } from '../lib/public-listing-gateway.server';
export function loader({request,context}:LoaderFunctionArgs){
 const env=context.get(runtimeContext).env;
 const result=onboardingEntry(env.APP_ENV,platformOrigin(env.ONBOARDING_ORIGIN,request.url),request.url);
 const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'};
 if(result.status!==302)throw new Response(result.message,{status:result.status,headers});
 return redirectDocument(result.location,{status:302,headers});
}
export default function OnboardingHandoff(){return null;}
