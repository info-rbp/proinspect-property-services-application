import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readConfig} from '../server/config.mjs';
import {createOnboardingServer} from '../server/index.mjs';
import {SECTORS,VERSION} from '../public/workflows.mjs';
const hosted={APP_ENV:'staging',APP_ORIGIN:'https://onboarding-staging.example.com',BUILD_SHA:'a'.repeat(40),MARKETING_ORIGIN:'https://marketing-staging.example.com',PLATFORM_ORIGIN:'https://platform-staging.example.com'};
test('staging configuration fails closed; synthetic lab cannot run hosted',()=>{
 for(const overrides of [{APP_ENV:'production'},{APP_ENV:'local',K_SERVICE:'x'},{APP_ORIGIN:'https://proinspect.systems'},{MARKETING_ORIGIN:hosted.APP_ORIGIN},{PLATFORM_ORIGIN:'https://app.proinspect.systems'},{BUILD_SHA:'development'},{ONBOARDING_TRANSACTIONS_ENABLED:'true'},{APP_ORIGIN:'https://user:pass@example.com'},{PORT:'0'},{ONBOARDING_LAB_ENABLED:'true',ONBOARDING_LAB_DB:':memory:'}])assert.throws(()=>readConfig({...hosted,...overrides}));
 assert.equal(readConfig(hosted).environment,'staging');
 assert.throws(()=>readConfig({APP_ENV:'local',APP_ORIGIN:'https://remote.example.com',ONBOARDING_LAB_ENABLED:'true',ONBOARDING_LAB_DB:':memory:'}));
 assert.throws(()=>readConfig({APP_ENV:'local',ONBOARDING_LAB_ENABLED:'true',ONBOARDING_LAB_DB:'relative.db'}));
});
test('real hosted-preview HTTP exposes enhanced journeys and denies transactional/admin access',async t=>{
 const config=readConfig(hosted),server=createOnboardingServer(config);server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port;
 const r=await fetch(base);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.match(r.headers.get('content-security-policy'),/form-action 'none'/);
 const page=await r.text();for(const id of SECTORS){assert.ok(page.includes('href="/'+id+'"'));const s=await fetch(base+'/'+id);assert.equal(s.status,200);assert.match(await s.text(),/id="wizard"/);}
 assert.ok(page.includes('https://marketing-staging.example.com/contact'));assert.ok(page.includes('https://platform-staging.example.com/signin'));
 const health=await fetch(base+'/api/health');assert.deepEqual(await health.json(),{ok:true,application:'onboarding',environment:'staging',source:'a'.repeat(40),flowVersion:VERSION,transactionsEnabled:false,syntheticLab:false});
 assert.equal((await fetch(base+'/api/health',{method:'POST'})).status,405);
 assert.equal((await fetch(base+'/api/v1/applications',{method:'POST',body:'{}'})).status,405);
 for(const path of ['/api/v1/session','/admin','/lab','/applications','/server/config.mjs','/__proto__'])assert.equal((await fetch(base+path)).status,404,path);
 for(const asset of ['wizard.mjs','workflows.mjs','client.mjs','workspace.mjs','onboarding.css'])assert.equal((await fetch(base+'/assets/'+asset)).status,200,asset);
 assert.equal((await fetch(base+'/invitation')).status,200);
 const head=await fetch(base+'/residential',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
});
