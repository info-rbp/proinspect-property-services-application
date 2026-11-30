import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {transaction} from '../../apps/workspaces/db.mjs';
import {devIssuer} from './environment.mjs';

export const profiles = {
 prospect:'Prospective customer', owner:'Individual property owner', agency:'Professional agency administrator',
 delegate:'Delegated client user', tenant:'Tenant', operations:'Operational staff member', assessor:'Onboarding assessor',
 approver:'Independent approver', finance:'Finance staff member', administrator:'System administrator'
};
export const staffProfiles = ['operations','assessor','approver','finance','administrator'];
export function sampleId(key) {
 const hex=createHash('sha256').update('proinspect-isolated-fixture-v1:'+key).digest('hex');
 return [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}
export async function seed(pool) {
 await transaction(pool,async db=>{
  await db.query('SELECT pg_advisory_xact_lock(310101)');
  const put=(sql,params)=>db.query(sql+' ON CONFLICT DO NOTHING',params);
  await db.query(await readFile(new URL('./capture.sql',import.meta.url),'utf8'));
  for(const [key,label] of Object.entries(profiles)) await put('INSERT INTO dev_capture.identities(email,subject,label,staff) VALUES($1,$2,$3,$4)',[key+'@example.test',key,label,staffProfiles.includes(key)]);
  for (const [key,label] of Object.entries(profiles)) await put(
   'INSERT INTO portal.accounts(id,issuer,subject,label,verified_email) VALUES($1,$2,$3,$4,$5)',
   [sampleId(key),devIssuer,key,label,key+'@example.test']);
  for (const [key,sector] of [['courtyard','residential'],['workshop','commercial']]) await put(
   'INSERT INTO portal.properties(id,canonical_ref,label,address,sector) VALUES($1,$2,$3,$4,$5)',
   [sampleId(key),'dev-'+key,'Example '+key,'10 Fictional Lane',sector]);
  const home=sampleId('courtyard'), org=sampleId('agency-org'), tenant=sampleId('example-tenancy');
  await put("INSERT INTO foundation.organisations VALUES($1,'dev-agency','Example agency','agency')",[org]);
  await put("INSERT INTO foundation.customers(id,reference,name,organisation_id) VALUES($1,'dev-agency-customer','Example agency',$2)",[sampleId('agency-customer'),org]);
  for(const key of ['owner','tenant']) await put('INSERT INTO foundation.customers(id,reference,name,account_id) VALUES($1,$2,$3,$4)',
    [sampleId(key+'-customer'),'dev-'+key,profiles[key],sampleId(key)]);
  for(const [key,responsibility] of [['agency','administrator'],['delegate','delegate']]) await put(
   "INSERT INTO foundation.memberships(organisation_id,account_id,responsibility,starts) VALUES($1,$2,$3,'2024-01-01')",[org,sampleId(key),responsibility]);
  await put("INSERT INTO foundation.portfolios VALUES($1,'dev-portfolio','Example managed homes',$2)",[sampleId('portfolio'),sampleId('agency-customer')]);
  await put('INSERT INTO foundation.portfolio_properties(portfolio_id,property_id) VALUES($1,$2)',[sampleId('portfolio'),home]);
  for(const [key,relationship] of [['owner-customer','owner'],['agency-customer','manager']]) await put(
   "INSERT INTO foundation.property_parties(property_id,customer_id,relationship,starts) VALUES($1,$2,$3,'2024-01-01')",[home,sampleId(key),relationship]);
  await put("INSERT INTO portal.tenancies(id,property_id,label,starts) VALUES($1,$2,'Example fixed term','2024-01-01')",[tenant,home]);
  await put('INSERT INTO portal.tenancy_members(tenancy_id,account_id) VALUES($1,$2)',[tenant,sampleId('tenant')]);
  await put("INSERT INTO foundation.occupancies(tenancy_id,property_id,customer_id,relationship,starts) VALUES($1,$2,$3,'leaseholder','2024-01-01')",[tenant,home,sampleId('tenant-customer')]);
  for(const [key,role,manage,approve,limit,finance,schedule,invite,issue] of [
   ['owner','client',true,true,50000,true,false,false,false],['agency','client',true,true,20000,true,false,false,false],
   ['delegate','client',true,true,2500,false,false,false,false],['operations','admin',true,false,0,false,true,true,true],
   ['finance','admin',false,false,0,true,false,false,false]]) await put(
   'INSERT INTO portal.property_access(account_id,property_id,role,can_manage,can_approve,approval_limit_cents,can_finance,can_schedule,can_invite,can_issue) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
   [sampleId(key),home,role,manage,approve,limit,finance,schedule,invite,issue]);
  for(const [key,assess,approve] of [['assessor',true,false],['approver',false,true]]) await put(
   'INSERT INTO portal.intake_staff(account_id,can_assess,can_approve) VALUES($1,$2,$3)',[sampleId(key),assess,approve]);
  await db.query('INSERT INTO foundation.access_administrators(account_id,global_authority) VALUES($1,true) ON CONFLICT(account_id) DO UPDATE SET global_authority=true',[sampleId('administrator')]);
  await put('INSERT INTO foundation.access_scopes(administrator,property_id) VALUES($1,$2)',[sampleId('administrator'),home]);
  await put('INSERT INTO foundation.access_scopes(administrator,organisation_id) VALUES($1,$2)',[sampleId('administrator'),org]);
  await put("INSERT INTO portal.requests(id,property_id,tenancy_id,owner_id,source,kind,category,subject,priority,shared_client) VALUES($1,$2,$3,$4,'tenant','request','Maintenance & repairs','Example courtyard tap','Routine',true)",
   [sampleId('request'),home,tenant,sampleId('tenant')]);
  await put("INSERT INTO portal.agreement_versions VALUES('development-v1','Training terms','Synthetic development record only.')",[]);
  await put("INSERT INTO portal.quote_catalogue(id,version,sector,service_code,title,unit_ex_gst_cents,unit_gst_cents,terms_version,active) VALUES($1,'development-v1','residential','sample-check','Synthetic service',1000,100,'development-v1',true)",[sampleId('service')]);
  await put("INSERT INTO portal.invoices(id,property_id,recipient,reference,amount_cents,state,issued_at) VALUES($1,$2,$3,'DEV-001',1100,'Issued','2024-02-01')",[sampleId('invoice'),home,sampleId('owner')]);
  await put("INSERT INTO foundation.obligations(id,reference,property_id,customer_id,invoice_id,due_on,cents) VALUES($1,'dev-obligation',$2,$3,$4,'2024-03-01',1100)",[sampleId('obligation'),home,sampleId('owner-customer'),sampleId('invoice')]);
  await put("INSERT INTO foundation.transaction_refs(id,property_id,provider,mode,account_ref,reference,cents,currency) VALUES($1,$2,'synthetic','test','dev-account','dev-payment',400,'AUD')",[sampleId('transaction'),home]);
  // Avoid rerunning a BEFORE INSERT balance check on a previously allocated reference.
  await db.query("INSERT INTO foundation.allocation_refs(id,property_id,transaction_id,obligation_id,cents) SELECT $1,$2,$3,$4,400 WHERE NOT EXISTS(SELECT 1 FROM foundation.allocation_refs WHERE id=$1)",[sampleId('allocation'),home,sampleId('transaction'),sampleId('obligation')]);
 });
}
