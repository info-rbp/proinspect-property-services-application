import { mkdirSync,writeFileSync } from 'node:fs';
import { test,expect } from '@playwright/test';
import { V2_PAGES,V2_ALIASES } from '../../packages/marketing/public-sitemap-v2';
test.describe.configure({mode:'serial'});
import { V2_EDITORIAL } from '../../packages/marketing/v2-editorial';
test('independent marketing server serves every authored review page without publishing it',async({request})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION==='1');
 test.setTimeout(300000);
 const pages=V2_PAGES.filter(p=>p.mode==='review');
 const evidence:{ref:string;path:string;status:number;noindex:boolean;matches:boolean}[]=[];
 for(let i=0;i<pages.length;i+=6){
  await Promise.all(pages.slice(i,i+6).map(async p=>{
   const response=await request.get(p.path);
   const html=await response.text();
   evidence.push({ref:p.ref,path:p.path,status:response.status(),noindex:(response.headers()['x-robots-tag']??'').includes('noindex'),matches:html.includes('data-sitemap-ref="'+p.ref+'"')});
   expect.soft(response.status(),p.path).toBe(200);
   expect.soft(response.headers()['x-robots-tag'],p.path).toContain('noindex');
   expect.soft(html,p.path).toContain('data-sitemap-ref="'+p.ref+'"');
   expect.soft(html,p.path).toContain('data-page-type="'+p.type+'"');
   expect.soft(html,p.path).toContain(V2_EDITORIAL[p.ref].lead.slice(0,35));
  }));
 }
 mkdirSync('artifacts',{recursive:true});
 writeFileSync('artifacts/marketing-v2-'+(process.env.MARKETING_V2_HOSTED==='1'?'hosted':'local')+'-routes.json',JSON.stringify(evidence,null,2));
});
test('every sitemap alias resolves to its registered canonical destination',async({request})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION==='1');
 test.setTimeout(180000);
 for(let i=0;i<V2_ALIASES.length;i+=6){
  await Promise.all(V2_ALIASES.slice(i,i+6).map(async p=>{
   const res=await request.get(p.path,{maxRedirects:0});
   expect.soft(res.status(),p.path).toBe(302);
   expect.soft(res.headers().location,p.path).toBe(p.href);
  }));
 }
});
test('mobile and desktop layouts show contact navigation and page-specific content',async({page})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION==='1');
 test.setTimeout(300000);
 const refs=['2.2.3','2.4.1','2.9.1.1','3.7.3','4.6.1.2','4.4.1','5.1','7.2.1','10.2.1','11.2.1','11.5.2'];
 mkdirSync('artifacts/marketing-v2-screenshots',{recursive:true});
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});
  for(const ref of refs){
   const p=V2_PAGES.find(p=>p.ref===ref)!;
   await page.goto(p.path);
   await expect(page.locator('main h1')).toHaveText(p.title);
   await expect(page.locator('.mkt-header-book')).toHaveAttribute('href','/contact');
   await expect(page.locator('.mkt-header-book')).toHaveText('Contact Us');
   await expect(page.locator('main')).toContainText(V2_EDITORIAL[ref].outcome);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),p.path+' '+width).toBe(true);
   if(process.env.MARKETING_V2_HOSTED==='1')await page.screenshot({path:'artifacts/marketing-v2-screenshots/'+ref+'-'+width+'.png',fullPage:true,animations:'disabled'});
  }
 }
});
test('standalone server excludes private API and does not invent listing availability',async({request})=>{
 const health=await request.get('/api/health');
 expect(health.ok()).toBeTruthy();
 expect((await health.json()).application).toBe('marketing');
 expect((await request.post('/api/auth/start',{data:{email:'synthetic@example.test'}})).status()).toBe(404);
 expect((await request.get('/api/staff/leasing')).status()).toBe(404);
 expect((await request.get('/services/commercial-property-inspection')).status()).toBe(410);
});

test('every registered canonical existing destination renders with a single main heading',async({request})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION==='1');
 test.setTimeout(180000);
 const paths=[...new Set(V2_PAGES.filter(p=>p.mode!=='review').map(p=>p.href.split('#')[0]))];
 for(let i=0;i<paths.length;i+=6){
  await Promise.all(paths.slice(i,i+6).map(async path=>{
   const res=await request.get(path);const body=await res.text();
   expect.soft(res.status(),path).toBe(200);
   expect.soft(body,path).toContain('Contact Us');
   expect.soft(body,path).toMatch(/<h1(?:\s|>)/);
  }));
 }
});
test('hosted preview identity, read-only status and production separation',async({request})=>{
 test.skip(process.env.MARKETING_V2_HOSTED!=='1'||process.env.MARKETING_V2_PRODUCTION==='1');
 const health=await request.get('/api/health'),body=await health.json();
 expect(body.application).toBe('marketing');
 expect(body.environment).toBe('staging');
 expect(body.source).toBe(process.env.GITHUB_SHA);
 expect((await request.get('/robots.txt')).headers()['x-robots-tag']).toContain('noindex');
 expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
 const contact=await request.get('/contact');
 expect(await contact.text()).toContain('The enquiry service is not configured in this environment');
 // No cross-origin requests with authenticated staging credentials.
});

test('server delivers client assets, hydration and rejects unsafe requests',async({page,request})=>{
 const r=await page.goto('/');expect(r?.ok()).toBeTruthy();
 const asset=await page.locator('script[type="module"][src]').evaluateAll(elements=>elements[0]?.getAttribute('src')??null);
 const scripts=await page.locator('script[type="module"]').count();expect(scripts).toBeGreaterThan(0);
 const image=page.locator('main img').first();await expect(image).toBeVisible();
 await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBeTruthy();
 const src=await image.getAttribute('src');if(src?.startsWith('/')){const media=await request.get(src);expect(media.ok()).toBeTruthy();expect(media.headers()['content-type']).toMatch(/^image\//);}
 if(asset?.startsWith('/'))expect((await request.get(asset)).ok()).toBeTruthy();
 const head=await request.head('/');expect(head.ok()).toBeTruthy();expect(await head.text()).toBe('');
 expect((await request.get('/api/staff/private')).status()).toBe(404);
 expect((await request.get('/assets/does-not-exist.js')).status()).toBe(404);
 expect((await request.post('/contact',{data:'x'.repeat(20001),headers:{'Content-Type':'application/x-www-form-urlencoded'}})).status()).toBe(413);
 const contact=await request.get('/contact');expect(contact.headers()['cache-control']).toContain('no-store');expect(await contact.text()).toContain('The enquiry service is not configured in this environment');
});
