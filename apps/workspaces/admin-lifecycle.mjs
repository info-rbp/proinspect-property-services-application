import { field } from '../tenant-portal/domain.mjs';
import { one, rows, fail, missing, uuid, audit } from './db.mjs';
import { panel, rowsView, esc, date, form, textField, select, status } from './views.mjs';
import { publishedPolicy } from './admin-governance.mjs';

export const lifecycleEvent=async(db,u,id,event,details={})=>{
 await db.query('INSERT INTO foundation.ticket_events(request_id,actor,event,details) VALUES($1,$2,$3,$4)',[id,u.id,event,JSON.stringify(details)]);
};
export const reportRequired = r => (r.category==='Inspection' && ['Routine inspection','Entry condition report','Final inspection'].includes(r.subtype)) || (r.kind==='service' && /inspection|condition.report/i.test(r.subtype));
export async function checkClosure(db,r){
 const a=await one(db,"SELECT count(*)::int AS n FROM portal.approvals a LEFT JOIN portal.work_orders w ON w.approval_id=a.id WHERE a.request_id=$1 AND (a.status='Pending' OR w.status IN ('Ready','In progress'))",[r.id]);
 if(a.n)fail(409,'Resolve outstanding quotations and work orders before closing this request.');
 if(await one(db,'SELECT id FROM portal.appointments WHERE request_id=$1 AND active AND ends>now()',[r.id]))fail(409,'Complete or cancel the future appointment before closing.');
 if((reportRequired(r)||(await publishedPolicy(db,'workflow',r.category))?.payload.report_required===true)&&!await one(db,'SELECT document_id FROM foundation.outcome_reports WHERE request_id=$1',[r.id]))fail(409,'Issue the required outcome report before resolving or closing this request.');
}
export async function quotationContext(db,r,f){
 const previous=f.get('previous')||null;
 if(previous&&!uuid(previous))fail(400,'Choose a valid previous quotation.');
 const items=await rows(db,'SELECT a.*,w.status AS work_status FROM portal.approvals a LEFT JOIN portal.work_orders w ON w.approval_id=a.id WHERE a.request_id=$1',[r.id]);
 if(items.some(a=>a.status==='Pending'||['Ready','In progress'].includes(a.work_status)))fail(409,'Withdraw the pending quotation or resolve the active work order before issuing another.');
 if(previous){
  const a=items.find(x=>x.id===previous);
  if(!a||!(['Declined','Withdrawn'].includes(a.status)||a.work_status==='Cancelled'))missing();
  if(await one(db,'SELECT approval_id FROM foundation.quotation_revisions WHERE previous_id=$1',[previous]))fail(409,'This quotation already has a revision.');
  return {previous,reason:field(f.get('reason'),'Revision reason',1000)};
 }
 if(items.length)fail(409,'Select the declined, withdrawn or cancelled quotation to revise.');
 return null;
}
export async function withdrawQuote(db,u,r,f){
 if(!uuid(f.get('approval')))missing();
 const reason=field(f.get('reason'),'Withdrawal reason',1000);
 const a=await one(db,"UPDATE portal.approvals SET status='Withdrawn',decision_note=$3 WHERE id=$1 AND request_id=$2 AND status='Pending' RETURNING recipient",[f.get('approval'),r.id,reason]);
 if(!a)fail(409,'Only a pending quotation can be withdrawn.');
 await db.query("INSERT INTO portal.outbox(request_id,kind,event,recipient) VALUES($1,'email','status_changed',$2)",[r.id,a.recipient]);
 await lifecycleEvent(db,u,r.id,'quotation_withdrawn',{approval:f.get('approval'),reason});
}
export async function noticePanel(db,ctx,home){
 if(!home.can_manage)return '';
 const records=await rows(db,'SELECT n.id,n.title,n.issued_at,t.label,w.notice_id AS withdrawn,w.replacement_id FROM portal.notices n JOIN portal.tenancies t ON t.id=n.tenancy_id LEFT JOIN foundation.notice_withdrawals w ON w.notice_id=n.id WHERE t.property_id=$1 ORDER BY n.issued_at DESC LIMIT 100',[home.id]);
 return panel('Notice history',rowsView(records,'No issued notices.',n=>'<div><strong>'+esc(n.title)+'</strong><small>'+esc(n.label+' · '+date(n.issued_at))+'</small>'+status(n.withdrawn?'Withdrawn':'Issued')+
 (n.withdrawn?'':form(ctx.user,'/admin/properties/'+home.id+'/notice-change',
 select('mode','Notice action',['Withdraw','Reissue'])+textField('reason','Reason',{max:1000})+
 textField('title','Replacement title (reissue only)',{required:false})+textField('body','Replacement notice (reissue only)',{type:'textarea',required:false,max:2000}),
 'Apply notice change',{fields:{notice:n.id}}))+'</div>'));
}
export async function changeNotice(db,u,property,f){
 if(!u.mfa||!await one(db,"SELECT account_id FROM portal.property_access WHERE property_id=$1 AND account_id=$2 AND role='admin' AND can_manage FOR SHARE",[property,u.id]))missing();
 if(!uuid(f.get('notice')))missing();
 const n=await one(db,'SELECT n.* FROM portal.notices n JOIN portal.tenancies t ON t.id=n.tenancy_id WHERE n.id=$1 AND t.property_id=$2 FOR UPDATE OF n',[f.get('notice'),property]);
 if(!n)missing();
 if(await one(db,'SELECT notice_id FROM foundation.notice_withdrawals WHERE notice_id=$1',[n.id]))fail(409,'This notice has already been withdrawn.');
 const reason=field(f.get('reason'),'Reason',1000);
 let replacement=null;
 if(f.get('mode')==='Reissue'){
  if(!await one(db,'SELECT id FROM portal.tenancies WHERE id=$1 AND active AND (starts IS NULL OR starts<=CURRENT_DATE) AND (ends IS NULL OR ends>=CURRENT_DATE) FOR SHARE',[n.tenancy_id]))fail(409,'This tenancy is not current.');
  replacement=await one(db,'INSERT INTO portal.notices(tenancy_id,issued_by,title,body) VALUES($1,$2,$3,$4) RETURNING id',[n.tenancy_id,u.id,field(f.get('title'),'Replacement title',150),field(f.get('body'),'Replacement notice',2000)]);
 }else if(f.get('mode')!=='Withdraw')fail(400,'Choose a valid notice action.');
 await db.query('INSERT INTO foundation.notice_withdrawals(notice_id,actor,reason,replacement_id) VALUES($1,$2,$3,$4)',[n.id,u.id,reason,replacement?.id??null]);
 await db.query("INSERT INTO portal.outbox(kind,event,recipient) SELECT 'email','property_notice',account_id FROM portal.tenancy_members WHERE tenancy_id=$1 AND active",[n.tenancy_id]);
 await audit(db,u.id,replacement?'tenancy_notice_reissued':'tenancy_notice_withdrawn',n.id);
 return '/admin/properties/'+property;
}
