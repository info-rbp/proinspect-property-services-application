// Synthetic operations state machine. Not a production authority layer.
export const ROLES={
  "manager": {
    "label": "Operations manager",
    "modules": [
      "today",
      "inbox",
      "schedule",
      "work",
      "reports",
      "clients",
      "finance",
      "tools"
    ],
    "actions": [
      "ticket",
      "onboarding",
      "work",
      "schedule",
      "report",
      "finance",
      "settings"
    ]
  },
  "support": {
    "label": "Customer support",
    "modules": [
      "today",
      "inbox",
      "clients"
    ],
    "actions": [
      "ticket"
    ]
  },
  "verification": {
    "label": "Onboarding & verification",
    "modules": [
      "today",
      "inbox",
      "clients"
    ],
    "actions": [
      "onboarding"
    ]
  },
  "delivery": {
    "label": "Service delivery",
    "modules": [
      "today",
      "inbox",
      "schedule",
      "work",
      "clients"
    ],
    "actions": [
      "ticket",
      "work",
      "schedule"
    ]
  },
  "qa": {
    "label": "Quality assurance",
    "modules": [
      "today",
      "reports"
    ],
    "actions": [
      "report"
    ]
  },
  "finance": {
    "label": "Finance",
    "modules": [
      "today",
      "finance"
    ],
    "actions": [
      "finance"
    ]
  },
  "administrator": {
    "label": "Administration",
    "modules": [
      "today",
      "tools"
    ],
    "actions": [
      "settings"
    ]
  }
};
export const TEAMS=[
  "Unassigned",
  "Customer support",
  "Onboarding & verification",
  "Inspection services",
  "Maintenance services",
  "Quality assurance",
  "Finance",
  "Administration"
];
export const TRANSITIONS={
  "Received": [
    "In progress",
    "Action required"
  ],
  "In progress": [
    "Action required",
    "Resolved"
  ],
  "Action required": [
    "In progress",
    "Resolved"
  ],
  "Resolved": [
    "In progress",
    "Closed"
  ],
  "Closed": []
};
export const CATEGORIES=[
  "Maintenance & repairs",
  "Inspection",
  "Tenancy enquiry",
  "Documents & reports",
  "General enquiry"
];
export const SOURCES=[
  "Tenant",
  "Client",
  "Public enquiry",
  "Staff"
];
export function createDemo(){
 const properties=[["P-A","Example property A","Subiaco","Residential house","Occupied","C-01","T-01"],["P-B","Example property B","Victoria Park","Residential apartment","Occupied","C-01","T-02"],["P-C","Example property C","Fremantle","Residential house","Vacant","C-01",null],["P-D","Example commercial asset","Perth","Commercial office","Occupied","C-02",null]].map(([id,name,area,type,occupancy,client,tenancy])=>({id,name,area,type,occupancy,client,tenancy}));
 const tickets=[["PI-1042","Tenant","Kitchen tap leaking","P-A","Maintenance & repairs","Routine","In progress","Maintenance services","The kitchen tap continues dripping when turned off."],["PI-1038","Tenant","Routine inspection availability","P-A","Inspection","Routine","Action required","Inspection services","Could I confirm available dates?"],["PI-1034","Tenant","Air conditioner not cooling","P-B","Maintenance & repairs","Urgent","Received","Unassigned","The air conditioner is not cooling the living area."],["PI-1045","Client","Request final inspection","P-C","Inspection","Routine","Received","Unassigned","Please review the requested final inspection."],["PI-1029","Tenant","Copy of property condition report","P-A","Documents & reports","Routine","Resolved","Customer support","Please provide access to my condition report."],["PI-1046","Public enquiry","Commercial service enquiry","P-D","General enquiry","Routine","Received","Unassigned","Please discuss a proposed commercial service engagement."]].map(([id,source,subject,p,category,priority,status,team,body])=>({id,source,subject,p,category,priority,status,team,tags:[],messages:[{author:source,body,kind:"public",at:"Sample intake"}],updated:"Sample intake"}));
 const onboarding=[["ONB-021","Residential agency","Example Property Group","Residential","Review organisation identity and engagement|Review management authority|Review property scope"],["ONB-022","Resident invitation","Example invited resident","Resident","Review existing tenancy|Review inviter authority|Review verified email and scope"],["ONB-023","Commercial owner or manager","Example Asset Group","Commercial","Review identity and entity|Review ownership or appointment|Review asset scope"],["ONB-024","Co-Living assessment","Example Co-Living proposal","Co-Living","Review accommodation model|Review suitability and authority|Review non-binding scope"],["ONB-025","Co-Working discovery","Example workspace proposal","Co-Working","Review intended use|Review engagement scope|Confirm no service activation"],["ONB-026","Construction project","Example project proposal","Construction","Review project and authority|Review proposed stages|Review scope and commercial gate"],["ONB-027","Subscription enquiry","Example subscription proposal","Subscriptions","Review account eligibility|Review approved terms and pricing|Confirm no charge or entitlement"],["ONB-028","Strata or building manager","Example scheme proposal","Strata","Review appointment|Review scheme or building scope|Review delegation"],["ONB-029","Residential owner","Example owner","Residential","Review identity|Review ownership relationship|Review property scope"],["ONB-030","Staff provisioning","Example staff applicant","Internal","Review verified staff identity|Review appointment|Review delegated scope"]].map(([id,subject,client,sector,labels])=>({id,subject,client,sector,labels:labels.split("|"),checks:[false,false,false],status:"Awaiting review",outcome:""}));
 return {revision:0,serial:1050,properties,tickets,onboarding,clients:[{id:"C-01",name:"Example Property Group",type:"Residential property manager"},{id:"C-02",name:"Example Asset Group",type:"Commercial manager"}],tenancies:[{id:"T-01",p:"P-A",status:"Active · sample",grant:"Example invited resident"},{id:"T-02",p:"P-B",status:"Active · sample",grant:"Example invited resident"}],work:[{id:"WO-241",subject:"Routine inspection",p:"P-A",ticket:"PI-1038",team:"Inspection services",status:"Scheduled",slot:"2026-12-04T09:00",requiresCost:false},{id:"WO-242",subject:"Routine inspection",p:"P-B",ticket:null,team:"Inspection services",status:"Scheduled",slot:"2026-12-08T10:00",requiresCost:false},{id:"WO-239",subject:"Property condition report",p:"P-C",ticket:null,team:"Inspection services",status:"Awaiting scheduling",slot:"",requiresCost:false}],reports:[{id:"IR-052",p:"P-B",subject:"Routine inspection report",work:null,status:"Awaiting QA",checks:[false,false,false]},{id:"PCR-018",p:"P-A",subject:"Property condition report",work:null,status:"Issued · sample",checks:[true,true,true]}],approvals:[{id:"AP-018",ticket:"PI-1042",work:null,p:"P-A",subject:"Kitchen tap repair proposal",cents:18500,status:"Awaiting client decision",reference:""},{id:"AP-019",ticket:"PI-1034",work:null,p:"P-B",subject:"Air conditioner assessment",cents:14000,status:"Awaiting client decision",reference:""}],invoices:[{id:"INV-DEMO-01",p:"P-A",subject:"Example inspection invoice",cents:12500,status:"Sample outstanding",reference:""}],settings:{routing:"Manual allocation",responseHours:8,policy:"Draft only",catalogue:["Routine inspection","Property condition report","Final inspection","Maintenance assessment"],knowledge:[{title:"Maintenance triage",body:"Confirm issue and property context; urgent or unsafe situations require the approved emergency procedure."},{title:"Onboarding verification",body:"Verify identity, authority and existing relationships. Never infer access from a matching address."},{title:"Report quality review",body:"Confirm evidence, report version and recipient grant before issue."},{title:"Financial approval",body:"Record authorised decision evidence. Never infer payment from a redirect."}]},audit:[]};
}

export function can(role,action){return Object.hasOwn(ROLES,role)&&ROLES[role].actions.includes(action)}

export function visibleModules(role){return Object.hasOwn(ROLES,role)?ROLES[role].modules:[]}

export function listTickets(state,f={}){
 const q=String(f.query||"").toLowerCase().trim();
 return state.tickets.filter(t=>{const p=state.properties.find(x=>x.id===t.p),open=!["Resolved","Closed"].includes(t.status);return (!q||[t.id,t.subject,t.source,t.category,t.team,p?.name,...t.tags].join(" ").toLowerCase().includes(q))&&["status","team","source"].every(k=>!f[k]||f[k]==="all"||t[k]===f[k])&&(!f.property||f.property==="all"||t.p===f.property)&&(!f.queue||f.queue==="all"||f.queue==="unassigned"&&open&&t.team==="Unassigned"||f.queue==="urgent"&&open&&t.priority==="Urgent"||f.queue==="action"&&t.status==="Action required"||f.queue==="completed"&&!open||f.queue==="open"&&open)});
}

export function metrics(s){const active=listTickets(s,{queue:"open"});return {open:active.length,unassigned:active.filter(t=>t.team==="Unassigned").length,urgent:active.filter(t=>t.priority==="Urgent").length,onboarding:s.onboarding.filter(x=>x.status==="Awaiting review"||x.status==="Clarification requested").length,qa:s.reports.filter(x=>x.status==="Awaiting QA").length,schedule:s.work.filter(x=>x.status==="Scheduled").length,approvals:s.approvals.filter(x=>x.status==="Awaiting client decision").length,unscheduled:s.work.filter(x=>x.status==="Awaiting scheduling").length}}

export function publicThread(t){return t.messages.filter(x=>x.kind==="public")}

export function apply(state,role,c){
 const fail=message=>({ok:false,state,message});
 const required={ticketUpdate:"ticket",message:"ticket",newTicket:"ticket",tag:"ticket",onboard:"onboarding",draftWork:"work",reviewWork:"work",schedule:"schedule",workProgress:"work",qa:"report",issue:"report",decision:"finance",reconcile:"finance",settings:"settings",knowledge:"settings"}[c?.type];
 if(!required||!can(role,required))return fail("This demonstration role cannot perform that action.");
 const s=JSON.parse(JSON.stringify(state));let target,summary;
 const text=(v,max=2000)=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
 const get=(arr,id)=>arr.find(x=>x.id===id),id=prefix=>prefix+"-"+(++s.serial);
 const t=get(s.tickets,c.id),w=get(s.work,c.id),o=get(s.onboarding,c.id),r=get(s.reports,c.id),a=get(s.approvals,c.id),i=get(s.invoices,c.id);
 switch(c.type){
 case "ticketUpdate":
  if(!t||!Object.hasOwn(TRANSITIONS,c.status)||!TEAMS.includes(c.team)||!["Routine","Urgent"].includes(c.priority))return fail("Invalid request controls.");
  if(c.status!==t.status&&!TRANSITIONS[t.status].includes(c.status))return fail("Choose a permitted next status.");
  if(c.status==="In progress"&&c.team==="Unassigned")return fail("Assign a responsible team first.");
  if(["Resolved","Closed"].includes(c.status)&&s.work.some(x=>x.ticket===t.id&&x.status!=="Completed · demo"))return fail("Complete linked work before resolving.");
  Object.assign(t,{status:c.status,team:c.team,priority:c.priority,updated:"Demo update"});target=t.id;summary="Request controls updated";break;
 case "message":
  if(!t||t.status==="Closed"||!text(c.body)||!["public","note"].includes(c.kind)||t.messages.length>=100)return fail("Select an open request and enter a valid message (demo limit 100).");
  t.messages.push({author:ROLES[role].label,body:text(c.body),kind:c.kind,at:"Demo update"});if(c.kind==="public")t.updated="Demo update";target=t.id;summary=c.kind==="note"?"Internal note recorded":"Customer-visible demo reply recorded";break;
 case "newTicket":
  if(!text(c.subject,120)||!text(c.body)||!get(s.properties,c.p)||!SOURCES.includes(c.source)||!CATEGORIES.includes(c.category)||s.tickets.length>=100)return fail("Complete required demonstration request fields (demo limit 100).");
  target=id("PI");s.tickets.unshift({id:target,p:c.p,source:c.source,subject:text(c.subject,120),category:c.category,status:"Received",priority:"Routine",team:"Unassigned",tags:[],messages:[{author:"Demo intake",kind:"public",body:text(c.body),at:"Demo intake"}],updated:"Demo intake"});summary="Synthetic request created";break;
 case "tag":{
  if(!t||!text(c.tag,30))return fail("Enter a tag of up to 30 characters.");const tag=text(c.tag,30);if(t.tags.includes(tag)||t.tags.length>=8)return fail("Tag already exists or limit reached.");t.tags.push(tag);target=t.id;summary="Request tag added";break;}
 case "onboard":
  if(!o||!["Awaiting review","Clarification requested"].includes(o.status)||!Array.isArray(c.checks)||c.checks.length!==3||!c.checks.every(x=>typeof x==="boolean")||!["clarify","review"].includes(c.outcome)||!text(c.reference,120))return fail("Complete case review and record a sample reference.");
  if(c.outcome==="review"&&!c.checks.every(Boolean))return fail("All review checks must be complete.");
  o.checks=c.checks;o.status=c.outcome==="review"?"Review recorded · demo":"Clarification requested";o.outcome=text(c.reference,120);target=o.id;summary="Onboarding review recorded; no membership granted";break;
 case "draftWork":
  if(!t||["Resolved","Closed"].includes(t.status)||!["Maintenance & repairs","Inspection"].includes(t.category)||s.work.some(x=>x.ticket===t.id))return fail("An active eligible request without linked work is required.");
  target=id("WO");s.work.unshift({id:target,subject:t.subject,p:t.p,ticket:t.id,team:t.team==="Unassigned"?(t.category==="Inspection"?"Inspection services":"Maintenance services"):t.team,status:"Draft · review required",slot:"",requiresCost:t.category==="Maintenance & repairs"});summary="Work-order review draft created";break;
 case "reviewWork":{
  if(!w||w.status!=="Draft · review required"||c.scope!==true||c.authority!==true)return fail("Review scope and authority first.");
  if(w.requiresCost){let proposal=s.approvals.find(x=>x.ticket===w.ticket);if(!proposal){if(!Number.isSafeInteger(c.cents)||c.cents<=0||c.cents>100000000)return fail("Enter a positive illustrative proposal amount.");proposal={id:id("AP"),ticket:w.ticket,work:w.id,p:w.p,subject:w.subject,cents:c.cents,status:"Awaiting client decision",reference:""};s.approvals.unshift(proposal)}else proposal.work=w.id;w.status=proposal.status==="Approved · sample evidence"?"Awaiting scheduling":"Awaiting client decision"}else w.status="Awaiting scheduling";target=w.id;summary="Scope and authority review recorded";break;}
 case "decision":{
  if(!a||!["Awaiting client decision","Clarification requested"].includes(a.status)||!["approve","clarify","decline"].includes(c.outcome)||!text(c.reference,120))return fail("Record an eligible decision and sample evidence reference.");
  if(c.outcome==="approve"&&(c.authority!==true||c.evidence!==true))return fail("Verified authority and decision evidence are required.");
  a.status=c.outcome==="approve"?"Approved · sample evidence":c.outcome==="decline"?"Declined · demo":"Clarification requested";a.reference=text(c.reference,120);
  const linked=get(s.work,a.work);if(linked&&linked.status==="Awaiting client decision"&&c.outcome==="approve")linked.status="Awaiting scheduling";target=a.id;summary="Sample decision recorded; no expenditure authorised";break;}
 case "schedule":{
  if(!w||!["Awaiting scheduling","Scheduled"].includes(w.status)||!TEAMS.slice(1).includes(c.team)||typeof c.slot!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(c.slot)||!Number.isFinite(Date.parse(c.slot+"Z"))||new Date(c.slot+"Z").toISOString().slice(0,16)!==c.slot||c.access!==true)return fail("Choose a valid appointment, team and confirm sample access review.");
  const start=Date.parse(c.slot+"Z");if(s.work.some(x=>x.id!==w.id&&["Scheduled","In progress"].includes(x.status)&&x.slot&&(x.team===c.team||x.p===w.p)&&Math.abs(Date.parse(x.slot+"Z")-start)<3600000))return fail("Sample one-hour appointment conflicts with existing team or property allocation.");
  if(w.requiresCost&&!s.approvals.some(x=>x.work===w.id&&x.status==="Approved · sample evidence"))return fail("The linked cost decision must be approved first.");
  Object.assign(w,{team:c.team,slot:c.slot,status:"Scheduled"});target=w.id;summary="Sample appointment recorded; no real booking";break;}
 case "workProgress":
  if(!w||!["Scheduled","In progress"].includes(w.status)||c.status!==(w.status==="Scheduled"?"In progress":"Completed · demo"))return fail("Progress through permitted delivery stages.");
  w.status=c.status;if(c.status==="Completed · demo"&&!s.reports.some(x=>x.work===w.id))s.reports.unshift({id:id("RP"),p:w.p,work:w.id,subject:w.subject+" — outcome record",status:"Awaiting QA",checks:[false,false,false]});target=w.id;summary="Sample delivery stage recorded";break;
 case "qa":
  if(!r||r.status!=="Awaiting QA"||!Array.isArray(c.checks)||c.checks.length!==3||!c.checks.every(x=>x===true))return fail("Complete all sample QA checks.");
  r.checks=c.checks;r.status="QA recorded · demo";target=r.id;summary="Quality review recorded; no real evidence certified";break;
 case "issue":
  if(!r||r.status!=="QA recorded · demo"||c.grant!==true||c.version!==true)return fail("Review sample recipient grant and immutable version first.");
  r.status="Issued · sample";target=r.id;summary="Illustrative issue marker recorded; no document released";break;
 case "reconcile":
  if(!i||i.status!=="Sample outstanding"||!text(c.reference,120)||c.evidence!==true)return fail("A sample external reference and evidence are required.");
  i.status="Reconciliation reviewed · demo";i.reference=text(c.reference,120);target=i.id;summary="Sample reconciliation reviewed; no payment recorded";break;
 case "settings":
  if(!["Manual allocation","Draft team routing"].includes(c.routing)||!Number.isInteger(c.hours)||c.hours<1||c.hours>168)return fail("Choose valid draft routing and target of 1–168 hours.");
  s.settings.routing=c.routing;s.settings.responseHours=c.hours;target="POLICY";summary="Draft configuration saved; no SLA or routing activation";break;
 case "knowledge":
  if(!text(c.title,120)||!text(c.body)||s.settings.knowledge.length>=30)return fail("Enter a valid draft article.");
  s.settings.knowledge.push({title:text(c.title,120),body:text(c.body)});target="KB";summary="Local demonstration guidance added";break;
 default:return fail("Unknown action.");
 }
 s.revision++;s.audit.unshift({id:"EV-"+s.revision,actor:ROLES[role].label,target,summary,at:"Demo revision "+s.revision});return {ok:true,state:s,target,message:summary};
}
