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
    throw Error('Use init, migrate, reset or stop.');
  });
  console.log('Development '+cmd+' complete.');
}
main().catch(e=>{console.error(e.message.replace(/postgres(?:ql)?:\/\/\S+/gi,'[database]'));process.exitCode=1;});
