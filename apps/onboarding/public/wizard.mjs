import {getFlow,stepsFor,summaryFor,validateStep,validateApplication,mergeStep,SERVICE_INTERESTS} from './workflows.mjs';
import {el,button,link,alertBox,api} from './client.mjs';
const mount=document.getElementById('wizard'),sector=mount?.dataset.sector;
if(mount&&getFlow(sector))init().catch(e=>{mount.replaceChildren();alertBox(mount).show(e.message);});
async function init(){
 const mode=mount.dataset.mode,operational=mode==='edit',appId=mount.dataset.application;
 const interest=mount.dataset.interest??'';
 const unified=mount.dataset.workspace==='true', prefix=unified?'/onboarding':'';
 const fieldLabel=value=>unified?value.replace(/synthetic |sample /gi,'').replace(/^./,s=>s.toUpperCase()):value;
 if(mode==='create'){
  const panel=el('section',null,'panel'),err=alertBox(panel),key=crypto.randomUUID();
  panel.append(el('h2','Start a synthetic application'),el('p','Your draft is saved to the local test database. No production customer record is created.'));
  if(interest&&Object.hasOwn(SERVICE_INTERESTS[sector],interest))panel.append(el('p','Selected service interest: '+SERVICE_INTERESTS[sector][interest]));
  const start=button('Create draft',async()=>{start.disabled=true;try{const app=await api('/applications',{method:'POST',body:{sector},key});location.assign(prefix+'/applications/'+app.id+'/edit'+(interest?'?service='+encodeURIComponent(interest):''));}catch(e){err.show(e.message);start.disabled=false;}});
  panel.append(start,link('My applications',prefix+'/applications'));mount.append(panel);return;
 }
 let app=operational?await api('/applications/'+appId):null,answers=app?{...app.answers}:{},current='identity',dirty=false,busy=false;
 const assets=operational?(await api('/assets')).assets:[];
 const session=operational?(await api('/session')).actor:null;
 const initialSteps=stepsFor(sector,answers,operational,assets);
 if(operational){const errors=validateApplication(sector,answers,true,assets);current=initialSteps.find(s=>errors[s.id])?.id??'review';}
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
 const getStages=(a=answers)=>stepsFor(sector,a,operational,assets);
 function render(focus=false,temporary={}){
  const view={...answers,...temporary};
  const fixture=assets.find(a=>a.id===view.assetRef);
  if(fixture&&view.assetSource==='existing')for(const [k,v] of Object.entries(fixture.profile))if(view[k]===undefined||view[k]===null)view[k]=v;
  if(operational&&view.role==='existing'&&session){if(!view.customerName)view.customerName=session.label;if(!view.contactEmail)view.contactEmail=unified?(session.email??''):session.id+'@example.test';}
  const stages=getStages(view);
  let index=stages.findIndex(s=>s.id===current);if(index<0){index=0;current=stages[0].id;}
  const stage=stages[index];mount.replaceChildren();
  const progress=el('div',null,'progress-panel');progress.append(el('p','Step '+(index+1)+' of '+stages.length,'eyebrow'));
  const bar=el('progress');bar.max=stages.length;bar.value=index+1;bar.setAttribute('aria-label','Onboarding progress');progress.append(bar);mount.append(progress);
  const layout=el('div',null,'layout'),aside=el('nav',null,'panel journey');aside.setAttribute('aria-label','Journey steps');aside.append(el('h2','Your journey'));
  const list=el('ol');stages.forEach((s,i)=>{const li=el('li'),b=button(s.title,()=>navigate(s.id),true);b.className='stage-button';b.disabled=i>index;if(i===index)b.setAttribute('aria-current','step');li.append(b);list.append(li);});aside.append(list);
  const panel=el('section',null,'panel'),title=el('h2',stage.title);title.tabIndex=-1;panel.append(title,el('p',unified?stage.description.replace(' In the local lab use synthetic details only.','').replace(/synthetic /gi,''):stage.description,'muted'));
  const errors=alertBox(panel),form=el('form'),readers={};
  for(const f of stage.fields){
   const wrapper=el('div',null,'field');let value=view[f.id];
   if(f.id==='intent'&&value==null&&interest&&sector==='residential')value='inspection';
   if(f.id==='services'&&value==null&&interest&&Object.hasOwn(SERVICE_INTERESTS[sector],interest))value=[interest];
   if(f.type==='records'){
    const group=el('fieldset',null,'check-group');group.append(el('legend',f.label+(f.required?' *':' (optional)')));
    const rows=el('div',null,'repeatable-records');group.append(rows);let readersList=[],serial=0;
    const blank=()=>Object.fromEntries(f.recordFields.map(r=>[r.id,null]));
    const readRows=()=>readersList.map(r=>r());
    const initial=Array.isArray(value)?value.slice(0,f.maxRecords):[];while(initial.length<f.minRecords)initial.push(blank());
    function draw(values){
     rows.replaceChildren();readersList=[];
     for(const [i,record] of values.entries()){
      const row=el('fieldset',null,'record-entry');row.append(el('legend','Record '+(i+1)));const rr={},sid=serial++;
      for(const rf of f.recordFields){
       const l=el('label',fieldLabel(rf.label)+(rf.required?' *':' (optional)')),input=el(rf.type==='choice'?'select':'input');input.id='record-'+f.id+'-'+sid+'-'+rf.id;l.htmlFor=input.id;input.required=rf.required;
       if(rf.type==='choice'){const empty=el('option','Select an option');empty.value='';input.append(empty);for(const o of rf.options){const opt=el('option',fieldLabel(o.label));opt.value=o.value;input.append(opt);}}
       else if(rf.type==='number'){input.type='number';input.min=String(rf.min);input.max=String(rf.max);input.step='1';}else{input.type='text';input.maxLength=rf.max;input.autocomplete='off';}
       if(record?.[rf.id]!==undefined&&record[rf.id]!==null)input.value=String(record[rf.id]);
       rr[rf.id]=()=>rf.type==='number'?(input.value===''?null:input.valueAsNumber):input.value||null;const cell=el('div',null,'field');cell.append(l,input);row.append(cell);
      }
      if(values.length>f.minRecords)row.append(button('Remove record '+(i+1),()=>{const next=readRows();next.splice(i,1);dirty=true;draw(next);},true));
      readersList.push(()=>Object.fromEntries(Object.entries(rr).map(([k,r])=>[k,r()])));rows.append(row);
     }
     add.disabled=values.length>=f.maxRecords;
    }
    const add=button('Add '+f.label.toLowerCase().replace(/records$/,'record'),()=>{const next=readRows();if(next.length<f.maxRecords){next.push(blank());dirty=true;draw(next);}},true);group.append(add);draw(initial);readers[f.id]=readRows;wrapper.append(group);
   }else if(f.type==='multi'){
    const group=el('fieldset',null,'check-group');group.append(el('legend',f.label+(f.required?' *':' (optional)')));
    const boxes=[];for(const o of f.options){const lab=el('label',null,'check-option'),inp=el('input');inp.type='checkbox';inp.name=f.id;inp.value=o.value;inp.checked=Array.isArray(value)&&value.includes(o.value);lab.append(inp,el('span',o.label));group.append(lab);boxes.push(inp);}
    readers[f.id]=()=>boxes.filter(b=>b.checked).map(b=>b.value);wrapper.append(group);
   }else{
    const label=el('label',fieldLabel(f.label)+(f.required?' *':' (optional)'));label.htmlFor='field-'+f.id;
    const input=el(f.type==='choice'?'select':f.type==='textarea'?'textarea':'input');input.id=label.htmlFor;input.name=f.id;input.required=f.required;
    if(f.type==='choice'){const blank=el('option','Select an option');blank.value='';input.append(blank);const options=f.id==='assetRef'?f.options.filter(o=>assets.some(a=>a.id===o.value)):f.options;for(const o of options){const opt=el('option',fieldLabel(o.label));opt.value=o.value;input.append(opt);}}
    else if(f.type==='number'){input.type='number';input.min=String(f.min);input.max=String(f.max);input.step='1';input.inputMode='numeric';}
    else if(f.type==='date')input.type='date';
    else{if(f.type!=='textarea')input.type=f.format==='email'?'email':'text';input.maxLength=f.max;input.autocomplete='off';}
    if(value!==undefined&&value!==null)input.value=String(value);
    readers[f.id]=()=>f.type==='number'?(input.value===''?null:input.valueAsNumber):input.value||null;
    wrapper.append(label,input);
    if(['assetSource','assetRef','sector'].includes(f.id)){input.addEventListener('change',()=>{dirty=true;const changed=read();if(f.id==='sector')changed.assetRef=null;render(false,changed);});}
   }
   form.append(wrapper);
  }
  function read(){return Object.fromEntries(Object.entries(readers).map(([k,get])=>[k,get()]));}
  form.addEventListener('input',()=>{dirty=true;});form.addEventListener('change',()=>{dirty=true;});
  function showValidation(messages){const labels=new Map(stage.fields.map(f=>[f.id,f.label]));errors.show(Object.entries(messages).map(([k,v])=>(labels.get(k)??k)+': '+(typeof v==='object'?'Complete this section':v)).join(' · '));}
  async function save(partial=false){
   if(stage.id==='review')return true;
   const values=read();const result=validateStep(sector,stage.id,answers,values,operational,partial,assets);
   if(Object.keys(result.errors).length){showValidation(result.errors);return false;}
   if(operational){app=await api('/applications/'+appId+'/steps/'+stage.id,{method:'PATCH',body:{revision:app.revision,values,partial}});answers={...app.answers};}
   else answers=mergeStep(sector,stage.id,answers,result.values,false);
   dirty=false;return true;
  }
  async function run(fn){if(busy)return;busy=true;const buttons=[...mount.querySelectorAll('button')];const previous=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){errors.show(e.message+(e.code==='STALE_REVISION'?' Reload to recover your saved draft.':''));}finally{busy=false;buttons.forEach((b,i)=>{if(b.isConnected)b.disabled=previous[i];});}}
  function navigate(target){run(async()=>{if(dirty&&!await save(true))return;current=target;render(true);});}
  if(stage.id==='review'){
   const summary=summaryFor(sector,answers,operational,assets);
   for(const s of stages.filter(s=>s.id!=='review')){
    const section=el('section',null,'review-section'),head=el('div',null,'section-head');head.append(el('h3',s.title),button('Edit',()=>navigate(s.id),true));section.append(head);
    const dl=el('dl',null,'summary');for(const r of summary.filter(r=>r.step===s.id))dl.append(el('dt',fieldLabel(r.label)),el('dd',r.value));section.append(dl);panel.append(section);
   }
   const incomplete=validateApplication(sector,answers,operational,assets);
   if(Object.keys(incomplete).length)panel.append(el('p','Incomplete sections must be completed before submission.','notice'));
   panel.append(el('p',unified?'Submit these requirements to ProInspect for review.':operational?'Submit a synthetic application for staff review. No live customer, reservation or payment record will be created.':'Not submitted. Your choices exist only in this browser tab and will be cleared on reload.','notice'));
  }
  const controls=el('div',null,'actions');
  if(index>0)controls.append(button('Back',()=>navigate(stages[index-1].id),true));
  else controls.append(link('Back to solutions',prefix||'/'));
  if(operational)controls.append(button('Save and exit',()=>run(async()=>{if(!await save(true))return;location.assign(prefix+'/applications/'+appId);}),true));
  if(stage.id!=='review'){
   const next=el('button','Continue →','button');next.type='submit';
   form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{if(!await save(false))return;const revised=getStages(),pos=revised.findIndex(s=>s.id===current);current=revised[pos+1]?.id??'review';render(true);});});controls.append(next);
  }else if(operational){
   controls.append(button(unified?'Submit application':'Submit synthetic application',()=>run(async()=>{const incomplete=validateApplication(sector,answers,true,assets);if(Object.keys(incomplete).length){errors.show('Complete all applicable sections');return;}app=await api('/applications/'+appId+'/commands/submit',{method:'POST',body:{revision:app.revision}});dirty=false;location.assign(prefix+'/applications/'+appId); })));
  }else controls.append(button('Start over',()=>{answers={};current='identity';dirty=false;render(true);},true));
  form.append(controls);panel.append(form);
  const help=el('aside',null,'panel help');help.append(el('h2','Your selection'),el('p',getFlow(sector).title),el('p',getFlow(sector).release.replaceAll('-',' '),'availability'),el('p',operational?'Application '+app.id.slice(0,8)+' · Revision '+app.revision+(unified?'':'. Only synthetic data is accepted.'):'No purchase, eligibility, property ownership or activation is implied.','muted'));
  layout.append(aside,panel,help);mount.append(layout);if(focus)title.focus();
 }
 render();
}
