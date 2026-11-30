// Native form submissions and validation remain available without JavaScript.
const priority=document.getElementById("priority"),kind=document.getElementById("urgentKind"),guidance=document.getElementById("urgent-guidance");
function updateUrgency(){if(!priority||!kind||!guidance)return;if(kind.value!=="Not applicable")priority.value="Urgent";guidance.hidden=priority.value!=="Urgent"}
priority?.addEventListener("change",()=>{if(priority.value==="Routine"&&kind)kind.value="Not applicable";updateUrgency()});
kind?.addEventListener("change",updateUrgency);updateUrgency();
const picker=document.getElementById("category-picker"),form=document.getElementById("request-form");
if(picker&&form){
 const category=picker.querySelector("select"),original=category.value;
 const dirty=()=>[...form.querySelectorAll("input:not([type=hidden]),textarea")].some(n=>n.value.trim());
 picker.addEventListener("submit",e=>{if(dirty()&&!window.confirm("Changing the request type resets entered details. Continue?")){e.preventDefault();category.value=original}});
 category.addEventListener("change",()=>picker.requestSubmit());
}
