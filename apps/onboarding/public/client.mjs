export const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n;};
export function link(text,href,secondary=true){const a=el('a',text,'button'+(secondary?' secondary':''));a.href=href;return a;}
export function button(text,fn,secondary=false){const b=el('button',text,'button'+(secondary?' secondary':''));b.type='button';b.addEventListener('click',fn);return b;}
export function alertBox(parent){const box=el('div',null,'form-message');box.setAttribute('role','alert');box.hidden=true;parent.append(box);return {show(message){box.textContent=message;box.hidden=false;box.tabIndex=-1;box.focus();},clear(){box.textContent='';box.hidden=true;}};}
const pendingKeys=new Map();
export async function api(path,{method='GET',body,key}={}){
 const fingerprint=method+' '+path+' '+JSON.stringify(body??{});
 const retryKey=method==='GET'?undefined:key??pendingKeys.get(fingerprint)??crypto.randomUUID();
 if(method!=='GET')pendingKeys.set(fingerprint,retryKey);
 const unified=document.querySelector('meta[name="workspace-csrf"]');
 const base=unified?'/onboarding/api':'/api/v1';
 const response=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',headers:method==='GET'?{Accept:'application/json'}:{Accept:'application/json','Content-Type':'application/json','Idempotency-Key':retryKey,...(unified?{'X-CSRF-Token':unified.content}:{})},body:method==='GET'?undefined:JSON.stringify(body??{})});
 let data;try{data=await response.json();}catch{throw Error('Service unavailable. Reload to check whether the previous request completed.');}
 if(!response.ok){if(response.status<500)pendingKeys.delete(fingerprint);throw Object.assign(Error(data.error?.message??'Request failed'),{code:data.error?.code,details:data.error?.details,status:response.status});}
 pendingKeys.delete(fingerprint);return data;
}
export function inputField(parent,labelText,id,type='text',required=true){
 const wrapper=el('div',null,'field'),label=el('label',labelText);label.htmlFor=id;
 const input=el(type==='textarea'?'textarea':'input');input.id=id;input.name=id;if(type!=='textarea')input.type=type;input.required=required;wrapper.append(label,input);parent.append(wrapper);return input;
}
export const titleCase=s=>String(s??'').replaceAll('_',' ').replaceAll('-',' ').replace(/^./,x=>x.toUpperCase());
