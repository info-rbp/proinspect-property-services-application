// The registry owns all SQL identifiers. Imported keys and values never select SQL fragments.
import {z} from 'zod';
import {devIssuer} from './environment.mjs';
export const key=z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/);
const label=z.string().trim().min(1).max(200), body=z.string().trim().min(1).max(2000);
const date=z.iso.date(), cents=z.number().int().positive().max(100000000), ref=z.string().trim().toLowerCase().pipe(key);
const spec=(table,fields,{natural=[],links={},lookup=false,defaults={}}={})=>({table,fields:z.strictObject(fields),natural,links,lookup,defaults});
export const entities={
 identity:spec('portal.accounts',{issuer:z.literal(devIssuer),subject:key},{natural:['issuer','subject'],lookup:true}),
 organisation:spec('foundation.organisations',{reference:ref,name:label,kind:z.enum(['agency','company','strata','contractor','other'])},{natural:['reference']}),
 customer:spec('foundation.customers',{reference:ref,name:label,organisation_id:key.optional(),account_id:key.optional()},{natural:['reference'],links:{organisation_id:'organisation',account_id:'identity'}}),
 portfolio:spec('foundation.portfolios',{reference:ref,name:label,customer_id:key},{natural:['reference'],links:{customer_id:'customer'}}),
 property:spec('portal.properties',{canonical_ref:ref,label,address:label,sector:z.enum(['residential','commercial','co-living','co-working','construction'])},{natural:['canonical_ref']}),
 portfolio_property:spec('foundation.portfolio_properties',{portfolio_id:key,property_id:key},{natural:['portfolio_id','property_id'],links:{portfolio_id:'portfolio',property_id:'property'}}),
 property_party:spec('foundation.property_parties',{property_id:key,customer_id:key,relationship:z.enum(['owner','manager','delegate','occupier']),starts:date,ends:date.optional()},{natural:['property_id','customer_id','relationship','starts'],links:{property_id:'property',customer_id:'customer'}}),
 membership:spec('foundation.memberships',{organisation_id:key,account_id:key,responsibility:z.enum(['administrator','manager','delegate','member']),starts:date,ends:date.optional()},{natural:['organisation_id','account_id','starts'],links:{organisation_id:'organisation',account_id:'identity'}}),
 asset:spec('foundation.assets',{property_id:key,parent_id:key.optional(),reference:ref,name:label,kind:z.enum(['building','unit','room','shared_facility','commercial_asset','specialist_asset'])},{natural:['property_id','reference'],links:{property_id:'property',parent_id:'asset'}}),
 tenancy:spec('portal.tenancies',{property_id:key,label,starts:date,ends:date.optional(),active:z.boolean()},{links:{property_id:'property'}}),
 occupancy:spec('foundation.occupancies',{tenancy_id:key,property_id:key,asset_id:key.optional(),customer_id:key,relationship:z.enum(['leaseholder','occupant','contact']),starts:date,ends:date.optional()},{natural:['tenancy_id','customer_id','starts'],links:{tenancy_id:'tenancy',property_id:'property',asset_id:'asset',customer_id:'customer'}}),
 worker:spec('foundation.workers',{reference:ref,name:label,kind:z.enum(['staff','contractor']),account_id:key.optional(),organisation_id:key.optional()},{natural:['reference'],links:{account_id:'identity',organisation_id:'organisation'}}),
 service:spec('portal.quote_catalogue',{version:key,sector:z.enum(['residential','commercial','co-living','co-working','construction','subscriptions']),service_code:key},{natural:['version','sector','service_code'],lookup:true}),
 request:spec('portal.requests',{property_id:key,tenancy_id:key.optional(),owner_id:key,source:z.enum(['tenant','client']),kind:z.enum(['request','service']),category:label,subject:label,priority:z.enum(['Routine','Urgent']),sensitive:z.boolean().optional()},{links:{property_id:'property',tenancy_id:'tenancy',owner_id:'identity'},defaults:{sensitive:true}}),
 message:spec('portal.messages',{request_id:key,author:key,audience:z.enum(['tenant','client','staff']),body,created:z.iso.datetime({offset:true})},{links:{request_id:'request',author:'identity'}}),
 assignment:spec('foundation.assignments',{request_id:key,worker_id:key,responsibility:label,starts:date,ends:date.optional()},{natural:['request_id','worker_id','responsibility','starts'],links:{request_id:'request',worker_id:'worker'}}),
 inspection:spec('foundation.inspections',{reference:ref,property_id:key,request_id:key.optional(),asset_id:key.optional(),inspected_on:date},{natural:['reference'],links:{property_id:'property',request_id:'request',asset_id:'asset'}}),
 document:spec('foundation.document_versions',{property_id:key,inspection_id:key.optional(),reference:ref,version:z.number().int().positive(),title:label,source_ref:key},{natural:['property_id','reference','version'],links:{property_id:'property',inspection_id:'inspection'}}),
 recurring:spec('foundation.recurring_services',{reference:ref,property_id:key,service_id:key,interval_days:z.number().int().positive(),starts:date,ends:date.optional()},{natural:['reference'],links:{property_id:'property',service_id:'service'}}),
 invoice:spec('portal.invoices',{property_id:key,recipient:key,reference:key,amount_cents:cents,state:z.enum(['Issued','Processing','Paid','Overdue','Void','Refunded','Uncollectible']),issued_at:z.iso.datetime({offset:true})},{natural:['recipient','reference'],links:{property_id:'property',recipient:'identity'}}),
 obligation:spec('foundation.obligations',{reference:ref,property_id:key,customer_id:key,invoice_id:key.optional(),due_on:date,cents},{natural:['reference'],links:{property_id:'property',customer_id:'customer',invoice_id:'invoice'}}),
 transaction:spec('foundation.transaction_refs',{property_id:key,provider:key,mode:z.literal('test'),account_ref:key,reference:key,cents,currency:z.literal('AUD')},{natural:['provider','mode','account_ref','reference'],links:{property_id:'property'}}),
 allocation:spec('foundation.allocation_refs',{property_id:key,transaction_id:key,obligation_id:key,cents},{natural:['transaction_id','obligation_id'],links:{property_id:'property',transaction_id:'transaction',obligation_id:'obligation'}})
};
export const envelope=z.strictObject({version:z.literal(1),source:key,records:z.array(z.unknown()).min(1).max(5000)});
export const record=z.strictObject({entity:z.enum(Object.keys(entities)),key,match_id:z.union([z.uuid(),z.string().regex(/^[1-9]\d{0,17}$/)]).optional(),data:z.record(z.string(),z.unknown())});
