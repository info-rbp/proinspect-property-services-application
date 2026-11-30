/** A deployment-configured origin is the only destination; browser inputs are fixed sector selectors. */
const residentialServiceInterests=new Set(['property-condition-report','routine-inspection','pre-vacate-inspection','final-exit-inspection','maintenance-attendance','completed-works-inspection','follow-up-reinspection']);
const sectors = new Set(['residential','commercial','co-living','co-working','construction','subscriptions']);
type Handoff = {status:302;location:string}|{status:400|404|503;message:string};
export function onboardingEntry(environment:string, origin:URL|null, requestUrl:string):Handoff{
 if(environment!=='local'&&environment!=='staging')return {status:404,message:'Not found'};
 if(!origin)return {status:503,message:'Onboarding preview is not configured.'};
 const params=new URL(requestUrl).searchParams;
 const sector=params.get('sector');
 const service=params.get('service');
 if(sector!==null&&!sectors.has(sector))return {status:400,message:'Invalid onboarding category'};
 if(service!==null&&(sector!=='residential'||!residentialServiceInterests.has(service)))return {status:400,message:'Invalid onboarding service interest'};
 const destination=new URL(sector?'/'+sector:'/',origin);
 if(service)destination.searchParams.set('service',service);
 return {status:302,location:destination.href};
}
