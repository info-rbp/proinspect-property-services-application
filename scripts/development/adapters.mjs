// Development-only adapters. No network transport, credentials or live providers.
import {createHash,randomUUID} from 'node:crypto';
import {one,transaction} from '../../apps/workspaces/db.mjs';
import {createJobProcessor} from '../../apps/tenant-portal/integrations.mjs';
import {jobRepository} from '../../apps/workspaces/jobs.mjs';
import {verifyInstance} from './environment.mjs';
import {invoiceWebhook} from '../../apps/workspaces/stripe.mjs';
import Stripe from 'stripe';
const hash=b=>createHash('sha256').update(b).digest('hex');
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(s);
const types=new Set(['application/pdf','image/jpeg','image/png']);
export const bucket='development-evidence';
const stripeAccount='acct_development';
const stripeSecret='whsec_development_fixture_only';
const stripeKey='rk_test_development_fixture_only';
export async function developmentAdapters(db,settings){
 await verifyInstance(db,settings);
 async function available(provider){
  const row=await one(db,'SELECT available FROM dev_capture.health WHERE provider=$1',[provider]);
  if(row?.available===false) throw Error('Development provider unavailable');
 }
 async function capture(provider,key,payload,result){
  if(!validId(key))throw Error('Invalid delivery key');
  await available(provider);
  return transaction(db,async tx=>{
   await tx.query('INSERT INTO dev_capture.deliveries(key,provider,payload,result) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[key,provider,JSON.stringify(payload),JSON.stringify(result)]);
   const row=await one(tx,'SELECT provider,payload,result FROM dev_capture.deliveries WHERE key=$1 AND provider=$2 AND payload=$3::jsonb',[key,provider,JSON.stringify(payload)]);
   if(!row)throw Error('Conflicting delivery replay');
   return row.result;
  });
 }
 const storage={
  async put({ticketId,attachmentId,mime,bytes}){
   await available('storage');
   if(!validId(ticketId)||!validId(attachmentId)||!types.has(mime)||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>10*1024*1024)throw Error('Invalid evidence');
   const object='tenant-evidence/'+ticketId+'/'+attachmentId,sha256=hash(bytes);
   const row=await one(db,'INSERT INTO dev_capture.objects(object,sha256,mime,bytes) VALUES($1,$2,$3,$4) RETURNING generation',[object,sha256,mime,bytes]);
   return {bucket,object,sha256,mime,size:bytes.length,generation:String(row.generation)};
  },
  async read(ref){
   await available('storage');
   if(ref?.bucket!==bucket||!/^tenant-evidence\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/.test(ref.object)||!/^\d+$/.test(ref.generation))throw Error('Invalid evidence reference');
   const row=await one(db,'SELECT * FROM dev_capture.objects WHERE object=$1 AND generation=$2',[ref.object,ref.generation]);
   if(!row||row.sha256!==ref.sha256||row.mime!==ref.mime||row.bytes.length!==ref.size||hash(row.bytes)!==ref.sha256)throw Error('Evidence integrity mismatch');
   return row.bytes;
  }
 };
 const fetcher=async(url,opts)=>{
  const headers=new Headers(opts.headers),key=headers.get('idempotency-key');
  try{
   if(url==='https://email.example.test/v1/send'){
    const payload=JSON.parse(opts.body);
    if(!/^[^@ ]+@example\.test$/.test(payload.to))throw Error('Synthetic email required');
    return Response.json(await capture('email',key,payload,{accepted:true,messageId:randomUUID()}));
   }
   if(url==='https://scanner.example.test/v1/scan'){
    await available('scanner');
    const sha256=hash(opts.body),generation=headers.get('x-evidence-generation');
    if(sha256!==headers.get('x-evidence-sha256'))throw Error('Hash mismatch');
    // Only explicitly approved synthetic hash fixtures can receive a verdict.
    const fixture=await one(db,'SELECT verdict FROM dev_capture.scan_fixtures WHERE sha256=$1',[sha256]);
    if(!fixture)throw Error('No synthetic scan verdict');
    return Response.json(await capture('scanner',key,{sha256,generation},{sha256,generation,verdict:fixture.verdict,scanId:randomUUID()}));
   }
   throw Error('No external requests allowed');
  }catch{return new Response(null,{status:503});}
 };
 const run=createJobProcessor({jobRepository:jobRepository(db,['email','scan']),tenantOrigin:settings.origin,emailOrigin:'https://email.example.test',scannerOrigin:'https://scanner.example.test',bucket,storage,fetcher,serviceTokens:()=>async()=>'development'});
 const stripe=new Stripe(stripeKey);
 const stripeClient={webhooks:stripe.webhooks,invoices:{retrieve:async id=>{
  await available('stripe');
  const row=await one(db,'SELECT invoice FROM dev_capture.invoices WHERE reference=$1',[id]);
  if(!row)throw Error('Unknown synthetic invoice');return row.invoice;
 }}};
 const webhook=invoiceWebhook(db,{APP_ENV:'local',STRIPE_MODE:'test',STRIPE_PLATFORM_ACCOUNT:stripeAccount,STRIPE_READ_KEY:stripeKey,STRIPE_WEBHOOK_SECRET:stripeSecret},stripeClient);
 return {storage,run,webhook,
  calendar:(key,payload)=>capture('calendar',key,payload,{accepted:true,reference:randomUUID()}),
  notification:(key,payload)=>capture('notification',key,payload,{accepted:true,reference:randomUUID()}),
  async invoiceEvent(event){
   if(event.livemode!==false||event.account!==stripeAccount)throw Error('Synthetic test invoice event required');
   const body=JSON.stringify(event);
   await webhook(Buffer.from(body),stripe.webhooks.generateTestHeaderString({payload:body,secret:stripeSecret}));
  },
  async redrive(id){
   if(!validId(id))throw Error('Invalid job reference');
   const changed=await db.query("UPDATE portal.outbox SET state='pending',attempts=0,available_at=now(),lease=NULL,lease_until=NULL WHERE id=$1 AND state='dead_letter'",[id]);
   if(changed.rowCount!==1)throw Error('Only failed jobs may be redriven');
  }
 };
}
