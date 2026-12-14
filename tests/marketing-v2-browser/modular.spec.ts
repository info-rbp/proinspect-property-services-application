import { test, expect } from '@playwright/test';
import { MODULAR_DESIGNS, modularDesignPath } from '../../packages/marketing/modular-vikal';
import { VIKAL_MODEL_MEDIA, VIKAL_MEDIA_ASSETS } from '../../packages/marketing/modular-media';
import { V2_PAGES, v2Children } from '../../packages/marketing/public-sitemap-v2';

test('Modular catalogue, model pages and Build to Rent render at mobile and desktop widths',async({page,request})=>{
  test.skip(true,'Modular public pages are archived during the residential launch; retain the original acceptance test for reactivation.');
  test.setTimeout(180000);
  for(const p of V2_PAGES.filter(p=>p.ref.startsWith('7.')&&p.mode==='review')){
    const res=await request.get(p.path);
    expect(res.status(),p.path).toBe(200);
    expect(res.headers()['x-robots-tag'],p.path).toContain('noindex');
    expect(await res.text(),p.path).toContain('data-sitemap-ref="'+p.ref+'"');
  }
  const alias=await request.get('/modular/enquire-now',{maxRedirects:0});
  expect(alias.status()).toBe(302);
  expect(alias.headers().location).toBe('/contact');
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:900});
    await page.goto('/modular');
    await expect(page.locator('main h1')).toHaveCount(1);
    const section=page.locator('[data-sitemap-section="7"]');
    await expect(section).toHaveCount(1);
    expect(await section.locator('h3').allTextContents()).toEqual(v2Children('7').map(p=>p.title));
    await expect(page.locator('[data-public-band="modular-catalogue"] .pi-solution-tile')).toHaveCount(9);
    await expect(page.locator('[data-public-band="modular-catalogue"] img[data-vikal-asset]')).toHaveCount(9);
    await page.goto('/modular/modular-designs');
    await expect(page.locator('[data-sitemap-section="7.2"] #modular-range .pi-solution-tile')).toHaveCount(9);
    for(const m of MODULAR_DESIGNS){
      await page.goto(modularDesignPath(m));
      const detail=page.locator('[data-modular-page="design"]');
      await expect(detail.locator('h1')).toHaveText(m.name);
      const media=VIKAL_MODEL_MEDIA[m.ref];
      await expect(detail.locator('[data-public-band="modular-hero"] img')).toHaveAttribute('src',media.hero.path);
      await expect(detail.locator('.pi-vikal-gallery img')).toHaveCount(media.gallery.length);
      await expect(detail.locator('.pi-vikal-plan img')).toHaveCount(media.plans.length);
      for(const a of media.plans)await expect(detail.locator('.pi-vikal-plan a[href="'+a.path+'"]')).toHaveCount(1);
      expect(await detail.locator(':scope > [data-public-band]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-public-band')))).toEqual(['modular-hero','design-facts','design-plan','design-features','design-finishes','design-delivery','design-conversion']);
      await expect(detail.locator('[data-public-band="design-plan"] a[href="'+m.source+'"]')).toHaveCount(1);
      await expect(detail.locator('a[href*="/contact?topic="]').first()).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),m.name+' '+width).toBe(true);
    }
    await page.goto('/modular/buy-to-rent-with-proinspect');
    await expect(page.locator('main h1')).toHaveText('Build to Rent with ProInspect');
    await expect(page.locator('main')).toContainText('Concept under development');
    await expect(page.locator('main')).toContainText('may not cover acquisition');
    await expect(page.locator('main form, main a[href^="/book"], main a[href*="/checkout"]')).toHaveCount(0);
  }
});

test('all authorised Vikal assets are served as local, decodable image files',async({request,page})=>{
  test.setTimeout(180000);
  for(const a of VIKAL_MEDIA_ASSETS){
    const r=await request.get(a.path);
    expect(r.status(),a.id).toBe(200);
    expect(r.headers()['content-type'],a.id).toContain('image/webp');
    const bytes=await r.body();
    expect(bytes.subarray(0,4).toString(),a.id).toBe('RIFF');
    expect(bytes.subarray(8,12).toString(),a.id).toBe('WEBP');
  }
  await page.goto('/modular/modular-designs/petunia');
  const plan=page.locator('.pi-vikal-plan img').first();
  await plan.scrollIntoViewIfNeeded();
  await expect.poll(()=>plan.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBeTruthy();
});
