import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';
import {settings} from '../../scripts/development/environment.mjs';
import {withDatabase} from '../../scripts/development/database.mjs';
import {authenticator} from '../../scripts/development/provider.mjs';
import {profiles,staffProfiles,sampleId} from '../../scripts/development/seed.mjs';

async function login(page,email,mode='signin',staff=false) {
 await page.goto('/signin');await page.getByRole('link',{name:'Continue to sign in'}).click();
 await page.getByLabel('Synthetic email').fill(email);await page.getByLabel('Account action').selectOption(mode);
 await page.getByRole('button',{name:'Send verification code'}).click();
 const s=await settings();
 const otp=await withDatabase(s,async db=>(await db.query('SELECT content FROM dev_capture.mailbox WHERE recipient=$1 AND expires>now() ORDER BY id DESC LIMIT 1',[email])).rows[0].content);
 await page.getByLabel('Verification code',{exact:true}).fill(otp);
 if(staff) await page.getByLabel('Authenticator code').fill(authenticator(s,email.split('@')[0]));
 await page.getByRole('button',{name:'Verify and continue'}).click();
}
test('each synthetic identity signs in through the issuer and receives its assigned workspaces',async({browser})=>{
 const expected={prospect:[],owner:['Client Portal'],agency:['Client Portal'],delegate:['Client Portal'],tenant:['Tenant Portal'],operations:['Admin Portal'],assessor:['Admin Portal'],approver:['Admin Portal'],finance:['Admin Portal'],administrator:['Admin Portal']};
 for(const name of Object.keys(profiles)) {
  const context=await browser.newContext({baseURL:'http://127.0.0.1:5193',viewport:{width:390,height:844}});
  try {
   const page=await context.newPage();await login(page,name+'@example.test','signin',staffProfiles.includes(name));
   await expect(page.getByRole('heading',{name:'My account'})).toBeVisible();
   for(const label of ['Client Portal','Tenant Portal','Admin Portal']) await expect(page.getByRole('main').getByRole('link',{name:label,exact:true})).toHaveCount(expected[name].includes(label)?1:0);
   if(name==='administrator'){
    await page.goto('/admin/access');await expect(page.getByRole('heading',{name:'Account access'})).toBeVisible();
    for(const width of [320,768,1280]) {
     await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    }
    expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(v=>v.id)).toEqual([]);
   }
   await page.getByRole('button',{name:'Sign out'}).click();await expect(page).toHaveURL(/\/signin$/);
  } finally {await context.close();}
 }
});
test('registration verifies an isolated mailbox and recovery revokes the older session',async({browser})=>{
 const a=await browser.newContext({baseURL:'http://127.0.0.1:5193'}),b=await browser.newContext({baseURL:'http://127.0.0.1:5193'});
 try{
  const p=await a.newPage(),q=await b.newPage(),email=randomUUID()+'@example.test';
  await login(p,email,'register');await expect(p).toHaveURL(/\/account$/);expect((await p.goto('/admin/access')).status()).toBe(404);
  await login(q,email,'recover');await expect(q).toHaveURL(/\/account$/);await p.goto('/account');await expect(p).toHaveURL(/\/signin\?/);
 } finally{await a.close();await b.close();}
});

const matrices=[
 {name:'public',routes:['/','/residential','/contact']},
 {name:'prospect',routes:['/onboarding','/onboarding/residential','/onboarding/applications','/onboarding/invitation']},
 {name:'tenant',routes:['/tenant','/tenant/new','/tenant/tenancies','/tenant/documents','/tenant/help','/tenant/requests/'+sampleId('request')]},
 {name:'owner',routes:['/client','/client/properties','/client/properties/'+sampleId('courtyard'),'/client/services','/client/requests','/client/tenancies','/client/documents','/client/approvals']},
 {name:'operations',routes:['/admin','/admin/requests','/admin/properties','/admin/properties/'+sampleId('courtyard'),'/admin/schedule','/admin/approvals','/admin/documents','/admin/requests/'+sampleId('request')]},
 {name:'administrator',routes:['/admin/access']},
 {name:'assessor',routes:['/admin/applications']}
];
for(const group of matrices)test('responsive accessible page families: '+group.name,async({browser},info)=>{
 test.setTimeout(180000);
 const context=await browser.newContext({baseURL:'http://127.0.0.1:5193'});
 try{
  const page=await context.newPage();
  if(group.name!=='public')await login(page,group.name+'@example.test','signin',staffProfiles.includes(group.name));
  for(const route of group.routes){
   const res=await page.goto(route);expect(res?.status(),route).toBe(200);
   await expect(page.locator('main').first()).toBeVisible();
   for(const width of [390,768,1280]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' @ '+width).toBe(true);
    if(width!==768){
     const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
     expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),route+' @ '+width).toEqual([]);
     const filename=(route.replaceAll('/','_')||'home')+'-'+width+'.png';
     await page.screenshot({path:info.outputPath(filename),fullPage:true,animations:'disabled'});
    }
   }
  }
 }finally{await context.close();}
});

test('onboarding wizard is responsive and preserves the synthetic draft',async({browser},info)=>{
 test.setTimeout(120000);
 const context=await browser.newContext({baseURL:'http://127.0.0.1:5193',viewport:{width:390,height:900}});
 try{
  const page=await context.newPage();await login(page,'owner@example.test');
  await page.goto('/onboarding/residential');
  await page.getByRole('button',{name:'Create draft'}).click();
  await page.getByLabel('Relationship *',{exact:true}).selectOption('owner');
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByLabel('Engagement *',{exact:true}).selectOption('register');
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByLabel('Customer name *',{exact:true}).fill('Synthetic acceptance customer');
  for(const width of [390,768,1280]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   if(width!==768){
    const a11y=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    expect(a11y.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
    await page.screenshot({path:info.outputPath('onboarding-wizard-'+width+'.png'),fullPage:true,animations:'disabled'});
   }
  }
  await page.getByRole('button',{name:'Save and exit'}).click();
  await page.getByRole('link',{name:'Continue application'}).click();
  await expect(page.getByLabel('Customer name *',{exact:true})).toHaveValue('Synthetic acceptance customer');
 }finally{await context.close();}
});
