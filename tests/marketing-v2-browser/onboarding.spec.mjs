import {test,expect} from '@playwright/test';
import {once} from 'node:events';
import {createOnboardingServer} from '../../apps/onboarding/server/index.mjs';
import {readConfig} from '../../apps/onboarding/server/config.mjs';
import {SECTORS} from '../../apps/onboarding/public/workflows.mjs';
test.describe('Independent onboarding local browser acceptance',()=>{
 test.skip(process.env.MARKETING_V2_HOSTED==='1'||process.env.MARKETING_V2_EXTERNAL==='1','Local separate-service acceptance; dedicated onboarding checks run separately.');
 let server,origin;
 test.beforeAll(async()=>{server=createOnboardingServer(readConfig({APP_ENV:'local'}));server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;});
 test.afterAll(async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}});
 test('all six preview journeys without posting, persisting or granting access',async({page})=>{
  const mutations=[];page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))mutations.push(r.method());});
  for(const sector of SECTORS){
   await page.goto(origin+'/'+sector);await expect(page.getByRole('heading',{name:'Your relationship',exact:true})).toBeVisible();await page.setViewportSize({width:390,height:844});
   for(let i=0;i<20;i++){
    if(await page.getByRole('heading',{name:'Review your requirements',exact:true}).isVisible())break;
    const selects=page.locator('#wizard form select');for(let j=0;j<await selects.count();j++)await selects.nth(j).selectOption({index:1});
    const numbers=page.locator('#wizard form input[type=number]');for(let j=0;j<await numbers.count();j++){const n=numbers.nth(j);await n.fill(String(Math.max(2,Number(await n.getAttribute('min')))));}
    for(const group of await page.locator('#wizard fieldset').all())await group.locator('input[type=checkbox]').first().check();
    await page.getByRole('button',{name:'Continue →',exact:true}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
   }
   await expect(page.getByRole('heading',{name:'Review your requirements',exact:true})).toBeVisible();await expect(page.locator('#wizard .summary').first()).not.toBeEmpty();
   await expect(page.getByText('Not submitted. Your choices exist only in this browser tab and will be cleared on reload.')).toBeVisible();
   await page.reload();await expect(page.getByRole('heading',{name:'Your relationship',exact:true})).toBeVisible();
  }expect(mutations).toEqual([]);
 });
 test('invitation is a separate path without property or service selection',async({page})=>{
  await page.goto(origin);await page.getByRole('link',{name:'Accept an invitation'}).click();await expect(page.getByRole('heading',{name:'Invitation-only access'})).toBeVisible();await expect(page.getByText('Invitation verification is not connected', {exact:false})).toBeVisible();await expect(page.locator('#wizard')).toHaveCount(0);
 });
 test('public onboarding opens on the website and private work requires sign-in',async({request})=>{const r=await request.get('/onboarding',{maxRedirects:0});expect(r.status()).toBe(200);expect(await r.text()).toContain('Choose a service category');const privatePage=await request.get('/onboarding/applications',{maxRedirects:0});expect(privatePage.status()).toBe(303);expect(privatePage.headers().location).toContain('/signin');expect(r.headers()['x-robots-tag']).toContain('noindex');});
});
