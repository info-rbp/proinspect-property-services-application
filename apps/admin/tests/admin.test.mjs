import test from 'node:test';
import assert from 'node:assert/strict';
import {readConfig} from '../server/config.mjs';
import {createAdminServer} from '../server/index.mjs';
import {createDemo,apply,metrics,listTickets,publicThread,visibleModules} from '../public/model.mjs';
test('role boundaries, ticket queries and note visibility',()=>{
 let s=createDemo();assert.equal(metrics(s).open,5);assert.equal(listTickets(s,{queue:'urgent'}).length,1);assert.equal(listTickets(s,{property:'P-A'}).length,3);
 assert.deepEqual(visibleModules('unknown'),[]);assert.equal(apply(s,'support',{type:'draftWork',id:'PI-1042'}).ok,false);
 const r=apply(s,'support',{type:'message',id:'PI-1042',kind:'note',body:'Sample note'});assert.ok(r.ok);assert.equal(publicThread(r.state.tickets[0]).length,1);assert.equal(s.revision,0);assert.equal(r.state.revision,1);
});
test('controlled lifecycle: draft, approval, scheduling, delivery, QA, issue and close',()=>{
 let s=createDemo();const run=(role,c)=>{const r=apply(s,role,c);if(r.ok)s=r.state;return r};const ok=(role,c)=>{const r=run(role,c);assert.ok(r.ok,r.message);return r.target};const deny=(role,c)=>assert.equal(run(role,c).ok,false);
 const id=ok('manager',{type:'draftWork',id:'PI-1042'});
 deny('manager',{type:'draftWork',id:'PI-1042'});
 deny('delivery',{type:'schedule',id,team:'Maintenance services',slot:'2026-12-04T11:00',access:true});
 ok('manager',{type:'reviewWork',id,scope:true,authority:true});
 deny('finance',{type:'decision',id:'AP-018',outcome:'approve',authority:false,evidence:true,reference:'DEMO'});
 ok('finance',{type:'decision',id:'AP-018',outcome:'approve',authority:true,evidence:true,reference:'DEMO'});
 deny('delivery',{type:'schedule',id,team:'Inspection services',slot:'2026-12-04T09:30',access:true});
 deny('delivery',{type:'schedule',id,team:'Maintenance services',slot:'2026-02-30T11:00',access:true});
 ok('delivery',{type:'schedule',id,team:'Maintenance services',slot:'2026-12-04T11:00',access:true});
 deny('manager',{type:'ticketUpdate',id:'PI-1042',status:'Resolved',team:'Maintenance services',priority:'Routine'});
 ok('delivery',{type:'workProgress',id,status:'In progress'});ok('delivery',{type:'workProgress',id,status:'Completed · demo'});
 const r=s.reports.find(x=>x.work===id).id;
 deny('qa',{type:'issue',id:r,grant:true,version:true});
 ok('qa',{type:'qa',id:r,checks:[true,true,true]});ok('qa',{type:'issue',id:r,grant:true,version:true});
 ok('manager',{type:'ticketUpdate',id:'PI-1042',status:'Resolved',team:'Maintenance services',priority:'Routine'});
 ok('manager',{type:'ticketUpdate',id:'PI-1042',status:'Closed',team:'Maintenance services',priority:'Routine'});
 assert.equal(s.audit.length,s.revision);
});
test('onboarding checklist, finance evidence, configuration and unknown commands',()=>{
 const s=createDemo();
 assert.equal(apply(s,'verification',{type:'onboard',id:'ONB-021',checks:[true,false,true],outcome:'review',reference:'DEMO'}).ok,false);
 assert.ok(apply(s,'verification',{type:'onboard',id:'ONB-021',checks:[true,true,true],outcome:'review',reference:'DEMO'}).ok);
 assert.equal(apply(s,'finance',{type:'reconcile',id:'INV-DEMO-01',reference:'DEMO',evidence:false}).ok,false);
 assert.ok(apply(s,'finance',{type:'reconcile',id:'INV-DEMO-01',reference:'DEMO',evidence:true}).ok);
 assert.equal(apply(s,'support',{type:'settings',routing:'Manual allocation',hours:8}).ok,false);
 assert.ok(apply(s,'administrator',{type:'settings',routing:'Draft team routing',hours:8}).ok);
 assert.equal(apply(s,'manager',{type:'unknown'}).ok,false);
});
test('configuration denies production and hosted local mode',()=>{
 assert.throws(()=>readConfig({APP_ENV:'production'}));
 assert.throws(()=>readConfig({APP_ENV:'local',K_SERVICE:'x'}));
 assert.throws(()=>readConfig({APP_ENV:'staging',BUILD_SHA:'a'.repeat(40)}));
 assert.throws(()=>readConfig({APP_ENV:'local',ADMIN_TRANSACTIONS_ENABLED:'true'}));
 assert.equal(readConfig({APP_ENV:'staging',BUILD_SHA:'a'.repeat(40),ADMIN_PRIVATE_PREVIEW:'true'}).source,'a'.repeat(40));
});
test('HTTP routes, no writes, CSP, noindex and health',async t=>{
 const server=createAdminServer(readConfig({APP_ENV:'local'}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 const page=await fetch(origin);assert.equal(page.status,200);assert.match(await page.text(),/Admin Operations/);assert.match(page.headers.get('content-security-policy'),/connect-src 'none'/);assert.equal(page.headers.get('x-robots-tag'),'noindex, nofollow');
 for(const p of ['/assets/app.mjs','/assets/model.mjs','/assets/admin.css']){const res=await fetch(origin+p);assert.equal(res.status,200);assert.ok((await res.text()).length>100)}
 assert.equal((await fetch(origin+'/api/requests',{method:'POST'})).status,405);
 assert.equal((await fetch(origin+'/api/requests')).status,404);
 assert.equal((await fetch(origin,{method:'HEAD'})).headers.get('cache-control'),'private, no-store');
 const health=await(await fetch(origin+'/api/health')).json();assert.equal(health.transactionsEnabled,false);assert.equal(health.productionReady,false);
});
