import {readFile,stat} from 'node:fs/promises';
import {importBatch,rollbackBatch} from './importer.mjs';
import {initialise,settings,stop} from './environment.mjs';
import {authenticator,developmentProvider} from './provider.mjs';
import {connect} from '../../apps/workspaces/db.mjs';
import {verifyInstance} from './environment.mjs';
import {seed} from './seed.mjs';
import {migrate,withDatabase} from './database.mjs';

async function main() {
  const cmd=process.argv[2];
  if(cmd==='stop') return stop();
  const s=cmd==='init'?await initialise():await settings();
  if(cmd==='serve') {
    const db=connect(s.database);
    try {
      await verifyInstance(db,s);
      const {provider,handle}=await developmentProvider(db,s);
      const {startServer}=await import('../../apps/marketing/server/index.mjs');
      startServer(s.env,{db,provider},handle);
    } catch(e) {await db.end();throw e;}
    return;
  }
  await withDatabase(s,async db=>{
    if(cmd==='mailbox' || cmd==='factor') {
      const email=process.argv[3]||'';
      if(!/^[^@ ]+@example\.test$/.test(email)) throw Error('Supply a synthetic example.test email.');
      if(cmd==='mailbox') {
        const r=await db.query('SELECT content FROM dev_capture.mailbox WHERE recipient=$1 AND expires>now() ORDER BY id DESC LIMIT 1',[email]);
        console.log(r.rows[0]?.content||'No current verification code.');
      } else {
        const r=await db.query('SELECT subject FROM dev_capture.identities WHERE email=$1',[email]);
        if(!r.rowCount) throw Error('Development identity unavailable.');
        console.log(authenticator(s,r.rows[0].subject));
      }
      return;
    }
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
