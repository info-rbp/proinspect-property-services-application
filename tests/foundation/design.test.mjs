import test from 'node:test';
import assert from 'node:assert/strict';
import {status,feedback,dataTable,shell} from '../../apps/workspaces/views.mjs';
test('shared workspace components preserve semantics and escape record values',()=>{
 assert.match(status('Paid'),/status done/);assert.match(status('Urgent'),/status attention/);
 assert.match(feedback('<script>','error'),/role="alert"/);assert.doesNotMatch(feedback('<script>','error'),/<script>/);
 const table=dataTable('Records',['Name'],[['<img>']]);assert.match(table,/<caption>Records/);assert.match(table,/scope="col"/);assert.doesNotMatch(table,/<img>/);
 const page=shell({role:'client',path:'/client/properties/example'},'Property','');
 assert.match(page,/href="\/client\/properties" aria-current="location"/);assert.match(page,/Skip to content/);
});
