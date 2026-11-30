export const categories=Object.freeze({
 "Maintenance & repairs":{types:["Plumbing","Electrical","Appliances","Doors & locks","Heating & cooling","Hot water","Pest concerns","Mould & moisture","Structural damage","Outdoor areas","Other maintenance"],label:"Affected area",required:true,extra:"Access preference",choices:["Contact me first","Arrange an appointment","Discuss access requirements"]},
 "Inspection":{types:["Routine inspection","Entry condition report","Final inspection","Appointment changes","Access arrangements","Condition report query","Inspection enquiry"],label:"Inspection reference or date",extra:"Preferred contact",choices:["Portal message","Email","Phone"]},
 "Tenancy enquiry":{types:["Tenancy agreement","Renewal","Rent enquiry","Pets","Modifications","Additional occupants","Bond enquiry","Notice or vacating","Change of circumstances","General enquiry"],label:"Relevant date or agreement",extra:"Preferred contact",choices:["Portal message","Email","Phone"]},
 "Documents & reports":{types:["Property condition report","Inspection report","Tenancy agreement","Issued notice","Bond document","Document correction","Other document"],label:"Document reference",extra:"Reason for request",choices:["Request access","Request a copy","Ask about a document"]},
 "Other assistance":{types:["General question","Account assistance","Complaint","Accessibility requirements","Other"],label:"Additional context",extra:"Preferred contact",choices:["Portal message","Email","Phone"]}
});
export const statuses=["Received","In progress","Action required","Resolved","Closed"];
export const priorities=["Routine","Urgent"];
export const urgentKinds=["Not applicable","Essential service unavailable","Other urgent repair","Immediate safety concern"];
export const teams=["Unassigned","Tenant support","Maintenance team","Inspection team","Operations manager"];
export const transitions={
 "Received":["In progress","Action required","Resolved","Closed"],
 "In progress":["Action required","Resolved","Closed"],
 "Action required":["In progress","Resolved","Closed"],
 "Resolved":["In progress","Closed"],
 "Closed":[]
};
export const completed=s=>s==="Resolved"||s==="Closed";
export class PortalError extends Error { constructor(status,message){super(message);this.status=status;} }
export function field(value,label,max,required=true){
 if(typeof value!=="string")throw new PortalError(400,label+" must be text.");
 const v=value.trim();if(v.length>max||required&&!v)throw new PortalError(400,label+" must "+(required?"contain 1–":"contain no more than ")+max+" characters.");return v;
}
export function choice(value,allowed,label){if(!allowed.includes(value))throw new PortalError(400,"Choose a valid "+label+".");return value;}
export function requestInput(form){
 const category=choice(form.get("category"),Object.keys(categories),"request type"), c=categories[category];
 return {category,subtype:choice(form.get("subtype"),c.types,"request subtype"),context:field(form.get("context")??"",c.label,150,Boolean(c.required)),preference:choice(form.get("preference"),c.choices,c.extra.toLowerCase()),title:field(form.get("subject"),"Subject",120),description:field(form.get("description"),"Description",2000),priority:choice(form.get("priority"),priorities,"urgency"),urgentKind:choice(form.get("urgentKind")??"Not applicable",urgentKinds,"repair classification"),nonce:field(form.get("nonce"),"Submission reference",80)};
}
export function attachmentType(bytes){
 if(bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "image/png";
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "image/jpeg";
 if(bytes.length>=5&&bytes.subarray(0,5).toString()==="%PDF-")return "application/pdf";
 throw new PortalError(400,"Only PNG, JPEG or PDF evidence is accepted.");
}
