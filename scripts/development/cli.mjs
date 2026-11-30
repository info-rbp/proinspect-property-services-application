import {readFile,stat} from 'node:fs/promises';
import {importBatch,rollbackBatch} from './importer.mjs';
import {initialise,settings,stop} from './environment.mjs';
import {authenticator,developmentProvider} from './provider.mjs';
import {connect} from '../../apps/workspaces/db.mjs';
import {verifyInstance} from './environment.mjs';
import {seed} from './seed.mjs';
import {developmentAdapters} from './adapters.mjs';
import {migrate,withDatabase} from './database.mjs';
import {enqueueOperationalReminders} from '../../apps/workspaces/admin-reminders.mjs';
import {setTimeout as delay} from 'node:timers/promises';

async function applyConfiguration(db){
  // The caller has verified the disposable database marker. This never reads or writes hosted credentials.
  const {rows}=await db.query("SELECT DISTINCT ON(c.key) c.key,c.payload FROM foundation.development_configuration c JOIN foundation.configuration_decisions d ON d.configuration_id=c.id AND d.decision='Published' WHERE c.kind='integration' ORDER BY c.key,c.version DESC");
  for(const {key,payload} of rows)if(['email','scanner','storage','calendar','notification','stripe'].includes(key)&&typeof payload.enabled==='boolean')
    await db.query('INSERT INTO dev_capture.health VALUES($1,$2) ON CONFLICT(provider) DO UPDATE SET available=excluded.available',[key,payload.enabled]);
}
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
      const adapters=await developmentAdapters(db,s);
      startServer(s.env,{db,provider,storage:adapters.storage,developmentWebhook:adapters.webhook},handle);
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
    if(['jobs','watch-jobs','apply-configuration','deliveries','health','redrive','provider','scan-fixture','invoice-event','invoice-fixture'].includes(cmd)){
      const adapters=await developmentAdapters(db,s),arg=process.argv[3],value=process.argv[4];
      if(cmd==='apply-configuration')return applyConfiguration(db);
      if(cmd==='jobs'||cmd==='watch-jobs'){
        do{await applyConfiguration(db);await enqueueOperationalReminders(db);for(let i=0;i<25;i++)if(!(await adapters.run()).processed)break;if(cmd==='watch-jobs')await delay(30000);}while(cmd==='watch-jobs');return;
      }
      if(cmd==='redrive')return adapters.redrive(arg);
      if(cmd==='deliveries'){console.log(JSON.stringify((await db.query('SELECT key,provider,payload,result,received_at FROM dev_capture.deliveries ORDER BY received_at DESC LIMIT 100')).rows,null,2));return;}
      if(cmd==='health'){console.log(JSON.stringify({providers:(await db.query('SELECT * FROM dev_capture.health ORDER BY provider')).rows,jobs:(await db.query('SELECT state,count(*)::int FROM portal.outbox GROUP BY state')).rows},null,2));return;}
      if(cmd==='provider'){if(!['email','scanner','storage','calendar','notification','stripe'].includes(arg)||!['up','down'].includes(value))throw Error('Specify a known provider and up/down');await db.query('INSERT INTO dev_capture.health VALUES($1,$2) ON CONFLICT(provider) DO UPDATE SET available=excluded.available',[arg,value==='up']);return;}
      if(cmd==='scan-fixture'){if(!/^[a-f0-9]{64}$/.test(arg)||!['clean','infected'].includes(value))throw Error('Specify synthetic fixture SHA256 and verdict');await db.query('INSERT INTO dev_capture.scan_fixtures VALUES($1,$2) ON CONFLICT(sha256) DO UPDATE SET verdict=excluded.verdict',[arg,value]);return;}
      if(cmd==='invoice-fixture'){const data=JSON.parse(await readFile(arg,'utf8'));if(data.livemode!==false||data.currency!=='aud'||!/^in_[a-zA-Z0-9]+$/.test(data.id))throw Error('Synthetic AUD test invoice required');await db.query('INSERT INTO dev_capture.invoices VALUES($1,$2) ON CONFLICT(reference) DO UPDATE SET invoice=excluded.invoice',[data.id,JSON.stringify(data)]);return;}
      return adapters.invoiceEvent(JSON.parse(await readFile(arg,'utf8')));
    }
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
