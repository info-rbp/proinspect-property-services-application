import {test,expect} from '@playwright/test';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import AxeBuilder from '@axe-core/playwright';
import {createOnboardingServer} from '../../apps/onboarding/server/index.mjs';
import {readConfig} from '../../apps/onboarding/server/config.mjs';
let server,origin,dir;
test.beforeAll(async()=>{dir=mkdtempSync(join(tmpdir(),'pi-browser-'));const config={...readConfig({APP_ENV:'local',ONBOARDING_LAB_ENABLED:'true',ONBOARDING_LAB_DB:join(dir,'fixture.sqlite')})};server=createOnboardingServer(config);server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;config.appOrigin=origin;});
test.afterAll(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(dir)rmSync(dir,{force:true,recursive:true});});
async function login(page,actor){await page.goto(origin+'/lab');await page.getByLabel('Sample identity').selectOption(actor);await page.getByRole('button',{name:'Enter local lab'}).click();await expect(page.getByText('Signed in as',{exact:false})).toBeVisible();}
test('customer draft resume, assessment, independent registration approval and activation',async({page})=>{
 await login(page,'applicant-a');await page.goto(origin+'/residential');await page.getByRole('button',{name:'Create draft'}).click();await expect(page.getByRole('heading',{name:'Your relationship',exact:true})).toBeVisible();
 await page.getByLabel('Relationship *',{exact:true}).selectOption('owner');await page.getByRole('button',{name:'Continue →',exact:true}).click();await page.getByLabel('Engagement *',{exact:true}).selectOption('register');await page.getByRole('button',{name:'Continue →',exact:true}).click();
 await page.getByLabel('Authority to act *',{exact:true}).selectOption('owner');await page.getByLabel('Synthetic customer name *',{exact:true}).fill('Sample customer');await page.getByRole('button',{name:'Save and exit',exact:true}).click();await expect(page.getByRole('heading',{name:'Submitted requirements and saved responses'})).toBeVisible();
 const detail=page.url();await page.reload();await page.getByRole('link',{name:'Continue / edit application'}).click();await expect(page.getByLabel('Synthetic customer name *',{exact:true})).toHaveValue('Sample customer');
 await page.getByLabel('Synthetic contact email *',{exact:true}).fill('sample@example.com');await page.getByRole('button',{name:'Continue →',exact:true}).click();
 await page.getByLabel('Asset selection *',{exact:true}).selectOption('new');
 for(const [label,value] of [['Synthetic property or project name *','Sample house'],['Synthetic street address *','Sample street'],['Suburb *','Sample suburb'],['Postcode *','6000']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByLabel('Property type *',{exact:true}).selectOption('house');await page.getByLabel('Occupancy *',{exact:true}).selectOption('vacant');await page.getByRole('button',{name:'Continue →',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Property configuration',exact:true})).toBeVisible();
 await expect(page.locator('#wizard input[type=number]')).toHaveCount(6);
 for(const n of await page.locator('#wizard input[type=number]').all())await n.fill('2');
 await page.getByLabel('Properties in this enquiry *',{exact:true}).fill('1');
 await page.getByLabel('Furnishing *',{exact:true}).selectOption('unfurnished');await page.getByRole('button',{name:'Continue →',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Review your requirements',exact:true})).toBeVisible();await page.getByRole('button',{name:'Submit synthetic application'}).click();await expect(page.locator('.state-pill')).toHaveText('Submitted');
 const id=detail.split('/').at(-1);await login(page,'reviewer');await page.goto(origin+'/admin/'+id);await page.getByRole('button',{name:'Claim assessment',exact:true}).click();await expect(page.locator('.state-pill')).toHaveText('Under assessment');
 await page.getByLabel('Synthetic authority evidence verified').check();await page.getByLabel('Synthetic supporting evidence reviewed').check();await page.getByLabel('Assessment note').fill('Synthetic assessment complete');await page.getByRole('button',{name:'Verify assessment',exact:true}).click();await expect(page.getByText('Assessment verified',{exact:false}).first()).toBeVisible();
 await login(page,'approver');await page.goto(origin+'/admin/'+id);await page.getByRole('button',{name:'Approve free registration',exact:true}).click();await expect(page.locator('.state-pill')).toHaveText('Approved');await page.getByLabel('Confirm test-only completion; no live access grant').check();await page.getByRole('button',{name:'Activate synthetic engagement',exact:true}).click();await expect(page.locator('.state-pill')).toHaveText('Activated');
 await login(page,'applicant-b');const denied=await page.goto(detail);expect(denied.status()).toBe(404);
 await login(page,'applicant-a');await page.goto(detail);await expect(page.getByRole('heading',{name:'Synthetic activation receipt'})).toBeVisible();
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
 const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>v.id)).toEqual([]);
});
test('hosted image preview (when supplied) is read-only',async({request})=>{
 const url=process.env.ONBOARDING_CONTAINER_ORIGIN;test.skip(!url,'Container origin supplied by dedicated CI job');const r=await request.get(url+'/api/health');expect(r.ok()).toBeTruthy();const health=await r.json();expect(health.transactionsEnabled).toBe(false);expect(health.syntheticLab).toBe(false);expect((await request.get(url+'/admin')).status()).toBe(404);expect((await request.post(url+'/api/v1/applications',{data:{sector:'residential'}})).status()).toBe(405);
});
