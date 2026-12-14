import {test,expect} from '@playwright/test';
import {V2_PAGES,V2_LAUNCH_PAGES,V2_LAUNCH_PRIMARY,v2LaunchChildren,isLaunchPage} from '../../packages/marketing/public-sitemap-v2';
import {mkdirSync,writeFileSync} from 'node:fs';

test('production serves every registered sitemap entry and preserves indexing and transaction gates',async({request})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION!=='1');
 test.setTimeout(300000);
 const evidence:{ref:string;path:string;destination:string;status:number}[]=[];
 for(let i=0;i<V2_LAUNCH_PAGES.length;i+=6)await Promise.all(V2_LAUNCH_PAGES.slice(i,i+6).map(async p=>{
  const r=await request.get(p.path);const html=await r.text();
  evidence.push({ref:p.ref,path:p.path,destination:p.href,status:r.status()});
  expect.soft(r.status(),p.ref+' '+p.path).toBe(200);
  expect.soft(html,p.ref).toMatch(/<h1(?:\s|>)/);
  if(p.mode==='review')expect.soft(html,p.ref).toContain('data-sitemap-ref="'+p.ref+'"');
  expect.soft(r.headers()['x-robots-tag'],p.ref).toContain('noindex');
 }));
 mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/marketing-v2-production-coverage.json',JSON.stringify(evidence,null,2));
 for(const p of V2_PAGES.filter(p=>!isLaunchPage(p)))expect.soft((await request.get(p.path)).status(),p.path).toBe(404);
 const robots=await request.get('/robots.txt');expect(await robots.text()).toContain('Disallow: /');
 const h=await request.get('/api/health');expect((await h.json()).environment).toBe('production');
 for(const path of ['/services/commercial-property-inspection','/strata'])expect((await request.get(path)).status(),path).toBe(410);
 // Operational booking routes do not exist in the independent marketing router.
 expect((await request.get('/book/COM-123')).status()).toBe(404);
 for(const path of ['/api/auth/start','/api/staff/leasing','/api/public/enquiries'])expect((await request.post(path,{data:{synthetic:true}})).status(),path).toBe(404);
 for(const path of ['/commercial/property-inspections','/construction/how-it-works','/subscriptions'])expect([404,405]).toContain((await request.post(path,{data:{synthetic:true}})).status());
 const contact=await request.post('/contact',{headers:{Origin:'https://proinspect.systems','Content-Type':'application/x-www-form-urlencoded'},data:'name=synthetic'});expect(contact.status()).toBe(503);
});

test('flat header and each primary landing page expose exact sitemap children in order on desktop and phone',async({page})=>{
 test.setTimeout(300000);
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});
  for(const p of V2_LAUNCH_PRIMARY){
   await page.goto(p.href);
   const header=page.locator('.mkt-site-header');
   const nav=header.getByRole('navigation',{name:'Primary navigation'});
   await expect(nav.getByRole('link')).toHaveCount(6);
   expect(await nav.locator('a').evaluateAll(es=>es.map(e=>e.getAttribute('href')))).toEqual(V2_LAUNCH_PRIMARY.map(x=>x.href));
   for(const child of V2_LAUNCH_PRIMARY)await expect(nav.getByRole('link',{name:child.title,exact:true})).toBeVisible();
   await expect(header.locator('button,details,[aria-haspopup],.pi-nav-toggle,.pi-nav-submenu')).toHaveCount(0);
   await expect(header.getByRole('link',{name:'Contact Us',exact:true})).toHaveAttribute('href','/contact');
   const section=page.locator('[data-sitemap-section="'+p.ref+'"]');
   await expect(section,p.ref).toHaveCount(1);
   expect(await section.locator('h3').allTextContents()).toEqual(v2LaunchChildren(p.ref).map(x=>x.title));
   expect(await section.locator('a').evaluateAll(es=>es.map(e=>e.getAttribute('href')))).toEqual(v2LaunchChildren(p.ref).map(x=>x.href));
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),p.href+' '+width).toBe(true);
   if(process.env.MARKETING_V2_PRODUCTION==='1'){mkdirSync('artifacts/marketing-v2-screenshots',{recursive:true});await page.screenshot({path:'artifacts/marketing-v2-screenshots/production-header-'+p.ref+'-'+width+'.png',animations:'disabled'});}
  }
 }
});

test('subordinate directories expose exact children and discovery requests have usable email fallback',async({page})=>{
 test.setTimeout(300000);
 const groups=V2_LAUNCH_PAGES.filter(p=>p.parent!==null&&v2LaunchChildren(p.ref).length&&p.ref!=='9.1');
 for(const p of groups){
  await page.goto(p.href);
  const section=page.locator('[data-sitemap-section="'+p.ref+'"]');
  await expect(section,p.ref).toHaveCount(1);
  expect(await section.locator('h3').allTextContents(),p.ref).toEqual(v2LaunchChildren(p.ref).map(x=>x.title));
  expect(await section.locator('a').evaluateAll(es=>es.map(e=>e.getAttribute('href'))),p.ref).toEqual(v2LaunchChildren(p.ref).map(x=>x.href));
 }
 await page.goto('/leasing');await expect(page.locator('select[name="type"] option')).toHaveCount(3);
 for(const ref of ['4.9','11.5.2']){
  const p=V2_PAGES.find(x=>x.ref===ref)!;await page.goto(p.href);
  await page.getByRole('link',{name:'Request a discovery call',exact:true}).first().click();
  await expect(page.locator('[data-enquiry-channel="email"]')).toBeVisible();
  const email=page.getByRole('link',{name:'Email a discovery call request'});
  await expect(email).toHaveAttribute('href',/^mailto:info@proinspect\.systems\?subject=/);
  await expect(page.getByRole('button',{name:'Send enquiry'})).toHaveCount(0);
 }
 await page.goto('/contact');await expect(page.getByRole('link',{name:'Email ProInspect',exact:true})).toBeVisible();
});
