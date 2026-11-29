import {test,expect} from '@playwright/test';
import {V2_PAGES} from '../../packages/marketing/public-sitemap-v2';
test('production keeps all review-stage pages unavailable and does not index the candidate',async({request})=>{
 test.skip(process.env.MARKETING_V2_PRODUCTION!=='1');
 test.setTimeout(300000);
 const pages=V2_PAGES.filter(p=>p.mode==='review');
 for(let i=0;i<pages.length;i+=6)await Promise.all(pages.slice(i,i+6).map(async p=>{
  const r=await request.get(p.path,{maxRedirects:0});
  expect.soft([404,410],p.path).toContain(r.status());
  expect.soft(r.headers()['x-robots-tag'],p.path).toContain('noindex');
 }));
 const robots=await request.get('/robots.txt');expect(await robots.text()).toContain('Disallow: /');
 const h=await request.get('/api/health');expect((await h.json()).environment).toBe('production');
});
