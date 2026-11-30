import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {settings} from '../../scripts/development/environment.mjs';
import {withDatabase} from '../../scripts/development/database.mjs';
import {importBatch,rollbackBatch} from '../../scripts/development/importer.mjs';
const fixture=async name=>JSON.parse(await readFile(new URL('./data/'+name+'.json',import.meta.url)));
test('import, dry run, external references, matching, conflicts, safe replay and guarded undo',async()=>{
 await withDatabase(await settings(),async db=>{
  const batch=await fixture('valid'), suffix=randomUUID().slice(0,8);
  batch.source+='-'+suffix;
  for(const rec of batch.records) {
   if(rec.entity==='service' || rec.entity==='identity') continue;
   for(const k of ['reference','canonical_ref']) if(rec.data[k]) rec.data[k]=rec.data[k].trim()+'-'+suffix;
  }
  batch.records.reverse();
  const count=async()=>(await db.query('SELECT count(*)::int AS n FROM foundation.import_keys WHERE source=$1',[batch.source])).rows[0].n;
  const preview=await importBatch(db,batch);
  assert.deepEqual(preview.errors,[]);assert.equal(preview.matched,2);assert.equal(await count(),0);
  const applied=await importBatch(db,batch,{apply:true});assert.deepEqual(applied.errors,[]);assert.equal(applied.applied,batch.records.length-2);
  const retry=await importBatch(db,batch,{apply:true});assert.equal(retry.unchanged,batch.records.length);assert.deepEqual(retry.errors,[]);
  const prop=batch.records.find(r=>r.entity==='property');
  const conflict=structuredClone(prop);conflict.data.address='Changed address';
  const rejected=await importBatch(db,{...batch,records:[conflict]},{apply:true});assert.equal(rejected.applied,0);assert.equal(rejected.errors[0].code,'source_or_target_changed');
  const fork=await importBatch(db,{...batch,source:'another-'+suffix,records:[prop]},{apply:true});
  assert.equal(fork.matched,1);assert.equal((await rollbackBatch(db,applied.id)).errors[0].code,'target_changed_or_shared');
  assert.equal(await count(),batch.records.length);
  assert.deepEqual((await rollbackBatch(db,fork.id)).errors,[]);
  const undone=await rollbackBatch(db,applied.id);assert.deepEqual(undone.errors,[]);assert.equal(undone.removed,applied.applied);assert.equal(await count(),0);
  assert.equal((await rollbackBatch(db,applied.id)).removed,0);
  const invalid=await importBatch(db,await fixture('invalid'),{apply:true});
  assert.deepEqual(new Set(invalid.errors.map(e=>e.code)),new Set(['duplicate_source_key','invalid_fields','existing_record_conflict','missing_or_cyclic_relationship']));
  assert.equal(invalid.applied,0);
 });
});
