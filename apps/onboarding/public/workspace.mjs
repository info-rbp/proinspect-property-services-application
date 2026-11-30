import {FLOWS,SECTORS,summaryFor,engagementKind} from './workflows.mjs';
import {el,link,button,alertBox,api,inputField,titleCase} from './client.mjs';
const mount=document.getElementById('workspace');
const editable=new Set(['draft','information_required']),closed=new Set(['activated','discovery_complete','withdrawn','declined','cancelled','expired']);
const page=mount?.dataset.page,id=mount?.dataset.application;
const fmt=c=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(c/100);
if(mount)init().catch(e=>{mount.replaceChildren();alertBox(mount).show(e.message);});
async function init(){
 const session=await api('/session'),actor=session.actor;
 const error=alertBox(mount);
 function busyAction(b,fn){return async()=>{b.disabled=true;error.clear();try{await fn();}catch(e){error.show(e.message);}finally{b.disabled=false;}};}
 if(page==='login'){
  mount.append(el('p','Local fixture sign-in only. Choose a sample identity to test isolation and independent approvals.'));
  const form=el('form',null,'panel'),label=el('label','Sample identity');label.htmlFor='actor';const select=el('select');select.id='actor';
  for(const [value,name] of [['applicant-a','Sample applicant A'],['applicant-b','Sample applicant B'],['reviewer','Sample assessment reviewer'],['approver','Sample independent approver']]){const o=el('option',name);o.value=value;select.append(o);}
  const submit=el('button','Enter local lab','button');submit.type='submit';form.append(label,select,submit);
  form.addEventListener('submit',e=>{e.preventDefault();busyAction(submit,async()=>{const s=await api('/session',{method:'POST',body:{actorId:select.value}});location.assign(s.actor.role==='applicant'?'/applications':'/admin');})();});
  mount.append(form);
  if(actor){const signout=button('Sign out '+actor.label,async()=>{await api('/session',{method:'POST',body:{signout:true}});location.assign('/lab');},true);mount.append(signout);}
  return;
 }
 if(!actor){mount.append(el('p','Select a sample identity before continuing.'),link('Choose sample identity','/lab'));return;}
 mount.append(el('p','Signed in as '+actor.label+' · '+titleCase(actor.role),'eyebrow'));
 if(page==='invitation'){
  if(actor.role!=='applicant'){error.show('An applicant identity is required.');return;}
  const form=el('form',null,'panel');const code=inputField(form,'Synthetic invitation reference','code');code.autocomplete='off';
  form.append(el('p','Fixture: sample-invitation-b is assigned only to sample applicant B. It expires and can be consumed once.','muted'));
  const submit=el('button','Verify sample invitation','button');submit.type='submit';form.append(submit);
  form.addEventListener('submit',e=>{e.preventDefault();busyAction(submit,async()=>{const r=await api('/invitations/accept',{method:'POST',body:{code:code.value}});form.replaceChildren(el('h2','Synthetic invitation verified'),el('p','Receipt '+r.reference),el('p','No actual tenancy grant or external portal access was created.'),link('My applications','/applications'));})();});mount.append(form);return;
 }
 const staff=actor.role!=='applicant';
 if(page==='applications'||page==='admin'){
  const result=await api('/applications'),records=result.applications;
  const grid=el('div',null,'dashboard-metrics');
  for(const [name,n] of [['Total',records.length],['Awaiting assessment',records.filter(a=>['submitted','under_assessment'].includes(a.status)).length],['Information required',records.filter(a=>a.status==='information_required').length],['Completed',records.filter(a=>['activated','discovery_complete'].includes(a.status)).length]]){const c=el('div',null,'panel metric');c.append(el('span',n,'metric-number'),el('span',name));grid.append(c);}
  mount.append(grid);
  if(!staff)mount.append(link('Start a new application','/',false),link('Accept an invitation','/invitation'));
  const filter=el('div',null,'filters'),status=el('select'),sector=el('select'),statusLabel=el('label','Status'),sectorLabel=el('label','Category');status.id='status-filter';sector.id='sector-filter';statusLabel.htmlFor=status.id;sectorLabel.htmlFor=sector.id;
  for(const v of ['all',...new Set(records.map(r=>r.status))]){const o=el('option',v==='all'?'All statuses':titleCase(v));o.value=v;status.append(o);}
  for(const v of ['all',...SECTORS]){const o=el('option',v==='all'?'All categories':FLOWS[v].title);o.value=v;sector.append(o);}
  filter.append(statusLabel,status,sectorLabel,sector);mount.append(filter);
  const queue=el('section',null,'panel');queue.setAttribute('aria-live','polite');mount.append(queue);
  function render(){queue.replaceChildren(el('h2',staff?'Application register':'Saved applications'));const selected=records.filter(r=>(status.value==='all'||r.status===status.value)&&(sector.value==='all'||r.sector===sector.value));
   if(!selected.length){queue.append(el('p','No applications match the selection.','muted'));return;}
   const table=el('table',null,'record-table'),thead=el('thead'),tr=el('tr');for(const h of ['Reference','Category','Status','Updated','Action']){const th=el('th',h);th.scope='col';tr.append(th);}thead.append(tr);table.append(thead);const tbody=el('tbody');
   for(const r of selected){const row=el('tr');for(const v of [r.id.slice(0,8),FLOWS[r.sector].title,titleCase(r.status),new Date(r.updated_at).toLocaleString('en-AU')])row.append(el('td',v));const td=el('td');td.append(link('View', (staff?'/admin/':'/applications/')+r.id));row.append(td);tbody.append(row);}table.append(tbody);const scroll=el('div',null,'table-scroll');scroll.append(table);queue.append(scroll);
  }
  status.addEventListener('change',render);sector.addEventListener('change',render);render();return;
 }
 if(!id)return;
 const app=await api('/applications/'+id),kind=engagementKind(app.sector,app.answers),p=app.proposals[0],status=app.status;
 const detail=el('div',null,'workspace-layout'),main=el('div',null,'workspace-main'),sidebar=el('aside',null,'workspace-side');detail.append(main,sidebar);mount.append(detail);
 function panel(parent,title){const s=el('section',null,'panel');s.append(el('h2',title));parent.append(s);return s;}
 const top=panel(main,'Application '+id.slice(0,8));top.append(el('p',FLOWS[app.sector].title+' · '+titleCase(kind)),el('p',titleCase(status),'state-pill'),el('p','Workflow '+app.workflow_version+' · Revision '+app.revision,'muted'),link(staff?'Back to register':'My applications',staff?'/admin':'/applications'));
 const requirements=panel(main,'Submitted requirements and saved responses'),dl=el('dl',null,'summary');for(const r of summaryFor(app.sector,app.answers,true))dl.append(el('dt',r.label),el('dd',r.value));requirements.append(dl);
 const docs=panel(main,'Evidence register');docs.append(el('p',app.documents.length?'Synthetic evidence references':'No evidence references recorded. Upload and scanner integration is not connected.','muted'));for(const d of app.documents)docs.append(el('p',d.reference+' — '+titleCase(d.status)));
 const info=panel(main,'Information requests');if(!app.informationRequests.length)info.append(el('p','No requests.','muted'));
 for(const r of app.informationRequests){const item=el('div',null,'review-section');item.append(el('h3',r.question),el('p',r.answer?'Response: '+r.answer:'Awaiting customer response'));info.append(item);
  if(!staff&&status==='information_required'&&!r.answer)actionForm(item,'Respond to request','respond',(form)=>{const answer=inputField(form,'Synthetic response','response-'+r.id,'textarea');return ()=>({requestId:r.id,answer:answer.value});});
 }
 const commercial=panel(main,'Proposals and agreements');
 if(!app.proposals.length)commercial.append(el('p','No proposal issued. Free registration does not require one.','muted'));
 for(const proposal of app.proposals){const s=el('section',null,'review-section');s.append(el('h3','Proposal version '+proposal.version+' · '+titleCase(proposal.status)),el('p',proposal.scope),el('p',fmt(proposal.total_cents)+' — synthetic, non-binding'),el('p','Terms '+proposal.terms_version+' · Hash '+proposal.content_hash.slice(0,12),'muted'));commercial.append(s);}
 if(app.receipts.length)commercial.append(el('p','Synthetic acceptance recorded at '+app.receipts[0].accepted_at));
 if(app.payments.length)commercial.append(el('p','Synthetic payment confirmed. No money was collected.'));
 const timeline=panel(sidebar,'Application history');for(const e of app.events)timeline.append(el('p',titleCase(e.kind)+' · '+new Date(e.created_at).toLocaleString('en-AU'),'timeline-entry'));
 if(staff){const reviews=panel(sidebar,'Decision history');for(const r of app.reviews)reviews.append(el('p',titleCase(r.decision)+' · '+r.reason));}
 if(app.links.length){const links=panel(sidebar,'Synthetic activation receipt');for(const r of app.links)links.append(el('p',r.kind+' · '+r.reference));links.append(el('p','No actual Client Portal or Tenant Portal access is granted.','muted'));}
 const actions=panel(main,staff?'Assessment actions':'Next actions');
 function actionForm(parent,title,command,build){
  const form=el('form',null,'action-form');form.append(el('h3',title));const read=build?build(form):()=>({});const submit=el('button',title,'button');submit.type='submit';form.append(submit);
  form.addEventListener('submit',e=>{e.preventDefault();busyAction(submit,async()=>{await api('/applications/'+id+'/commands/'+command,{method:'POST',body:{revision:app.revision,...read()}});location.reload();})();});parent.append(form);
 }
 function check(form,label,id){const wrap=el('label',null,'check-option'),input=el('input');input.type='checkbox';input.id=id;input.required=true;wrap.append(input,el('span',label));form.append(wrap);return input;}
 if(!staff){
  if(editable.has(status))actions.append(link('Continue / edit application','/applications/'+id+'/edit',false));
  if(status==='proposal_issued'&&p?.status==='issued')actionForm(actions,'Acknowledge synthetic proposal','accept-proposal',form=>{const accepted=check(form,'I acknowledge this non-binding synthetic proposal','accept');return ()=>({proposalId:p.id,proposalVersion:p.version,contentHash:p.content_hash,accept:accepted.checked});});
  if(['draft','submitted','under_assessment','information_required','proposal_issued'].includes(status))actionForm(actions,'Withdraw application','withdraw',form=>{check(form,'Confirm withdrawal','withdraw');return ()=>({});});
  if(status==='awaiting_payment')actions.append(el('p','Awaiting synthetic payment verification. No checkout or charge is available.'));
  if(status==='activated')actions.append(el('p','Synthetic engagement activation complete. Authoritative portal handover is not connected.'));
  if(status==='discovery_complete')actions.append(el('p','Discovery complete. The sector remains unavailable for live acquisition.'));
 }else if(!closed.has(status)){
  if(actor.role==='reviewer'){
   if(status==='submitted'&&!app.assignee_id)actionForm(actions,'Claim assessment','claim');
   if(status==='under_assessment'&&app.assignee_id===actor.id){
    actionForm(actions,'Verify assessment','verify',form=>{const authority=check(form,'Synthetic authority evidence verified','authority'),evidence=check(form,'Synthetic supporting evidence reviewed','evidence'),note=inputField(form,'Assessment note','note','textarea');return ()=>({authority:authority.checked,evidence:evidence.checked,note:note.value});});
    actionForm(actions,'Request information','request-information',form=>{const question=inputField(form,'Question for applicant','question','textarea');return ()=>({question:question.value});});
    if(app.authority_verified&&app.evidence_verified&&!['registration','organisation'].includes(kind)){
     actionForm(actions,'Save draft proposal','draft-proposal',form=>{const scope=inputField(form,'Synthetic scope and exclusions','scope','textarea'),amount=inputField(form,'Synthetic total (AUD cents; zero for discovery)','amount','number');amount.min='0';amount.max='100000000';amount.step='1';amount.value='0';return ()=>({scope:scope.value,totalCents:amount.valueAsNumber,paymentRequired:amount.valueAsNumber>0});});
    }
   }
  }else if(actor.role==='approver'){
   if(status==='under_assessment'){
    if(app.authority_verified&&app.evidence_verified&&['registration','organisation'].includes(kind))actionForm(actions,'Approve free registration','approve-registration');
    if(p?.status==='draft'&&app.authority_verified&&app.evidence_verified)actionForm(actions,'Issue independently reviewed proposal','issue-proposal',()=>()=>({proposalId:p.id}));
    actionForm(actions,'Decline application','decline',form=>{const reason=inputField(form,'Reason for decline','reason','textarea');return ()=>({reason:reason.value});});
   }
   if(status==='awaiting_payment'&&p)actionForm(actions,'Record synthetic payment confirmation','record-test-payment',form=>{check(form,'Confirm test-only payment evidence; no charge','payment');return ()=>({proposalId:p.id});});
   if(status==='approved')actionForm(actions,['commercial','co-working','construction','subscriptions'].includes(app.sector)?'Complete discovery':'Activate synthetic engagement','activate',form=>{check(form,'Confirm test-only completion; no live access grant','activate');return ()=>({});});
  }
 }else actions.append(el('p','Application is closed.'));
 if(actions.children.length===1)actions.append(el('p','No action currently available for this account.','muted'));
}
