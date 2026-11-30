// Private operational job authority: the central repository supplies transactional lease/ack/retry
// functions. Do not deploy with a synthetic store. Caller identity is separate from portal identities.
export function makeJobGateway(repository,{authorizeService}){
 if(typeof authorizeService!=="function"||!["leaseJobs","completeJob","retryJob"].every(k=>typeof repository[k]==="function"))throw Error("Authoritative job repository and separate service identity required");
 const token=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,120}$/.test(v);
 return async request=>{
  const send=(status,value)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
  try{
   const path=new URL(request.url).pathname;if(request.method!=="POST"||!["/v1/tenant-jobs/lease","/v1/tenant-jobs/complete","/v1/tenant-jobs/retry"].includes(path))return send(404,{ok:false});
   if(!await authorizeService(request))return send(403,{ok:false});
   if(!request.headers.get("content-type")?.startsWith("application/json"))return send(415,{ok:false});
   if(Number(request.headers.get("content-length")??0)>16384)return send(413,{ok:false});const raw=await request.text();if(Buffer.byteLength(raw)>16384)return send(413,{ok:false});
   const b=JSON.parse(raw);if(b.version!==1)return send(400,{ok:false});
   if(path.endsWith("/lease")){if(b.limit!==1)return send(400,{ok:false});return send(200,{jobs:await repository.leaseJobs({limit:1})})}
   if(!token(b.id)||!token(b.lease))return send(400,{ok:false});
   if(path.endsWith("/complete")){
    const r=b.result;if(!r||!(r.kind==="email"&&token(r.providerMessageId)||r.kind==="scan"&&token(r.attachmentId)&&/^[a-f0-9]{64}$/.test(r.sha256)&&/^[0-9]{1,30}$/.test(r.generation)&&["clean","infected"].includes(r.verdict)&&token(r.scanId)))return send(400,{ok:false});
    // Repository verifies lease, expected job kind, immutable evidence reference, and consumes the
    // lease in the same transaction as recording provider receipt or quarantined file release.
    if(!await repository.completeJob(b.id,b.lease,r))return send(409,{ok:false});
   }else{
    if(typeof b.dead!=="boolean"||!Number.isSafeInteger(b.retryAfterSeconds)||b.retryAfterSeconds<30||b.retryAfterSeconds>3600||b.reason!=="provider_or_validation_failure")return send(400,{ok:false});
    if(!await repository.retryJob(b.id,b.lease,{dead:b.dead,retryAfterSeconds:b.retryAfterSeconds,reason:b.reason}))return send(409,{ok:false});
   }
   return send(200,{ok:true});
  }catch{return send(503,{ok:false})}
 };
}
