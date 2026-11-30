import {randomUUID} from 'node:crypto';
import {transaction,one,digest} from '../../apps/workspaces/db.mjs';
import {entities,envelope,record} from './import-format.mjs';

const canonical=value=>JSON.stringify(value,(_,x)=>x && typeof x==='object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))) : x);
const checksum=value=>digest(canonical(value));
const issue=(code)=>Object.assign(new Error(code),{safe:code});
async function history(db,id,source,hash,operation,report,parent=null) {
 await db.query('INSERT INTO foundation.import_runs(id,source,input_hash,operation,parent_id,outcome,report) VALUES($1,$2,$3,$4,$5,$6,$7)',
  [id,source,hash,operation,parent,report.errors.length?'rejected':'accepted',report]);
 return {id,source,operation,...report};
}
async function target(db,spec,id) {
 return one(db,'SELECT to_jsonb(t) AS value FROM '+spec.table+' t WHERE id=$1 FOR SHARE',[id]);
}
async function processRecord(db,source,item,values,runId,position) {
 const spec=entities[item.entity], inputHash=checksum({values,match:item.match_id||null});
 const mapping=await one(db,'SELECT * FROM foundation.import_keys WHERE source=$1 AND entity=$2 AND external_key=$3',[source,item.entity,item.key]);
 if(mapping) {
  const row=await target(db,spec,mapping.target_id);
  if(!row || mapping.input_hash!==inputHash || checksum(row.value)!==mapping.target_hash) throw issue('source_or_target_changed');
  return {id:mapping.target_id,status:'unchanged'};
 }
 const keys=Object.keys(values), args=Object.values(values);
 let existing;
 if(item.match_id) {
  existing=await target(db,spec,item.match_id);
  if(!existing) throw issue('explicit_match_missing');
 } else if (spec.natural.length) {
  existing=await one(db,'SELECT to_jsonb(t) AS value FROM '+spec.table+' t WHERE '+spec.natural.map((k,i)=>k+'=$'+(i+1)).join(' AND ')+' FOR SHARE',spec.natural.map(k=>values[k]));
 }
 if(existing) {
  // Typed SQL equality handles dates, timestamptz, integer money and UUIDs consistently.
  const equal=await one(db,'SELECT id FROM '+spec.table+' WHERE id=$1 AND '+keys.map((k,i)=>k+' IS NOT DISTINCT FROM $'+(i+2)).join(' AND '),[existing.value.id,...args]);
  if(!equal) throw issue('existing_record_conflict');
 } else if(spec.lookup) throw issue('authoritative_match_required');
 const row=existing || await one(db,'INSERT INTO '+spec.table+' AS t ('+keys.join(',')+') VALUES('+keys.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING to_jsonb(t) AS value',args);
 const id=String(row.value.id);
 await db.query('INSERT INTO foundation.import_keys VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[source,item.entity,item.key,id,inputHash,checksum(row.value),runId,!existing,position]);
 return {id,status:existing?'matched':'created'};
}
export async function importBatch(pool,input,{apply=false}={}) {
 const batch=envelope.safeParse(input), id=randomUUID(), hash=checksum(input), op=apply?'apply':'preview';
 return transaction(pool,async db=>{
  await db.query('SELECT pg_advisory_xact_lock(310101)');
  const report={total:batch.success?batch.data.records.length:0,created:0,matched:0,unchanged:0,applied:0,errors:[]};
  const source=batch.success?batch.data.source:'invalid';
  if(!batch.success) {report.errors.push({code:'invalid_envelope'});return history(db,id,source,hash,op,report);}
  await db.query("SELECT set_config('proinspect.context',$1,true)",[id]);
  await db.query('SAVEPOINT batch');
  const seen=new Set(),known=new Map(),pending=[];
  for(const [index,raw] of batch.data.records.entries()) {
   const parsed=record.safeParse(raw);
   if(!parsed.success) {report.errors.push({row:index+1,code:'invalid_record'});continue;}
   const item=parsed.data, name=item.entity+':'+item.key, spec=entities[item.entity], data=spec.fields.safeParse(item.data);
   if(seen.has(name)) {report.errors.push({row:index+1,code:'duplicate_source_key'});continue;} seen.add(name);
   if(!data.success) {report.errors.push({row:index+1,code:'invalid_fields',fields:data.error.issues.map(x=>x.path.join('.'))});continue;}
   pending.push({item,name,index,values:{...spec.defaults,...data.data}});
  }
  let sequence=0;
  while(pending.length) {
   const count=pending.length;
   for(const entry of [...pending]) {
    const {item,name,index}=entry, spec=entities[item.entity], values={...entry.values};
    let unresolved=false;
    for(const [field,kind] of Object.entries(spec.links)) {
     if(!values[field]) continue;
     const ref=kind+':'+values[field];
     let dest=known.get(ref);
     if(!dest && !seen.has(ref)) dest=(await one(db,'SELECT target_id FROM foundation.import_keys WHERE source=$1 AND entity=$2 AND external_key=$3',[source,kind,values[field]]))?.target_id;
     if(!dest) {unresolved=true;break;} values[field]=dest;
    }
    if(unresolved) continue;
    pending.splice(pending.indexOf(entry),1);
    await db.query('SAVEPOINT item');
    try {
     const result=await processRecord(db,source,item,values,id,sequence++);
     known.set(name,result.id);report[result.status]++;
    } catch(e) {
     await db.query('ROLLBACK TO item');
     if(!e.safe && !/^(22|23)/.test(e.code||'')) throw e;
     report.errors.push({row:index+1,code:e.safe||'constraint_or_relationship_conflict'});
    }
    await db.query('RELEASE item');
   }
   if(pending.length===count) {
    report.errors.push(...pending.map(p=>({row:p.index+1,code:'missing_or_cyclic_relationship'})));break;
   }
  }
  if(!apply || report.errors.length) await db.query('ROLLBACK TO batch');
  else report.applied=report.created;
  return history(db,id,source,hash,op,report);
 });
}
export async function rollbackBatch(pool,id) {
 return transaction(pool,async db=>{
  await db.query('SELECT pg_advisory_xact_lock(310101)');
  const run=await one(db,"SELECT * FROM foundation.import_runs WHERE id=$1 AND operation='apply' AND outcome='accepted'",[id]);
  if(!run) throw issue('accepted_import_required');
  const batchId=randomUUID(),report={removed:0,errors:[]};
  await db.query("SELECT set_config('proinspect.context',$1,true)",[batchId]);
  await db.query('SAVEPOINT undo');
  const items=(await db.query('SELECT * FROM foundation.import_keys WHERE run_id=$1 ORDER BY position DESC',[id])).rows;
  try {
   for(const item of items) {
    if(item.created) {
     const spec=entities[item.entity],row=await target(db,spec,item.target_id);
     const shared=await one(db,'SELECT 1 FROM foundation.import_keys WHERE entity=$1 AND target_id=$2 AND run_id<>$3',[item.entity,item.target_id,id]);
     if(!row||shared||checksum(row.value)!==item.target_hash) throw issue('target_changed_or_shared');
     await db.query('DELETE FROM '+spec.table+' WHERE id=$1',[item.target_id]);report.removed++;
    }
    await db.query('DELETE FROM foundation.import_keys WHERE source=$1 AND entity=$2 AND external_key=$3',[item.source,item.entity,item.external_key]);
   }
  } catch(e) {
   await db.query('ROLLBACK TO undo');
   if(!e.safe && e.code!=='23503') throw e;
   report.errors.push({code:e.safe||'dependent_records_exist'});report.removed=0;
  }
  return history(db,batchId,run.source,run.input_hash,'rollback',report,id);
 });
}
