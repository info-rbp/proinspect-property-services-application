import test from "node:test";
import assert from "node:assert/strict";
import { createHash,generateKeyPairSync,sign } from "node:crypto";
import { createGoogleServiceVerifier,createQuarantineStorage,createJobProcessor } from "../apps/tenant-portal/integrations.mjs";
const bytes=Buffer.from("synthetic evidence"),sha256=createHash("sha256").update(bytes).digest("hex");
const ref={bucket:"private-evidence-test",object:"tenant-evidence/ticket-a/attachment-a",generation:"123",sha256,size:bytes.length,mime:"application/pdf"};
const response=j=>Response.json(j);
test("Google service verifier checks signature, expiry, audience and exact principal",async()=>{
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"test-key"};
 const now=Date.now(),audience="https://core.example",principal={sub:"1234567",email:"service@example.iam.gserviceaccount.com"};
 const verify=createGoogleServiceVerifier({audience,principals:[principal],clock:()=>now,fetcher:async()=>response({keys:[jwk]})});
 const token=claims=>{const h=Buffer.from(JSON.stringify({alg:"RS256",kid:"test-key"})).toString("base64url"),p=Buffer.from(JSON.stringify({iss:"https://accounts.google.com",aud:audience,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+60,email_verified:true,...principal,...claims})).toString("base64url");return h+"."+p+"."+sign("RSA-SHA256",Buffer.from(h+"."+p),privateKey).toString("base64url")};
 const request=t=>new Request(audience,{headers:{Authorization:"Bearer "+t}});
 assert.equal(await verify(request(token({}))),true);
 assert.equal(await verify(request(token({aud:"https://wrong.example"}))),false);
 assert.equal(await verify(request(token({sub:"other"}))),false);
 assert.equal(await verify(request(token({exp:Math.floor(now/1000)-1}))),false);
 assert.equal(await verify(request(token({}).replace(/\.[^.]+$/,".AAAA"))),false);
});
test("private GCS evidence is generation-bound and digest-verified",async()=>{
 const storage=createQuarantineStorage({bucket:ref.bucket,getAccessToken:async()=>"test",fetcher:async(url,init)=>{
  const u=new URL(url);assert.equal(init.headers.Authorization,"Bearer test");
  if(init.method==="POST"){assert.equal(u.searchParams.get("ifGenerationMatch"),"0");return response({name:ref.object,bucket:ref.bucket,generation:ref.generation,size:String(bytes.length)})}
  assert.equal(u.searchParams.get("generation"),ref.generation);assert.equal(u.searchParams.get("ifGenerationMatch"),ref.generation);return new Response(bytes);
 }});
 const stored=await storage.put({ticketId:"ticket-a",attachmentId:"attachment-a",mime:"application/pdf",bytes});assert.deepEqual(stored,ref);assert.deepEqual(await storage.read(ref),bytes);
 await assert.rejects(storage.read({...ref,sha256:"0".repeat(64)}),/integrity/);
 await assert.rejects(storage.read({...ref,bucket:"other"}),/immutable/);
});
test("scanner verdict and email acknowledgement require provider proof; errors retry and never release",async()=>{
 const calls=[];let jobs=[{id:"scan-a",lease:"lease-a",attempt:1,kind:"scan",attachmentId:"attachment-a",evidence:ref}],verdict="clean";
 const run=createJobProcessor({coreOrigin:"https://core.example",scannerOrigin:"https://scan.example",emailOrigin:"https://mail.example",tenantOrigin:"https://tenant.example",bucket:ref.bucket,serviceTokens:()=>async()=>"test",storage:{read:async()=>bytes},fetcher:async(url,init)=>{
  const u=new URL(url),data=Buffer.isBuffer(init.body)?null:JSON.parse(init.body);calls.push({url:u.pathname,headers:init.headers,data});
  if(u.pathname.endsWith("/lease"))return response({jobs});
  if(u.pathname.endsWith("/complete")||u.pathname.endsWith("/retry"))return response({ok:true});
  if(u.pathname==="/v1/scan")return response({sha256,generation:"123",verdict,scanId:"scan-result"});
  if(u.pathname==="/v1/send"){assert.equal(init.headers["Idempotency-Key"],"tenant-job-email-a");assert.doesNotMatch(data.text,/secret|property address/);return response({accepted:true,messageId:"provider-id"})}
  throw Error("unexpected");
 }});
 assert.equal((await run()).status,"completed");assert.equal(calls.at(-1).data.result.verdict,"clean");
 verdict="infected";assert.equal((await run()).status,"completed");assert.equal(calls.at(-1).data.result.verdict,"infected");
 verdict="unknown";assert.equal((await run()).status,"retry");assert.equal(calls.at(-1).url,"/v1/tenant-jobs/retry");
 jobs=[{id:"email-a",lease:"lease-b",attempt:1,kind:"email",recipientVerified:true,to:"tenant@example.com",event:"staff_reply",ticketId:"ticket-a",secret:"secret property address"}];assert.equal((await run()).status,"completed");assert.equal(calls.at(-1).data.result.providerMessageId,"provider-id");
 jobs[0].recipientVerified=false;jobs[0].attempt=10;assert.equal((await run()).status,"dead_letter");assert.equal(calls.at(-1).data.dead,true);
});
