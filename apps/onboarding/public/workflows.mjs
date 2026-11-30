// Canonical versioned onboarding rules. Product codes are identifiers, not release approval.
export const VERSION='2.0.0';
const roleOptions={owner:'Owner / authorised representative',manager:'Professional manager / operator',existing:'Existing customer'};
const field=(id,label,type,extra={})=>({id,label,type,required:true,...extra});
const choice=(id,label,options,extra={})=>field(id,label,'choice',{options:Object.entries(options).map(([value,label])=>({value,label})),...extra});
const multi=(id,label,options)=>({...choice(id,label,options),type:'multi'});
const num=(id,label,min=0,max=10000,extra={})=>field(id,label,'number',{min,max,...extra});
const text=(id,label,max=200,extra={})=>field(id,label,'text',{max,...extra,private:true});
const area=(id,label,max=2000,extra={})=>field(id,label,'textarea',{max,...extra,private:true});
const step=(id,title,description,fields=[])=>({id,title,description,fields});
const records=(id,label,recordFields,minRecords,maxRecords)=>field(id,label,'records',{recordFields,minRecords,maxRecords,required:minRecords>0,private:true});
const portfolioFields=[text('name','Synthetic property name'),text('address','Synthetic address'),text('suburb','Synthetic suburb'),text('postcode','Postcode',4,{format:'postcode'})];
const roomFields=[text('name','Room identifier',60),num('capacity','Resident capacity',1,4),choice('ensuite','Private ensuite',{yes:'Yes',no:'No'}),text('features','Features',200,{required:false})];
const workspaceFields=[text('name','Workspace identifier',60),choice('kind','Type',{office:'Private office',desk:'Dedicated desk',flex:'Flexible desk',meeting:'Meeting room'}),num('capacity','Capacity',1,100),text('features','Features',200,{required:false})];
export const SAMPLE_ASSETS=[
 {id:'sample-property-01',owner:'applicant-a',sector:'residential',label:'Sample property 01',profile:{propertyType:'house',occupancy:'vacant',bedrooms:3,bathrooms:2,ensuites:1,toilets:2,parking:2,furnishing:'unfurnished',propertyCount:1}},
 {id:'sample-property-02',owner:'applicant-b',sector:'residential',label:'Sample property 02',profile:{propertyType:'apartment',occupancy:'tenanted',bedrooms:2,bathrooms:1,ensuites:0,toilets:1,parking:1,furnishing:'partial',propertyCount:1}},
 ...['commercial','co-living','co-working','construction'].flatMap(sector=>['a','b'].map(owner=>({id:'sample-'+sector+'-'+owner,owner:'applicant-'+owner,sector,label:'Sample '+sector+' '+owner.toUpperCase(),profile:sector==='commercial'?{assetType:'office',floorArea:1200,buildings:1,levels:3,tenancies:6,hours:'business',propertyCount:1}:sector==='co-living'?{propertyType:'house',operating:'existing',rooms:5,ensuites:1,bathrooms:2,parking:3,capacity:5,facilities:['kitchen','living','laundry']}:sector==='co-working'?{operating:'existing',offices:8,desks:24,flex:16,meetingRooms:3,facilities:['reception','kitchen','amenities'],hours:'business',operatingModel:'facilities'}:{projectType:'new',projectStage:'concept',scopeMaturity:'brief',funding:'indicative',programme:'indicative'}})))
];

const yn={yes:'Yes',no:'No',unknown:'Not yet confirmed'};
const ops={planned:'Proposed',establishing:'Under establishment',existing:'Existing operation'};
const relationships={owner:'Owner',representative:'Authorised representative',manager:'Appointed manager'};
const propertyTypes={house:'House',apartment:'Apartment',townhouse:'Townhouse / villa',other:'Other'};
const occupancy={vacant:'Vacant',tenanted:'Tenanted',owner:'Owner occupied',unknown:'Not yet confirmed'};
const intents={
 residential:{register:'Register a property (no purchase)',inspection:'Request an inspection / booking',support:'Discuss ongoing property support',agency:'Apply for professional organisation access',quote:'Request a quotation'},
 commercial:{asset:'Register / assess a commercial asset',services:'Discuss commercial property services',manager:'Apply for commercial manager access',quote:'Request a scope assessment'},
 'co-living':{new:'Establish a Co-Living property',existing:'Onboard an existing operation',support:'Discuss ongoing Co-Living support'},
 'co-working':{new:'Establish a workspace',existing:'Onboard an existing workspace',support:'Discuss facilities support'},
 construction:{new:'Register a proposed project',existing:'Discuss an existing project',consult:'Request project management consultation'},
 subscriptions:{new:'Explore a service plan',add:'Add an authorised property to an existing plan',custom:'Request a custom arrangement'}
};
export const FLOWS={
 residential:{title:'Residential',description:'Property registration, inspections and property support.',intents:intents.residential,release:'eligibility-review'},
 commercial:{title:'Commercial',description:'Commercial property and facilities assessment.',intents:intents.commercial,release:'discovery-only'},
 'co-living':{title:'Co-Living',description:'Shared accommodation establishment and operations.',intents:intents['co-living'],release:'assessment-only'},
 'co-working':{title:'Co-Working',description:'Shared workspace and facilities support.',intents:intents['co-working'],release:'discovery-only'},
 construction:{title:'Construction Project Management',description:'Project initiation, scope and programme.',intents:intents.construction,release:'discovery-only'},
 subscriptions:{title:'Subscriptions',description:'Eligible property enrolment and recurring support.',intents:intents.subscriptions,release:'approval-required'}
};
export const SECTORS=Object.freeze(Object.keys(FLOWS));
export const SERVICE_INTERESTS=Object.freeze({
 residential:{'property-condition-report':'Property Condition Report (PCR)','routine-inspection':'Routine Inspection','pre-vacate-inspection':'Pre-Vacate Inspection','final-exit-inspection':'Final / Exit Inspection','maintenance-attendance':'Maintenance Attendance','completed-works-inspection':'Completed Works Inspection','follow-up-reinspection':'Follow-up / Reinspection'},
 commercial:{'commercial-property-inspection':'Commercial Property Inspection','maintenance-attendance':'Maintenance Attendance','property-meeting':'Property Meeting','scope:commercial-facilities':'Facilities scope discussion'},
 'co-living':{'scope:co-living-assessment':'Suitability assessment','scope:co-living-establishment':'Establishment and furnishing','scope:co-living-inspections':'Room and shared area inspections','scope:co-living-operations':'Ongoing operations support'},
 'co-working':{'scope:co-working-assessment':'Facility establishment assessment','scope:co-working-condition':'Condition assessment','scope:co-working-common':'Common area inspections','scope:co-working-support':'Facilities support'},
 construction:{'scope:project-initiation':'Initiation and planning','scope:project-programme':'Programme and progress','scope:project-cost':'Cost and procurement','scope:project-quality':'Quality and risk','scope:project-reporting':'Project reporting'},
 subscriptions:{'scope:subscription-review':'Plan eligibility review','scope:custom-subscription':'Custom plan assessment'}
});
export function getFlow(id){return typeof id==='string'&&Object.hasOwn(FLOWS,id)?FLOWS[id]:null;}
export function intentsFor(sector,role){
 const f=getFlow(sector);if(!f)return {};
 if(sector==='residential'){if(role==='manager')return {agency:f.intents.agency};if(role==='owner'||role==='existing')return Object.fromEntries(Object.entries(f.intents).filter(([k])=>k!=='agency'));}
 if(sector==='commercial'&&role==='manager')return {manager:f.intents.manager,services:f.intents.services,quote:f.intents.quote};
 if(sector==='commercial')return Object.fromEntries(Object.entries(f.intents).filter(([k])=>k!=='manager'));
 if(sector==='subscriptions'&&role!=='existing')return {new:f.intents.new,custom:f.intents.custom};
 return f.intents;
}
export function engagementKind(sector,answers){
 if(sector==='residential'&&answers.intent==='register')return 'registration';
 if(sector==='residential'&&answers.intent==='agency')return 'organisation';
 if(sector==='residential'&&answers.intent==='inspection')return 'booking';
 if(sector==='subscriptions')return 'subscription-review';
 if(sector==='co-living')return 'establishment';
 return 'assessed-engagement';
}
function applicableFields(s,operational){return {...s,fields:s.fields.filter(f=>operational||!f.private)};}
export function stepsFor(sector,a={},operational=false,assets=SAMPLE_ASSETS){
 if(!getFlow(sector))return [];
 const role=step('identity','Your relationship','Choose the relationship you intend to establish. A selection does not grant access.',[choice('role','Relationship',roleOptions)]);
 const intent=step('intent','What would you like to achieve?','Only applicable engagements are shown.',[choice('intent','Engagement',intentsFor(sector,a.role??'owner'))]);
 const kind=engagementKind(sector,a),organisation=kind==='organisation'||a.role==='manager'||['commercial','co-working'].includes(sector);
 const customer=step('customer','Customer and authority','Verified identity and legal authority must be checked by the operational backend. In the local lab use synthetic details only.',[
  choice('authority','Authority to act',relationships),text('customerName','Synthetic customer name'),text('contactEmail','Synthetic contact email',254,{format:'email'}),text('phone','Synthetic telephone',40,{required:false}),
  ...(organisation?[text('organisationName','Synthetic legal entity'),text('businessReference','Business reference / ABN',30,{required:false}),choice('authorityEvidence','Management / authority evidence',yn)]:[])
 ]);
 const selectAsset=step('asset','Property or project registration','Select an authorised existing asset or describe a new asset. Existing-address claims require independent review.',[
  choice('assetSource','Asset selection',a.role==='existing'?{existing:'Select an authorised synthetic property',new:'Register another property / project'}:{new:'Register a property / project'}),
  ...(a.assetSource==='existing'?[choice('assetRef','Authorised sample asset',Object.fromEntries(assets.filter(x=>x.sector===(sector==='subscriptions'?(a.sector??'residential'):sector)).map(x=>[x.id,x.label])),{private:true})]:[text('assetName','Synthetic property or project name'),text('address','Synthetic street address'),text('suburb','Suburb'),text('postcode','Postcode',4,{format:'postcode'})]),
  ...(sector==='construction'?[choice('projectType','Project classification',{new:'New construction',renovation:'Renovation / refurbishment',modular:'Modular construction',takeover:'Existing project takeover'}),choice('projectStage','Project stage',{concept:'Concept',design:'Design',approvals:'Approvals',procurement:'Procurement',construction:'Construction',completion:'Completion'})]:
  sector==='commercial'?[choice('assetType','Asset classification',{office:'Office',retail:'Retail',industrial:'Industrial',hospitality:'Hospitality',mixed:'Mixed-use',other:'Other'})]:
  sector==='co-working'?[choice('operating','Operating status',ops)]:
  sector==='subscriptions'?[choice('sector','Property category',{residential:'Residential',commercial:'Commercial','co-living':'Co-Living','co-working':'Co-Working'})]:
  [choice('propertyType','Property type',propertyTypes),...(sector==='residential'?[choice('occupancy','Occupancy',occupancy)]:[choice('operating','Operating status',ops)])])
 ]);
 const config={
 residential:step('configuration','Property configuration','Configure the property and relevant tenancy details.',[num('bedrooms','Bedrooms',0,30),num('bathrooms','Bathrooms',0,30),num('ensuites','Ensuites',0,30),num('toilets','Separate toilets',0,30),num('parking','Car spaces',0,50),choice('furnishing','Furnishing',{unfurnished:'Unfurnished',partial:'Partly furnished',furnished:'Furnished',unknown:'Unknown'}),...(a.occupancy==='tenanted'?[choice('tenancyEvidence','Tenancy information available',yn),text('leaseReference','Synthetic tenancy reference',80,{required:false})]:[]),num('propertyCount','Properties in this enquiry',1,20)]),
 commercial:step('configuration','Asset and operating configuration','Capture the indicative hierarchy and operating requirements.',[num('floorArea','Gross floor area (m²)',1,1000000),num('buildings','Buildings',1,1000),num('levels','Levels',1,100),num('tenancies','Tenancies / units',0,10000),choice('hours','Operating hours',{business:'Business hours',extended:'Extended hours',continuous:'Continuous',unknown:'Unknown'}),area('assetRegister','Synthetic asset register / common facilities',1000,{required:false}),num('propertyCount','Properties in portfolio',1,20)]),
 'co-living':step('configuration','Rooms and shared facilities','Provide room and common-area inventory; capacity is subject to suitability checks.',[num('rooms','Rentable rooms',1,200),num('ensuites','Private ensuites',0,200),num('bathrooms','Shared bathrooms',0,200),num('parking','Parking spaces',0,200),num('capacity','Indicative resident capacity',1,400),multi('facilities','Shared facilities',{kitchen:'Kitchen',living:'Living area',laundry:'Laundry',outdoor:'Outdoor area',bathroom:'Shared bathroom',other:'Other'}),area('roomInventory','Synthetic room identifiers and features',2000,{required:false})]),
 'co-working':step('configuration','Workspace inventory','Inventory is not a booking or member entitlement.',[num('offices','Private offices',0,1000),num('desks','Dedicated desks',0,10000),num('flex','Flexible desks',0,10000),num('meetingRooms','Meeting rooms',0,1000),multi('facilities','Shared facilities',{reception:'Reception',kitchen:'Kitchen',amenities:'Amenities',meeting:'Meeting facilities',other:'Other'}),choice('hours','Operating hours',{business:'Business hours',extended:'Extended hours',continuous:'Continuous',unknown:'Unknown'}),choice('operatingModel','Operating support',{facilities:'Facilities only',assessment:'Discuss broader operating model'}),area('workspaceInventory','Synthetic workspace identifiers',2000,{required:false})]),
 construction:step('configuration','Scope, budget and programme','Capture indicative information for professional assessment.',[choice('scopeMaturity','Scope maturity',{concept:'Concept only',brief:'Brief prepared',detailed:'Detailed scope'}),area('scope','Synthetic scope and objectives',2000),num('budget','Indicative budget (AUD whole dollars)',0,1000000000,{required:false,private:true}),choice('funding','Funding status',{unknown:'Not established',indicative:'Indicative',approved:'Approved'}),choice('programme','Programme maturity',{unknown:'Not established',indicative:'Indicative dates',detailed:'Detailed programme'}),field('commence','Indicative commencement','date',{required:false,private:true}),field('completion','Indicative completion','date',{required:false,private:true}),area('milestones','Synthetic milestones, stakeholders and procurement',2000,{required:false}),area('risks','Synthetic risks and quality constraints',1000,{required:false})]),
 subscriptions:step('configuration','Plan and property coverage','No plan is offered for purchase in this environment.',[num('propertyCount','Indicative properties',1,20),choice('plan','Plan preference',a.sector==='residential'?{review:'Review eligibility for published residential plan',custom:'Custom arrangement',advice:'Need advice'}:{custom:'Custom arrangement',advice:'Need advice'}),choice('frequency','Frequency',{recurring:'Recurring support',oneoff:'One-off first',assess:'To be assessed'}),field('startDate','Preferred commencement','date',{required:false,private:true})])
 }[sector];
 const services=step('services','Service requirements','Choose catalogue identities or clearly labelled scope discussion topics. Pricing and release gates are not inferred.',[multi('services','Requirements',SERVICE_INTERESTS[sector]),area('requirements','Synthetic scope / frequency / exclusions',1500,{required:false})]);
 const schedule=step('scheduling','Appointment preferences','Preferred timing only; an actual reservation requires an approved scheduler.',[choice('timing','Preferred timing',{soon:'As soon as available',month:'Within a month',flexible:'Flexible'}),field('appointmentDate','Preferred date','date',{required:false,private:true}),choice('access','Access coordination',{owner:'Owner',manager:'Manager',occupant:'Occupant',unknown:'To be confirmed'})]);
 const assumptions=step('assumptions','Co-Living commercial assumptions','Indicative inputs; independent proposal review is mandatory.',[num('traditionalRent','Traditional rent / week (AUD)',0,100000,{required:false,private:true}),num('roomIncome','Room income / week (AUD)',0,100000,{required:false,private:true}),num('parkingIncome','Parking income / week (AUD)',0,100000,{required:false,private:true}),num('furnishingBudget','Furnishing budget (AUD)',0,10000000,{required:false,private:true}),num('worksBudget','Works budget (AUD)',0,10000000,{required:false,private:true}),choice('feasibility','Feasibility status',{needed:'Assessment needed',prepared:'Indicative budget prepared',existing:'Existing operation'})]);
 const docs=step('documents','Supporting evidence','Record evidence availability. File upload and scanning require an approved restricted document API.',[choice('evidence','Supporting information',{available:'Available for later review',needed:'Need to prepare',unknown:'Not sure'}),text('evidenceRef','Synthetic document reference',100,{required:false})]);
 const review=step('review','Review your requirements','Review and edit the application. No operational entitlement follows from submission.');
 const stages=[role,intent,customer];
 if(kind!=='organisation'){
  stages.push(selectAsset,config);
  if(['residential','commercial','subscriptions'].includes(sector)&&Number.isInteger(a.propertyCount)&&a.propertyCount>1&&a.propertyCount<=20)stages.push(step('portfolio','Additional properties','Add a distinct synthetic property record for each additional property. Existing authority must be established separately.',[records('portfolioRecords','Additional property records',portfolioFields,a.propertyCount-1,a.propertyCount-1)]));
  if(sector==='co-living'&&Number.isInteger(a.rooms)&&a.rooms>0&&a.rooms<=200)stages.push(step('room-register','Room register','List the individual room identifiers and capacity; totals must agree with the indicative configuration.',[records('roomRecords','Room records',roomFields,a.rooms,a.rooms)]));
  if(sector==='co-working')stages.push(step('workspace-register','Workspace register','Record individual representative workspace identifiers. Aggregate inventory remains the baseline; a bulk register import is a separate future integration.',[records('workspaceRecords','Workspace records',workspaceFields,0,100)]));
  if(sector==='co-living')stages.push(assumptions);
  if(kind!=='registration')stages.push(services);
  if(kind==='booking')stages.push(schedule);
 }
 if(kind!=='registration')stages.push(docs);
 stages.push(review);
 return stages.map(s=>applicableFields(s,operational)).filter(s=>s.fields.length||s.id==='review');
}
export function parseField(f,value,partial=false){
 if(value===undefined||value===null||value===''||Array.isArray(value)&&!value.length){if(f.required)return {error:'Required'};return {value:null};}
 if(f.type==='records'){
  if(!Array.isArray(value)||value.length>f.maxRecords||(!partial&&value.length<f.minRecords))return {error:'Provide '+(f.minRecords===f.maxRecords?f.minRecords:f.minRecords+' to '+f.maxRecords)+' records'};
  const result=[];const names=new Set();
  for(const [i,row] of value.entries()){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!f.recordFields.some(r=>r.id===k)))return {error:'Invalid record '+(i+1)};
   const parsed={};for(const rf of f.recordFields){const r=parseField(partial?{...rf,required:false}:rf,row[rf.id],partial);if(r.error)return {error:'Record '+(i+1)+' — '+rf.label+': '+r.error};parsed[rf.id]=r.value;}
   if(parsed.name){const k=parsed.name.toLowerCase();if(names.has(k))return {error:'Record identifiers must be distinct'};names.add(k);}
   result.push(parsed);
  }return {value:result};
 }
 if(f.type==='choice')return typeof value==='string'&&f.options.some(o=>o.value===value)?{value}:{error:'Choose an available option'};
 if(f.type==='multi')return Array.isArray(value)&&value.length<=f.options.length&&new Set(value).size===value.length&&value.every(v=>f.options.some(o=>o.value===v))?{value:[...value]}:{error:'Choose valid, distinct options'};
 if(f.type==='number')return typeof value==='number'&&Number.isInteger(value)&&value>=f.min&&value<=f.max?{value}:{error:'Enter a whole number from '+f.min+' to '+f.max};
 if(typeof value!=='string')return {error:'Invalid text'};
 const v=value.trim();
 if(f.type==='date')return /^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?{value:v}:{error:'Enter a valid date'};
 if(!v||v.length>f.max||/[\u0000-\u001f\u007f]/.test(v.replace(/\n/g,'')))return {error:'Enter valid text within '+f.max+' characters'};
 if(f.format==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return {error:'Enter a valid email'};
 if(f.format==='postcode'&&!/^\d{4}$/.test(v))return {error:'Enter four digits'};
 return {value:v};
}
export function validateStep(sector,id,answers,changes,operational=true,partial=false,assets=SAMPLE_ASSETS){
 if(!changes||typeof changes!=='object'||Array.isArray(changes))return {errors:{step:'Invalid step'}};
 const s=stepsFor(sector,{...answers,...changes},operational,assets).find(x=>x.id===id);
 if(!s||id==='review')return {errors:{step:'Invalid step'}};
 const errors=Object.create(null),values=Object.create(null);
 for(const k of Object.keys(changes))if(!s.fields.some(f=>f.id===k))errors[k]='Unexpected field';
 for(const f of s.fields){const r=parseField(partial?{...f,required:false}:f,changes[f.id],partial);if(r.error)errors[f.id]=r.error;else values[f.id]=r.value;}
 const a={...answers,...values};
 if(id==='configuration'){
  if(sector==='residential'&&Number.isInteger(a.ensuites)&&Number.isInteger(a.bathrooms)&&a.ensuites>a.bathrooms)errors.ensuites='Ensuites cannot exceed bathrooms';
  if(sector==='co-living'&&Number.isInteger(a.ensuites)&&Number.isInteger(a.rooms)&&a.ensuites>a.rooms)errors.ensuites='Ensuites cannot exceed rooms';
  if(sector==='co-working'&&[a.offices,a.desks,a.flex,a.meetingRooms].every(n=>n===0))errors.offices='Provide at least one workspace';
  if(a.commence&&a.completion&&a.completion<a.commence)errors.completion='Completion must be on or after commencement';
 }
 if(id==='portfolio'&&Array.isArray(a.portfolioRecords)){
  const seen=new Set();if(a.address&&a.postcode)seen.add((a.address+'|'+a.postcode).trim().toLowerCase());
  for(const r of a.portfolioRecords){if(!r.address||!r.postcode)continue;const k=(r.address+'|'+r.postcode).trim().toLowerCase();if(seen.has(k))errors.portfolioRecords='Property addresses must be distinct';seen.add(k);}
 }
 if(id==='room-register'&&!partial&&Array.isArray(a.roomRecords)){
  if(a.roomRecords.reduce((n,r)=>n+r.capacity,0)!==a.capacity)errors.roomRecords='Room capacities must total the configured resident capacity';
  if(a.roomRecords.filter(r=>r.ensuite==='yes').length!==a.ensuites)errors.roomRecords='Room ensuite count must match the configured ensuite count';
 }
 if(id==='workspace-register'&&Array.isArray(a.workspaceRecords)){
  for(const [kind,limit] of [['office',a.offices],['desk',a.desks],['flex',a.flex],['meeting',a.meetingRooms]])if(a.workspaceRecords.filter(r=>r.kind===kind).length>limit)errors.workspaceRecords='Workspace identifiers exceed the configured inventory count';
 }
 return {errors:{...errors},values:{...values}};
}
export function mergeStep(sector,id,answers,values,operational=true,assets=SAMPLE_ASSETS){
 const next={...answers};
 if(id==='identity'&&answers.role!==values.role)for(const k of Object.keys(next))delete next[k];
 if(id==='intent'&&answers.intent!==values.intent)for(const k of Object.keys(next))if(k!=='role')delete next[k];
 Object.assign(next,values);
 const allowed=new Set(stepsFor(sector,next,operational,assets).flatMap(s=>s.fields.map(f=>f.id)));
 return Object.fromEntries(Object.entries(next).filter(([k])=>allowed.has(k)));
}
export function validateApplication(sector,answers,operational=true,assets=SAMPLE_ASSETS){
 const errors={};for(const s of stepsFor(sector,answers,operational,assets)){
  if(s.id==='review')continue;
  const selected=Object.fromEntries(s.fields.map(f=>[f.id,answers[f.id]]));
  const result=validateStep(sector,s.id,answers,selected,operational,false,assets);
  if(Object.keys(result.errors).length)errors[s.id]=result.errors;
 }
 return errors;
}
export function summaryFor(sector,answers,operational=true,assets=SAMPLE_ASSETS){return stepsFor(sector,answers,operational,assets).flatMap(s=>s.fields.flatMap(f=>{
 const v=parseField(f,answers[f.id]);if(v.error||v.value===null)return [];
 const label=x=>f.options?.find(o=>o.value===x)?.label??String(x);
 return [{step:s.id,label:f.label,value:f.type==='records'?v.value.map(r=>Object.entries(r).filter(([,v])=>v!==null).map(([k,v])=>(f.recordFields.find(x=>x.id===k)?.label??k)+': '+String(v)).join(' · ')).join(' | '):Array.isArray(v.value)?v.value.map(label).join(', '):label(v.value)}];
}));}
