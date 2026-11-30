import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../apps/tenant-portal/store.mjs";
import { createCoreClient,makeCoreGateway,strictOrigin } from "../apps/tenant-portal/core-client.mjs";
import { makeHandler } from "../apps/tenant-portal/app.mjs";
test("private API uses independently verified session, role, scope and CSRF",async()=>{
 const store=openStore();store.seed();
 try{
  assert.throws(()=>makeCoreGateway(store,{authorizeService:()=>true}),/Synthetic/);
  assert.throws(()=>strictOrigin("http://example.com"),/HTTPS/);
  const gateway=makeCoreGateway(store,{allowSynthetic:true,authorizeService:r=>r.headers.get("authorization")==="Bearer test-service"});
  const client=createCoreClient({coreOrigin:"https://core.example",getServiceToken:async()=>"test-service",fetcher:(url,init)=>gateway(new Request(url,init))});
  const origin="https://tenant.example";
  const handle=(p,method="GET",fields,token)=>makeHandler(client(),origin,{mode:"staging"})(new Request(origin+p,{method,headers:{...(method==="POST"?{origin}:{}),...(token?{cookie:"pi_session="+token}:{})},body:fields?new URLSearchParams(fields):undefined}));
  const invite=store.invite("tenant-a"),login=await handle("/signin","POST",{code:invite});
  assert.equal(login.status,303);assert.match(login.headers.get("set-cookie"),/Secure/);
  const token=login.headers.get("set-cookie").match(/pi_session=([^;]+)/)[1],u=store.auth(token);
  const page=await handle("/","GET",undefined,token);assert.equal(page.status,200);assert.match(await page.text(),/Integration candidate/i);
  const input={csrf:u.csrf,nonce:"core-1",tenancy:"home-a",category:"Maintenance & repairs",subtype:"Plumbing",context:"Kitchen",preference:"Contact me first",subject:"Core ticket",description:"Synthetic",priority:"Routine"};
  const r=await handle("/requests","POST",input,token);assert.equal(r.status,303);
  assert.equal((await handle("/requests","POST",{...input,tenancy:"home-b",nonce:"core-2"},token)).status,404);
  const second=store.redeem(store.invite("tenant-b")).token;
  assert.equal((await handle(r.headers.get("location"),"GET",undefined,second)).status,404);
  const forged=await gateway(new Request("https://core.example/v1/tenant-portal/rpc",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer test-service","X-ProInspect-Session":token},body:JSON.stringify({version:1,operation:"update",args:[r.headers.get("location").split("/").pop(),{status:"Closed"}]})}));assert.equal(forged.status,403);
  const untrusted=await gateway(new Request("https://core.example/v1/tenant-portal/rpc",{method:"POST",body:"{}"}));assert.equal(untrusted.status,403);
 }finally{store.close()}
});
