import {one,rows,missing,fail,uuid,digest,audit} from './db.mjs';
import {invitationCode} from './invitations.mjs';
import {shell,panel,textField,form,select,empty,rowsView,esc} from './views.mjs';

export async function accessAdmin(db,u) {
 return Boolean(u?.mfa && await one(db,'SELECT 1 FROM foundation.access_administrators g JOIN portal.accounts a ON a.id=g.account_id WHERE a.enabled AND g.account_id=$1',[u.id]));
}
export const globalAuthority=async(db,u)=>Boolean(u?.mfa && await one(db,'SELECT 1 FROM foundation.access_administrators g JOIN portal.accounts a ON a.id=g.account_id WHERE a.enabled AND g.account_id=$1 AND g.global_authority',[u.id]));
// Explicit presets: existing grants are authoritative; profile labels alone confer nothing.
const staffProfiles={
 operations:[true,true,false,false,false,false],
 finance:[false,false,true,false,false,false],
 operations_manager:[true,true,false,true,true,false],
 support:[true,false,false,false,false,false],
 coordinator:[true,true,false,false,false,false],
 inspector:[false,true,false,false,false,false],
 maintenance_coordinator:[true,true,false,false,false,false],
 quality_reviewer:[false,false,false,true,false,false],
 confidential_support:[true,false,false,false,false,true],
 auditor:[false,false,false,false,false,false]
};
const extendedProfiles=Object.keys(staffProfiles).filter(x=>!['operations','finance'].includes(x));
const verifiedId=v=>uuid(v)?v:fail(400,'Select a valid record.');
async function requireScope(db,u,kind,id) {
 const column=kind==='property'?'property_id':'organisation_id';
 if(!await one(db,'SELECT id FROM foundation.access_scopes WHERE administrator=$1 AND '+column+'=$2 FOR SHARE',[u.id,verifiedId(id)])) missing();
}
export async function accessPage(db,ctx) {
 const u=ctx.user;
 if(!await accessAdmin(db,u)) missing();
 const global=await globalAuthority(db,u);
 const people=await rows(db,`SELECT a.id,a.label,a.enabled FROM portal.accounts a WHERE a.id<>$1 AND ($2::boolean OR EXISTS(
 SELECT 1 FROM foundation.access_scopes s WHERE s.administrator=$1 AND (
 EXISTS(SELECT 1 FROM portal.property_access p WHERE p.account_id=a.id AND p.property_id=s.property_id)
 OR EXISTS(SELECT 1 FROM portal.tenancy_members m JOIN portal.tenancies t ON t.id=m.tenancy_id WHERE m.account_id=a.id AND t.property_id=s.property_id)
 OR EXISTS(SELECT 1 FROM foundation.memberships m WHERE m.account_id=a.id AND m.organisation_id=s.organisation_id)
 ))) ORDER BY a.label,a.id`,[u.id,global]);
 const properties=await rows(db,'SELECT p.id,p.label FROM foundation.access_scopes s JOIN portal.properties p ON p.id=s.property_id WHERE administrator=$1 ORDER BY p.label',[u.id]);
 const orgs=await rows(db,'SELECT o.id,o.name AS label FROM foundation.access_scopes s JOIN foundation.organisations o ON o.id=s.organisation_id WHERE administrator=$1 ORDER BY o.name',[u.id]);
 const picker=(name,label,list)=>select(name,label,list.map(x=>[x.id,x.label+' · '+x.id.slice(0,8)]));
 const person=picker('target','Account',people), property=picker('property','Property',properties);
 const confirmation='<label class="field"><input type="checkbox" name="confirm" value="yes" required> I have verified this account and its authority.</label>';
 const controls=(action,fields,label)=>form(u,'/admin/access/'+action,fields+confirmation,label);
 const pending=await rows(db,`SELECT i.id,i.property_id,p.label,a.label AS recipient,i.expires FROM foundation.staff_invitations i JOIN portal.properties p ON p.id=i.property_id JOIN portal.accounts a ON a.id=i.target JOIN foundation.access_scopes s ON s.property_id=p.id AND s.administrator=$1 WHERE i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires>now() ORDER BY i.expires`,[u.id]);
 return shell(ctx,'Account access',(global?panel('Identity and sessions',controls('account',person+select('change','Change',[['revoke','Revoke all sessions'],['suspend','Suspend account'],['resume','Resume account']]),'Apply account change'))+
  panel('Staff responsibilities',controls('intake',person+select('profile','Onboarding responsibility',['assessor','approver','none']),'Update intake authority')):panel('Scoped account access',empty('Global account suspension, session revocation and onboarding authority require a system administrator.')))+
  panel('Property permissions',properties.length?controls('property',person+property+select('profile','Assignment',[['operations','Invite operations staff'],['finance','Invite finance staff'],...(ctx.phase2?extendedProfiles.map(x=>[x,'Invite '+x.replaceAll('_',' ')]):[]),['delegate','Grant limited client access'],['remove_client','Remove client access'],['remove_admin','Remove staff access']]),'Apply property assignment'):empty('No properties are assigned for access administration.'))+
  (ctx.phase2&&properties.length?panel('Delegated client approval',controls('delegation',person+property+select('permission','Authority',['Grant','Revoke'])+textField('limit','Maximum approval in AUD cents (grant only)',{type:'number',required:false,max:9})+textField('reason','Verified delegation reference',{max:150}),'Apply delegated authority')):'')+
  panel('Organisation memberships',orgs.length?controls('membership',person+picker('organisation','Organisation',orgs)+select('profile','Responsibility',['administrator','manager','delegate','member','remove']),'Update membership'):empty('No organisations assigned.'))+
  panel('Tenant and customer invitations',properties.length?controls('withdraw',property+textField('invitation','Invitation identifier'),'Withdraw invitation')+
    controls('tenant',property+person+textField('tenancy','Tenancy identifier'),'Remove tenancy access'):empty('No properties assigned.'))+
  panel('Pending staff invitations',rowsView(pending,'No staff invitations are pending.',x=>'<div>'+esc(x.recipient+' · '+x.label)+'</div>'+controls('withdraw', '<input type="hidden" name="invitation" value="'+x.id+'"><input type="hidden" name="property" value="'+x.property_id+'">','Withdraw staff invitation'))));
}
export async function changeAccess(db,u,action,data,{phase2=false}={}) {
 if(!await accessAdmin(db,u)) missing();
 if(data.get('confirm')!=='yes') fail(400,'Confirm the intended access change.');
 const property=data.get('property'), organisation=data.get('organisation'), profile=data.get('profile');
 if(action==='withdraw') {
  await requireScope(db,u,'property',property);
  const args=[verifiedId(data.get('invitation')),property];
  const staff=await db.query('UPDATE foundation.staff_invitations SET revoked_at=now() WHERE id=$1 AND property_id=$2 AND used_at IS NULL AND revoked_at IS NULL',args);
  const client=await db.query('UPDATE portal.invitations SET revoked=true WHERE id=$1 AND property_id=$2 AND consumed_by IS NULL AND NOT revoked',args);
  if(!staff.rowCount && !client.rowCount) missing();
  await audit(db,u.id,'invitation_withdrawn',args[0]);return '/admin/access';
 }
 if(['account','intake'].includes(action) && !await globalAuthority(db,u)) missing();
 const target=verifiedId(data.get('target'));
 if(target===u.id) fail(403,'Another access administrator must change your authority.');
 const account=await one(db,'SELECT enabled FROM portal.accounts WHERE id=$1 FOR UPDATE',[target]);
 if(!account) missing();
 if(action==='account') {
  const change=data.get('change');
  if(!['suspend','resume','revoke'].includes(change)) fail(400,'Unknown account action.');
  if(change!=='revoke') await db.query('UPDATE portal.accounts SET enabled=$2 WHERE id=$1',[target,change==='resume']);
  await db.query('DELETE FROM portal.sessions WHERE account_id=$1',[target]);
  if(change==='suspend') {
   await db.query('UPDATE foundation.staff_invitations SET revoked_at=now() WHERE (target=$1 OR issuer=$1) AND used_at IS NULL AND revoked_at IS NULL',[target]);
   await db.query('UPDATE portal.invitations SET revoked=true WHERE issuer=$1 AND consumed_by IS NULL',[target]);
  }
  await audit(db,u.id,'account_'+change,target);
 } else if(!account.enabled) missing();
 else if(action==='intake') {
  if(!['assessor','approver','none'].includes(profile)) fail(400,'Unknown staff responsibility.');
  await db.query('INSERT INTO portal.intake_staff(account_id,can_assess,can_approve) VALUES($1,$2,$3) ON CONFLICT(account_id) DO UPDATE SET can_assess=excluded.can_assess,can_approve=excluded.can_approve',[target,profile==='assessor',profile==='approver']);
 } else if(action==='membership') {
  await requireScope(db,u,'organisation',organisation);
  if(!['administrator','manager','delegate','member','remove'].includes(profile)) fail(400,'Unknown membership.');
  await db.query('UPDATE foundation.memberships SET ends=CURRENT_DATE WHERE organisation_id=$1 AND account_id=$2 AND ends IS NULL',[organisation,target]);
  if(profile!=='remove') await db.query('INSERT INTO foundation.memberships(organisation_id,account_id,responsibility,starts) VALUES($1,$2,$3,CURRENT_DATE) ON CONFLICT(organisation_id,account_id,starts) DO UPDATE SET ends=NULL,responsibility=excluded.responsibility',[organisation,target,profile]);
 } else if(action==='tenant') {
  await requireScope(db,u,'property',property);
  const changed=await db.query('UPDATE portal.tenancy_members m SET active=false FROM portal.tenancies t WHERE t.id=m.tenancy_id AND t.property_id=$1 AND m.account_id=$2 AND t.id=$3',[property,target,verifiedId(data.get('tenancy'))]);if(!changed.rowCount) missing();
 } else if(action==='delegation'&&phase2) {
  await requireScope(db,u,'property',property);
  const permission=data.get('permission'),raw=data.get('limit')||'';
  if(!['Grant','Revoke'].includes(permission)||permission==='Grant'&&(!/^\d{1,9}$/.test(raw)||Number(raw)>100000000))fail(400,'Enter a valid delegated approval limit.');
  const reason=String(data.get('reason')??'').trim();if(!reason||reason.length>150)fail(400,'Record the verified delegation reference.');
  const changed=await db.query("UPDATE portal.property_access SET can_approve=$3,approval_limit_cents=$4 WHERE account_id=$1 AND property_id=$2 AND role='client'",[target,property,permission==='Grant',permission==='Grant'?Number(raw):0]);
  if(!changed.rowCount)missing();
  await db.query('INSERT INTO foundation.delegation_decisions(actor,target,property_id,authority,limit_cents,evidence) VALUES($1,$2,$3,$4,$5,$6)',[u.id,target,property,permission,permission==='Grant'?Number(raw):0,reason]);
  await audit(db,u.id,'client_delegation_'+permission.toLowerCase(),property);
 } else if(action==='property') {
  await requireScope(db,u,'property',property);
  if(profile==='delegate') await db.query("INSERT INTO portal.property_access(account_id,property_id,role,can_manage) VALUES($1,$2,'client',true) ON CONFLICT DO NOTHING",[target,property]);
  else if(['remove_client','remove_admin'].includes(profile)) {
   await db.query('DELETE FROM portal.property_access WHERE account_id=$1 AND property_id=$2 AND role=$3',[target,property,profile==='remove_client'?'client':'admin']);
   await db.query('UPDATE foundation.staff_invitations SET revoked_at=now() WHERE target=$1 AND property_id=$2 AND used_at IS NULL',[target,property]);
   await db.query('UPDATE portal.invitations SET revoked=true WHERE property_id=$2 AND consumed_by IS NULL AND (issuer=$1 OR email=(SELECT lower(verified_email) FROM portal.accounts WHERE id=$1))',[target,property]);
  } else if(['operations','finance',...(phase2?extendedProfiles:[])].includes(profile)) {
   const id=verifiedId(data.get('nonce'));
   await db.query('UPDATE foundation.staff_invitations SET revoked_at=now() WHERE target=$1 AND property_id=$2 AND used_at IS NULL AND revoked_at IS NULL',[target,property]);
   await db.query("INSERT INTO foundation.staff_invitations(id,token_hash,issuer,target,property_id,profile,expires) VALUES($1,$2,$3,$4,$5,$6,now()+interval '2 days')",[id,digest(invitationCode(u.csrf,id)),u.id,target,property,profile]);
   return {invitation:id};
  } else fail(400,'Unknown assignment.');
 } else missing();
 return '/admin/access';
}
export async function redeemStaff(db,u,code,{phase2=false}={}) {
 if(!u.mfa || !u.verified_email || !/^[\w-]{43}$/.test(code||'')) return false;
 const i=await one(db,`SELECT i.* FROM foundation.staff_invitations i JOIN portal.accounts a ON a.id=i.issuer AND a.enabled
 JOIN foundation.access_scopes s ON s.administrator=i.issuer AND s.property_id=i.property_id
 WHERE i.target=$1 AND i.token_hash=$2 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires>now() FOR UPDATE OF i FOR SHARE OF s,a`,[u.id,digest(code)]);
 if(!i) return false;
 const allowed=['operations','finance',...(phase2?extendedProfiles:[])];if(!allowed.includes(i.profile))return false;
 const grant=staffProfiles[i.profile];
 await db.query(`INSERT INTO portal.property_access(account_id,property_id,role,can_manage,can_schedule,can_finance,can_issue,can_invite,can_sensitive)
 VALUES($1,$2,'admin',$3,$4,$5,$6,$7,$8) ON CONFLICT(account_id,property_id,role) DO UPDATE SET can_manage=excluded.can_manage,
 can_schedule=excluded.can_schedule,can_finance=excluded.can_finance,can_issue=excluded.can_issue,can_invite=excluded.can_invite,can_approve=false,can_sensitive=excluded.can_sensitive,approval_limit_cents=0`,
 [u.id,i.property_id,...grant]);
 await db.query('UPDATE foundation.staff_invitations SET used_at=now() WHERE id=$1',[i.id]);
 await audit(db,u.id,'staff_invitation_accepted',i.id);return true;
}
