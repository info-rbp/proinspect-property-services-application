/** A deployment-configured origin is the only destination; browser inputs are fixed sector selectors. */
const sectors = new Set(['residential','commercial','co-living','co-working','construction','subscriptions']);
type Handoff = {status:302;location:string}|{status:400|404|503;message:string};
export function onboardingEntry(environment:string, origin:URL|null, requestUrl:string):Handoff{
 if(environment!=='local'&&environment!=='staging')return {status:404,message:'Not found'};
 if(!origin)return {status:503,message:'Onboarding preview is not configured.'};
 const sector=new URL(requestUrl).searchParams.get('sector');
 if(sector!==null&&!sectors.has(sector))return {status:400,message:'Invalid onboarding category'};
 return {status:302,location:new URL(sector?'/'+sector:'/',origin).href};
}
