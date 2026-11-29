/** Public listing presentation helpers only; applicant and listing mutations stay on the platform. */
export const handoffDisclaimer="ProInspect conducts the advertised open inspection on this representative's behalf. All rental terms and applications are managed by the responsible party.";
export function safeApplicationUrl(input:string|null|undefined):string|null {if(!input)return null;try {const u=new URL(input);return u.protocol==='https:'&& !u.username&&!u.password?u.href:null;}catch{return null;}}
export function propertyUrl(kind:string,slug:string){return '/properties-for-lease/'+kind+'/'+slug;}
export function displayPrice(cents:number|null,period:string){return cents===null||period==='on_application'?'Price on application':new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0}).format(cents/100)+' / '+(period==='year'?'year':'week');}

/**
 * A public listing must never link to ProInspect applicant intake unless the
 * listing-specific approvals and the deployed, independently approved release
 * are both ready. The fallback is an enquiry, never an unusable application URL.
 */
export type ListingApplicationAction =
 | {type:'proinspect';href:string}
 | {type:'proinspect_commercial';href:string}
 | {type:'external';href:string}
 | {type:'interest';href:'#leasing-enquiry'};
export function listingApplicationAction(input:{
 kind:string;slug:string;applicationMode:string;applicationUrl?:string|null;rentalReady:boolean;commercialReady?:boolean;
}):ListingApplicationAction{
 const external=safeApplicationUrl(input.applicationUrl);
 if(external)return {type:'external',href:external};
 if(input.kind==='residential'&&input.applicationMode==='proinspect'&&input.rentalReady)
  return {type:'proinspect',href:propertyUrl('residential',input.slug)+'/apply'};
 if(input.kind==='commercial'&&input.applicationMode==='proinspect_commercial'&&input.commercialReady)
  return {type:'proinspect_commercial',href:propertyUrl('commercial',input.slug)+'/apply'};
 return {type:'interest',href:'#leasing-enquiry'};
}
