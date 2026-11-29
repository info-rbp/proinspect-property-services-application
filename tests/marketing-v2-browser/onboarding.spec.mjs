import {test,expect} from '@playwright/test';
import {once} from 'node:events';
import {createOnboardingServer} from '../../apps/onboarding/server/index.mjs';
import {readConfig} from '../../apps/onboarding/server/config.mjs';
import {SECTORS} from '../../apps/onboarding/public/flows.mjs';
test.describe('Independent onboarding local browser acceptance',()=>{
 test.skip(process.env.MARKETING_V2_HOSTED==='1'||process.env.MARKETING_V2_EXTERNAL==='1','Local separate-service acceptance; hosted acceptance requires approved private onboarding revision.');
 let server,origin;
 test.beforeAll(async()=>{server=createOnboardingServer(readConfig({APP_ENV:'local'}));server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;});
 test.afterAll(async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}});
 test('all six journeys can be completed locally without posting, persisting or granting access',async({page})=>{
  const mutations=[];page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))mutations.push(r.method());});
  for(const sector of SECTORS){
   await page.goto(origin+'/'+sector);
   await expect(page.locator('#wizard h2').filter({hasText:'What would you like to achieve?'})).toBeVisible();
   await page.setViewportSize({width:390,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
   for(let i=0;i<15;i++){
    if(await page.getByRole('heading',{name:'Review your requirements',exact:true}).isVisible())break;
    const selects=page.locator('#wizard form select');for(let j=0;j<await selects.count();j++)await selects.nth(j).selectOption({index:1});
    const numbers=page.locator('#wizard form input[type=number]');for(let j=0;j<await numbers.count();j++)await numbers.nth(j).fill('2');
    await page.getByRole('button',{name:'Continue →',exact:true}).click();
   }
   await expect(page.getByRole('heading',{name:'Review your requirements',exact:true})).toBeVisible();
   await expect(page.locator('#wizard .summary')).not.toBeEmpty();
   await expect(page.getByText('Not submitted. Your choices exist only in this browser tab and will be cleared on reload.')).toBeVisible();
   await page.reload();await expect(page.getByRole('heading',{name:'What would you like to achieve?',exact:true})).toBeVisible();
  }
  expect(mutations).toEqual([]);
 });
 test('invited occupant branch removes property, agreement and service steps',async({page})=>{
  await page.goto(origin+'/residential');
  await page.getByLabel('Engagement').selectOption({index:2});
  await page.getByRole('button',{name:'Continue →',exact:true}).click();
  await page.getByLabel('Your relationship').selectOption('Invited occupant');
  await page.getByRole('button',{name:'Continue →',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Invitation-only access',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Journey steps'}).getByText('Property type and occupancy')).toHaveCount(0);
  await page.getByRole('button',{name:'Continue →',exact:true}).click();
  await expect(page.locator('#wizard .summary')).toContainText('Invited occupant');
  await expect(page.locator('#wizard .summary')).not.toContainText('Bedrooms');
 });
 test('marketing entry fails closed when unconfigured',async({request})=>{
  const r=await request.get('/onboarding',{maxRedirects:0});expect(r.status()).toBe(503);expect(r.headers()['x-robots-tag']).toContain('noindex');
 });
});
