import {getFlow,stepsFor,summaryFor,fieldValue} from './flows.mjs';
const mount=document.getElementById('wizard'),id=mount?.dataset.sector;
if(mount&&getFlow(id)){
 const answers=Object.create(null);let current='intent';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn,secondary=false)=>{const b=el('button',text,'button'+(secondary?' secondary':''));b.type='button';b.addEventListener('click',fn);return b;};
 function render(focus=false){
  const stages=stepsFor(id,answers);let index=stages.findIndex(s=>s.id===current);if(index<0){index=0;current=stages[0].id;}
  const stage=stages[index];mount.replaceChildren();
  const progress=el('div',undefined,'progress-panel');progress.append(el('p','Step '+(index+1)+' of '+stages.length,'eyebrow'));
  const bar=el('progress');bar.max=stages.length;bar.value=index+1;bar.setAttribute('aria-label','Onboarding preview progress');progress.append(bar);mount.append(progress);
  const layout=el('div',undefined,'layout'),aside=el('nav',undefined,'panel journey');aside.setAttribute('aria-label','Journey steps');aside.append(el('h2','Your journey'));
  const list=el('ol');stages.forEach((s,i)=>{const li=el('li');const link=button(s.title,()=>{current=s.id;render(true);},true);link.className='stage-button';link.disabled=i>index;if(i===index)link.setAttribute('aria-current','step');li.append(link);list.append(li);});aside.append(list);
  const panel=el('section',undefined,'panel');const title=el('h2',stage.title);title.tabIndex=-1;panel.append(title,el('p',stage.description,'muted'));
  const form=el('form');form.addEventListener('submit',e=>e.preventDefault());
  for(const f of stage.fields){
   const wrapper=el('div',undefined,'field'),label=el('label',f.label);label.htmlFor='field-'+f.id;
   const input=el(f.type==='choice'?'select':'input');input.id=label.htmlFor;input.name=f.id;input.required=true;
   if(f.type==='choice'){const placeholder=el('option','Select an option');placeholder.value='';input.append(placeholder);for(const value of f.options){const option=el('option',value);option.value=value;input.append(option);}}
   else {input.type='number';input.min=String(f.min);input.max=String(f.max);input.step='1';input.inputMode='numeric';}
   if(fieldValue(f,answers[f.id])!==null)input.value=String(answers[f.id]);
   wrapper.append(label,input);form.append(wrapper);
  }
  if(stage.id==='review'){
   const dl=el('dl',undefined,'summary');for(const row of summaryFor(id,answers)){dl.append(el('dt',row.label),el('dd',row.value));}panel.append(dl,el('p','Not submitted. Your choices exist only in this browser tab and will be cleared on reload.','notice'));
  }
  const controls=el('div',undefined,'actions');
  if(index>0)controls.append(button('Back',()=>{current=stages[index-1].id;render(true);},true));
  else {const a=el('a','Back to solutions','button secondary');a.href='/';controls.append(a);}
  if(index<stages.length-1){
   const next=el('button','Continue →','button');next.type='submit';
   form.addEventListener('submit',()=>{
    if(!form.reportValidity())return;
    const changes=Object.create(null);
    for(const f of stage.fields){const input=form.elements.namedItem(f.id),v=f.type==='number'?input.valueAsNumber:input.value;const parsed=fieldValue(f,v);if(parsed===null){input.setCustomValidity('Select or enter a valid value.');input.reportValidity();input.setCustomValidity('');return;}changes[f.id]=parsed;}
    if(stage.id==='intent'&&answers.intent!==changes.intent){for(const key of Object.keys(answers))delete answers[key];}
    if(stage.id==='identity'&&answers.relationship!==changes.relationship){for(const key of Object.keys(answers))if(key!=='intent')delete answers[key];}
    Object.assign(answers,changes);
    const revised=stepsFor(id,answers),pos=revised.findIndex(s=>s.id===current);if(pos<0||pos+1>=revised.length)return;
    // Branch changes clear stale answers; future screens cannot bypass validation.
    current=revised[pos+1].id;render(true);
   });controls.append(next);
  }else{controls.append(button('Start over',()=>{for(const key of Object.keys(answers))delete answers[key];current='intent';render(true);},true));}
  form.append(controls);panel.append(form);
  const help=el('aside',undefined,'panel help');help.append(el('h2','Your selection'),el('p',getFlow(id).title),el('p',getFlow(id).status,'availability'),el('p','The existing platform will handle identity, permissions, approved terms and payment. This preview does not save or send your selections.','muted'));
  layout.append(aside,panel,help);mount.append(layout);if(focus)title.focus();
 }
 render();
}
