import { redirectDocument, type LoaderFunctionArgs } from 'react-router';
// React Router data navigation crosses into the same-origin server-rendered workspace.
export function loader({request}:LoaderFunctionArgs){
 const url=new URL(request.url);
 return redirectDocument('/onboarding'+url.search,{status:302,headers:{'Cache-Control':'no-store'}});
}
export default function OnboardingHandoff(){return null;}
