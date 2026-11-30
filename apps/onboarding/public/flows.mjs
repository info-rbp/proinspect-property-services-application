// Versioned design definitions. These are not approved sellable products or access grants.
const choice=(id,label,options)=>({id,label,type:'choice',options});
const number=(id,label,max=1000)=>({id,label,type:'number',min:0,max});
const step=(id,title,description,fields=[])=>({id,title,description,fields});
const account=step('identity','Your ProInspect identity','The operational platform must verify your email and existing relationships. This preview does not collect credentials or create accounts.',[choice('relationship','Your relationship',['Owner / authorised representative','Professional manager / operator','Existing customer','Invited occupant'])]);
const documents=step('documents','Prepare supporting information','Prepare documents for the future authorised upload workflow. Do not enter addresses, names, access codes or upload documents here.',[choice('evidence','Supporting information',['Available for later review','Need to prepare','Not sure what is required'])]);
const agreement=step('agreement','Commercial review and agreement','An authorised proposal, approved document version and any required payment must be independently verified. This preview does not create an agreement or charge money.');
const confirmation=step('review','Review your requirements','Review this non-binding planning summary. Nothing is submitted or saved by ProInspect. Contact the team to discuss the next steps.');
const assessment=step('assessment','Assessment and proposal','The requested scope is subject to suitability, authority and commercial review. No price, availability or service activation is implied.');
export const FLOW_VERSION='1.0.0';
export const FLOWS={
 residential:{title:'Residential',description:'Prepare property registration, inspection and ongoing property support requirements.',mark:'01',status:'Eligibility and existing account checks required',intents:['Register a property','Explore an inspection','Explore ongoing property support','Professional property management enquiry'],steps:[
 account,step('asset','Property type and occupancy','Describe the type of property, without identifying the address.',[choice('propertyType','Property type',['House','Apartment','Townhouse / villa','Other']),choice('occupancy','Occupancy',['Vacant','Tenanted','Owner occupied','Not sure'])]),
 step('configuration','Property configuration','Indicative property characteristics.',[number('bedrooms','Bedrooms',30),number('bathrooms','Bathrooms',30),number('parking','Car spaces',50),choice('furnishing','Furnishing',['Unfurnished','Partly furnished','Furnished','Not sure'])]),
 step('services','Service requirements','Select the purpose of your enquiry. Service availability and pricing must be checked against the operational catalogue.',[choice('service','Service interest',['Property condition reporting','Routine inspection','Final inspection','Maintenance / ongoing support','General enquiry'])]),
 step('scheduling','Appointment preferences','These are preferences only, not an availability check or reservation.',[choice('timing','Preferred timing',['As soon as available','Within the next month','Flexible / planning ahead']),choice('access','Access coordination',['Owner','Property manager','Occupant','To be confirmed'])]),
 documents,assessment,agreement,confirmation]},
 commercial:{title:'Commercial',description:'Plan a commercial property or facilities service engagement.',mark:'02',status:'Discovery and scope review only',intents:['Explore commercial property services','Establish an asset management engagement','Discuss facilities support'],steps:[account,
 step('asset','Commercial asset','Indicative asset classification; actual authority must be checked independently.',[choice('assetType','Premises type',['Office','Retail','Industrial','Hospitality','Mixed-use','Other']),number('floorArea','Approximate floor area (m²)',1000000),number('levels','Levels',100),number('tenancies','Tenancies / units',10000)]),
 step('configuration','Operating requirements','Identify general operating conditions.',[choice('hours','Operating hours',['Business hours','Extended hours','Continuous operation','Not known']),choice('portfolio','Portfolio size',['Single property','Multiple properties','Not yet established'])]),
 step('services','Service scope','Proposed discovery categories only.',[choice('service','Primary requirement',['Condition reporting','Asset assessment','Facilities support','Custom engagement'])]),documents,assessment,agreement,confirmation]},
 'co-living':{title:'Co-Living',description:'Prepare a shared accommodation establishment or operating assessment.',mark:'03',status:'Suitability and independent proposal review required',intents:['Explore a new Co-Living property','Discuss an existing Co-Living operation','Explore ongoing Co-Living support'],steps:[account,
 step('asset','Property and operating status','Describe the proposed accommodation model.',[choice('propertyType','Property type',['House','Apartment / complex','Other']),choice('operating','Operating status',['Proposed conversion','Under establishment','Existing operation'])]),
 step('configuration','Rooms and shared facilities','Indicative inventory, not an occupancy approval.',[number('rooms','Rentable rooms',200),number('ensuites','Private ensuites',200),number('bathrooms','Shared bathrooms',200),number('parking','Parking spaces',200),choice('facilities','Shared facilities',['Kitchen and living areas','Kitchen, living and laundry','Other / to be assessed'])]),
 step('assessment-input','Commercial assumptions','Prepare income, furnishing and works assumptions for independent assessment. No financial projections or rates are generated here.',[choice('budget','Establishment planning',['Needs feasibility assessment','Indicative budget prepared','Existing establishment'])]),
 step('services','Support requirements','Identify the scope to discuss.',[choice('service','Primary requirement',['Suitability assessment','Establishment and furnishing','Room and shared-area inspections','Ongoing operations support'])]),documents,assessment,agreement,confirmation]},
 'co-working':{title:'Co-Working',description:'Plan shared workspace establishment and facilities support.',mark:'04',status:'Discovery and scope review only',intents:['Explore a new Co-Working facility','Discuss an existing workspace','Explore ongoing facilities support'],steps:[account,
 step('asset','Facility status','Identify the proposed or existing facility.',[choice('operating','Operating status',['Proposed facility','Under establishment','Existing facility'])]),
 step('configuration','Workspace inventory','Indicative workspace inventory; no desk bookings or membership entitlements.',[number('offices','Private offices',1000),number('desks','Dedicated desks',10000),number('flex','Flexible desks',10000),number('meetingRooms','Meeting rooms',1000),choice('facilities','Shared facilities',['Reception and amenities','Reception, kitchen and meeting facilities','Other / to be assessed'])]),
 step('services','Facilities requirements','Proposed discovery categories only.',[choice('service','Primary requirement',['Establishment assessment','Condition assessment','Common-area inspections','Facilities support'])]),documents,assessment,agreement,confirmation]},
 construction:{title:'Construction Project Management',description:'Prepare the scope, programme and management requirements of a building project.',mark:'05',status:'Discovery and assessed proposal only',intents:['Explore a new construction project','Discuss an existing project','Request an initial project management consultation'],steps:[account,
 step('asset','Project classification','Identify the project type and current stage.',[choice('projectType','Project type',['New construction','Renovation / refurbishment','Modular construction','Existing project takeover']),choice('projectStage','Project stage',['Concept','Design','Approvals','Procurement','Construction','Completion'])]),
 step('configuration','Scope and programme','Indicative planning inputs only.',[choice('scope','Scope maturity',['Concept only','Brief prepared','Detailed scope prepared']),choice('budget','Budget status',['Not established','Indicative budget','Approved budget']),choice('programme','Programme status',['Not established','Indicative dates','Detailed programme'])]),
 step('services','Management requirements','Identify the oversight to discuss.',[choice('service','Primary requirement',['Initiation and planning','Programme and progress','Cost and procurement','Quality and risk','Project reporting'])]),documents,assessment,agreement,confirmation]},
 subscriptions:{title:'Subscriptions',description:'Explore recurring property support and eligible property enrolment.',mark:'06',status:'Approved plan and entitlement checks required',intents:['Explore a recurring service plan','Explore adding another property','Discuss a customised plan'],steps:[account,
 step('asset','Property coverage','No property is enrolled by this preview.',[choice('sector','Property category',['Residential','Commercial','Co-Living','Co-Working']),number('properties','Indicative number of properties',10000)]),
 step('plan','Plan requirements','Published residential terms and other concepts must be assessed against current approvals. No plan, price or billing authorisation is created.',[choice('plan','Plan preference',['Explore eligible residential plans','Explore a customised service arrangement','Need advice on eligibility'])]),
 step('configuration','Service frequency','Indicative preferences only.',[choice('frequency','Preferred service frequency',['One-off support first','Recurring support','To be assessed'])]),
 step('billing','Billing and commencement','Billing details are handled only by the approved operational platform.',[choice('start','Preferred commencement',['When eligible','Planning ahead','To be discussed'])]),assessment,agreement,confirmation]}
};
export const SECTORS=Object.freeze(Object.keys(FLOWS));
export function getFlow(id){return typeof id==='string'&&Object.hasOwn(FLOWS,id)?FLOWS[id]:null;}
export function stepsFor(id,answers={}){
 const flow=getFlow(id);if(!flow)return [];
 const first=step('intent','What would you like to achieve?','Select your planned engagement.',[choice('intent','Engagement',flow.intents)]);
 const stages=[first,...flow.steps];
 // An occupant is not entitled to register property, purchase services or establish a client workspace.
 if(answers.relationship==='Invited occupant')return [first,account,step('invitation','Invitation-only access','Use the invitation supplied by an authorised property representative. Sign in to the existing operational application if configured. This preview cannot accept an invitation or grant access.'),confirmation];
 if(id==='residential'&&answers.intent==='Professional property management enquiry')return stages.filter(s=>s.id!=='scheduling');
 if(id==='residential'&&answers.intent==='Register a property')return stages.filter(s=>!['services','scheduling'].includes(s.id));
 return stages;
}
export function fieldValue(field,value){
 if(field.type==='choice')return typeof value==='string'&&field.options.includes(value)?value:null;
 if(field.type==='number')return typeof value==='number'&&Number.isInteger(value)&&value>=field.min&&value<=field.max?value:null;
 return null;
}
export function summaryFor(id,answers){
 return stepsFor(id,answers).flatMap(s=>s.fields.flatMap(f=>{const v=fieldValue(f,answers[f.id]);return v===null?[]:[{label:f.label,value:String(v)}];}));
}
