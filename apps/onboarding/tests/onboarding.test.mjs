import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readConfig} from '../server/config.mjs';
import {createOnboardingServer} from '../server/index.mjs';
import {SECTORS,getFlow,stepsFor,summaryFor,fieldValue} from '../public/flows.mjs';
const hosted={APP_ENV:'staging',APP_ORIGIN:'https://onboarding-staging.example.com',BUILD_SHA:'a'.repeat(40),MARKETING_ORIGIN:'https://marketing-staging.example.com',PLATFORM_ORIGIN:'https://platform-staging.example.com'};
test('staging configuration fails closed',()=>{
 for(const overrides of [{APP_ENV:'production'},{APP_ENV:'local',K_SERVICE:'x'},{APP_ORIGIN:'https://proinspect.systems'},{MARKETING_ORIGIN:hosted.APP_ORIGIN},{PLATFORM_ORIGIN:'https://app.proinspect.systems'},{BUILD_SHA:'development'},{ONBOARDING_TRANSACTIONS_ENABLED:'true'},{APP_ORIGIN:'https://user:pass@example.com'},{PORT:'0'}])assert.throws(()=>readConfig({...hosted,...overrides}));
 assert.equal(readConfig(hosted).environment,'staging');
});
test('six versioned journeys have unique step and field identifiers and conditional occupant route',()=>{
 assert.equal(SECTORS.length,6);assert.equal(getFlow('__proto__'),null);
 for(const id of SECTORS){const steps=stepsFor(id),ids=steps.map(s=>s.id),fields=steps.flatMap(s=>s.fields.map(f=>f.id));assert.equal(new Set(ids).size,ids.length);assert.equal(new Set(fields).size,fields.length);assert.equal(ids[0],'intent');assert.equal(ids.at(-1),'review');assert.deepEqual(stepsFor(id,{relationship:'Invited occupant'}).map(s=>s.id),['intent','identity','invitation','review']);}
 assert.ok(!stepsFor('residential',{intent:'Register a property'}).some(s=>s.id==='scheduling'));
 assert.ok(!summaryFor('residential',{relationship:'Invited occupant',bedrooms:3}).some(s=>s.label==='Bedrooms'));
 assert.equal(fieldValue({type:'number',min:0,max:20},NaN),null);assert.equal(fieldValue({type:'choice',options:['one']},'<script>'),null);
});
test('real HTTP service exposes six pages, restricted assets, health and no mutations',async t=>{
 const config=readConfig(hosted),server=createOnboardingServer(config);server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port;
 const r=await fetch(base);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.match(r.headers.get('content-security-policy'),/form-action 'none'/);
 const page=await r.text();for(const id of SECTORS){assert.ok(page.includes('href="/'+id+'"'));const s=await fetch(base+'/'+id);assert.equal(s.status,200);assert.match(await s.text(),/id="wizard"/);}
 assert.ok(page.includes('https://marketing-staging.example.com/contact'));assert.ok(page.includes('https://platform-staging.example.com/signin'));
 const health=await fetch(base+'/api/health');assert.deepEqual(await health.json(),{ok:true,application:'onboarding',environment:'staging',source:'a'.repeat(40),flowVersion:'1.0.0',transactionsEnabled:false});
 assert.equal((await fetch(base+'/api/health',{method:'POST'})).status,405);
 assert.equal((await fetch(base+'/api/applications',{method:'POST',body:'{}'})).status,405);
 assert.equal((await fetch(base+'/api/session')).status,404);
 assert.equal((await fetch(base+'/assets/wizard.mjs')).status,200);
 assert.equal((await fetch(base+'/assets/flows.mjs')).status,200);
 assert.equal((await fetch(base+'/assets/onboarding.css')).status,200);
 assert.equal((await fetch(base+'/server/config.mjs')).status,404);
 assert.equal((await fetch(base+'/__proto__')).status,404);
 const head=await fetch(base+'/residential',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
});
