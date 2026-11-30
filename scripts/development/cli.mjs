import {readFile,stat} from 'node:fs/promises';
import {importBatch,rollbackBatch} from './importer.mjs';
import {initialise,settings,stop} from './environment.mjs';
import {seed} from './seed.mjs';
import {migrate,withDatabase} from './database.mjs';

async function main() {
  const cmd=process.argv[2];
  if(cmd==='stop') return stop();
  const s=cmd==='init'?await initialise():await settings();
  await withDatabase(s,async db=>{
    if(['init','migrate','reset'].includes(cmd)) {
      await migrate(db,s,{reset:cmd==='reset'});
      if(cmd!=='migrate') await seed(db);
      return;
    }
    if(cmd==='seed') return seed(db);
    if(['preview','import','rollback','imports'].includes(cmd)) {
      const arg=process.argv[3];
      let result;
      if(cmd==='imports') result=(await db.query('SELECT id,source,operation,outcome,report,created_at FROM foundation.import_runs ORDER BY created_at DESC LIMIT 50')).rows;
      else if(cmd==='rollback') result=await rollbackBatch(db,arg);
      else {
        if(!arg || (await stat(arg)).size>8*1024*1024) throw Error('Supply a version 1 JSON file within 8 MiB.');
        result=await importBatch(db,JSON.parse(await readFile(arg,'utf8')),{apply:cmd==='import'});
      }
      console.log(JSON.stringify(result,null,2));if(result.errors?.length) process.exitCode=2;
      return;
    }
    throw Error('Unknown foundation command. See docs/phase-1.');
  });
  console.log('Development '+cmd+' complete.');
}
main().catch(e=>{console.error(e.message.replace(/postgres(?:ql)?:\/\/\S+/gi,'[database]'));process.exitCode=1;});
