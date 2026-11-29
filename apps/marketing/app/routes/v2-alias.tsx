import { redirect, type LoaderFunctionArgs } from 'react-router';
import { V2_ALIASES } from '../../../../packages/marketing/public-sitemap-v2';
export function loader({request}:LoaderFunctionArgs){
 const path=new URL(request.url).pathname.replace(/\.data$/,'').replace(/\/$/,'');
 const page=V2_ALIASES.find(p=>p.path===path);
 if(!page||!page.href.startsWith('/')||page.href.startsWith('//'))throw new Response('Not found',{status:404});
 return redirect(page.href,302);
}
export default function V2Alias(){return null;}
