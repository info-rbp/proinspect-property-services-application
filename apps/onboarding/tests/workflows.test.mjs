import test from 'node:test';
import assert from 'node:assert/strict';
import {SECTORS,stepsFor,intentsFor,validateStep,mergeStep,validateApplication,summaryFor} from '../public/workflows.mjs';
test('versioned roles, conditional registration, organisation and service gates',()=>{
 assert.equal(SECTORS.length,6);
 assert.deepEqual(Object.keys(intentsFor('residential','manager')),['agency']);
 assert.ok(!Object.hasOwn(intentsFor('subscriptions','owner'),'add'));
 assert.ok(!stepsFor('residential',{role:'owner',intent:'register'}).some(s=>['services','scheduling','documents','agreement'].includes(s.id)));
 assert.ok(!stepsFor('residential',{role:'manager',intent:'agency'}).some(s=>s.id==='asset'));
 assert.ok(stepsFor('residential',{role:'owner',intent:'inspection'}).some(s=>s.id==='scheduling'));
 for(const sector of SECTORS){const steps=stepsFor(sector,{role:'owner'},true);const ids=steps.flatMap(s=>s.fields.map(f=>f.id));assert.equal(ids.length,new Set(ids).size);assert.equal(steps.at(-1).id,'review');}
});
test('server rules reject invalid combinations and hidden fields',()=>{
 const a={role:'owner',intent:'inspection',propertyType:'house',occupancy:'vacant'};
 const invalid=validateStep('residential','configuration',a,{bedrooms:2,bathrooms:1,ensuites:2,toilets:1,parking:1,furnishing:'unfurnished',propertyCount:1});
 assert.ok(invalid.errors.ensuites);
 assert.ok(validateStep('residential','intent',{role:'manager'},{intent:'inspection'}).errors.intent);
 assert.ok(validateStep('residential','identity',a,{role:'owner',admin:true}).errors.admin);
 const next=mergeStep('residential','intent',{...a,services:['routine-inspection']},{intent:'register'});assert.deepEqual(next,{role:'owner',intent:'register'});
 assert.ok(Object.keys(validateApplication('residential',next)).length);
 assert.ok(!summaryFor('residential',{...a,intent:'register',services:['routine-inspection']}).some(x=>x.label==='Requirements'));
 assert.ok(!stepsFor('construction',{role:'owner'},false).flatMap(s=>s.fields).some(f=>f.private));
});
