import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {settings} from '../../scripts/development/environment.mjs';
import {withDatabase} from '../../scripts/development/database.mjs';
import {sampleId} from '../../scripts/development/seed.mjs';
import {changeAccess,redeemStaff} from '../../apps/workspaces/account-access.mjs';
import {rolesFor,propertiesFor} from '../../apps/workspaces/access.mjs';
import {invitationCode} from '../../apps/workspaces/invitations.mjs';
import {secret} from '../../apps/workspaces/db.mjs';
test('identity administration, staff invitations, expiry, delegated membership and property isolation',async()=>{
 await withDatabase(await settings(), async pool=>{
  const db=await pool.connect();await db.query('BEGIN');
  try{
   const admin={id:sampleId('administrator'),csrf:secret(),mfa:true}, user={id:sampleId('prospect'),verified_email:'prospect@example.test',mfa:true}, home=sampleId('courtyard');
   const form=(extra={})=>new URLSearchParams({confirm:'yes',target:user.id,property:home,nonce:randomUUID(),...extra});
   assert.deepEqual(await propertiesFor(db,admin,'admin'),[]);
   const scoped={id:sampleId('operations'),csrf:secret(),mfa:true};
   await db.query('INSERT INTO foundation.access_administrators(account_id) VALUES($1)',[scoped.id]);
   await db.query('INSERT INTO foundation.access_scopes(administrator,property_id) VALUES($1,$2)',[scoped.id,home]);
   await assert.rejects(changeAccess(db,scoped,'account',form({change:'suspend'})),e=>e.status===404);
   await assert.rejects(changeAccess(db,scoped,'intake',form({profile:'approver'})),e=>e.status===404);
   await assert.rejects(changeAccess(db,scoped,'property',form({property:sampleId('workshop'),profile:'delegate'})),e=>e.status===404);
   await assert.rejects(changeAccess(db,{...admin,mfa:false},'property',form({profile:'operations'})),e=>e.status===404);
   await assert.rejects(changeAccess(db,admin,'account',form({target:admin.id,change:'suspend'})),e=>e.status===403);
   await assert.rejects(changeAccess(db,admin,'property',form({property:sampleId('workshop'),profile:'delegate'})),e=>e.status===404);
   await changeAccess(db,admin,'membership',form({organisation:sampleId('agency-org'),profile:'administrator'}));
   assert.deepEqual(await rolesFor(db,user),[]);
   const invite=async()=>{const x=await changeAccess(db,admin,'property',form({profile:'finance'}));return {id:x.invitation,code:invitationCode(admin.csrf,x.invitation)};};
   const expired=await invite();await db.query("UPDATE foundation.staff_invitations SET expires=now()-interval '1 minute' WHERE id=$1",[expired.id]);
   assert.equal(await redeemStaff(db,user,expired.code),false);
   const cancelled=await invite();await changeAccess(db,admin,'withdraw',form({invitation:cancelled.id}));
   assert.equal(await redeemStaff(db,user,cancelled.code),false);
   const next=await invite();assert.equal(await redeemStaff(db,{...user,mfa:false},next.code),false);
   assert.equal(await redeemStaff(db,{...user,id:sampleId('owner')},next.code),false);assert.equal(await redeemStaff(db,user,next.code),true);assert.equal(await redeemStaff(db,user,next.code),false);
   let [property]=await propertiesFor(db,user,'admin');assert.equal(property.can_finance,true);assert.equal(property.can_manage,false);assert.equal(property.id,home);
   await changeAccess(db,admin,'property',form({profile:'delegate'}));assert.deepEqual((await rolesFor(db,user)).sort(),['admin','client']);
   await changeAccess(db,admin,'property',form({profile:'remove_admin'}));assert.deepEqual(await rolesFor(db,user),['client']);
   await changeAccess(db,admin,'intake',form({profile:'assessor'}));await changeAccess(db,admin,'intake',form({profile:'approver'}));
   const staff=(await db.query('SELECT * FROM portal.intake_staff WHERE account_id=$1',[user.id])).rows[0];assert.equal(staff.can_approve,true);assert.equal(staff.can_assess,false);
   await changeAccess(db,admin,'account',form({change:'suspend'}));assert.equal((await db.query('SELECT enabled FROM portal.accounts WHERE id=$1',[user.id])).rows[0].enabled,false);
  } finally{await db.query('ROLLBACK');db.release();}
 });
});
