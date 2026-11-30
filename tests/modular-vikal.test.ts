import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULAR_DESIGNS, MODULAR_PROCESS, modularDesignPath, modularDesignFacts } from '../packages/marketing/modular-vikal.ts';
import { V2_PAGES, v2ByRef, v2ByPath, v2Children } from '../packages/marketing/public-sitemap-v2.ts';
import { VIKAL_MODEL_MEDIA, VIKAL_MEDIA_ASSETS } from '../packages/marketing/modular-media.ts';
import { editorialFor } from '../packages/marketing/v2-editorial.ts';

test('all nine Vikal designs use the registered Modular routes and supplier-specific data',()=>{
  assert.equal(MODULAR_DESIGNS.length,9);
  assert.equal(new Set(MODULAR_DESIGNS.map(m=>m.ref)).size,9);
  for(const m of MODULAR_DESIGNS){
    const p=v2ByRef(m.ref)!;
    assert.equal(p.type,'PT05-C');
    assert.equal(p.path,modularDesignPath(m));
    assert.equal(p.title,m.name);
    assert.equal(editorialFor(p)?.lead,m.summary);
    assert.ok(m.source.startsWith('https://www.vikalmodular.com.au/'));
    assert.ok(m.features.length>=3);
    assert.ok(modularDesignFacts(m).length>0);
  }
  assert.equal(MODULAR_DESIGNS[0].status,'coming-soon');
  assert.equal(MODULAR_DESIGNS.at(-1)?.status,'bespoke');
  assert.equal(MODULAR_DESIGNS.at(-1)?.area,undefined);
  assert.equal(MODULAR_PROCESS.length,5);
});
test('Modular retains the registered hierarchy and enquiry pathway',()=>{
  const pages=V2_PAGES.filter(p=>p.ref==='7'||p.ref.startsWith('7.'));
  assert.equal(pages.length,18);
  assert.equal(pages.filter(p=>p.mode==='review').length,16);
  assert.equal(v2Children('7').length,7);
  assert.equal(v2Children('7.2').length,9);
  assert.equal(v2Children('7.4').length,1);
  assert.equal(v2ByPath('/modular/enquire-now')?.href,'/contact');
  for(const p of pages.filter(p=>p.mode==='review')) assert.ok(editorialFor(p),p.ref);
});
test('Build to Rent keeps its existing route and communicates financial uncertainty',()=>{
  const p=v2ByRef('7.6')!;
  assert.equal(p.title,'Build to Rent with ProInspect');
  assert.equal(p.path,'/modular/buy-to-rent-with-proinspect');
  const d=editorialFor(p)!;
  assert.match(d.boundary,/may not cover acquisition/);
  assert.match(d.boundary,/No guaranteed income/);
});

test('approved Vikal assets are same-origin, unique, attributed and model-specific',()=>{
  assert.equal(Object.keys(VIKAL_MODEL_MEDIA).length,9);
  assert.equal(new Set(VIKAL_MEDIA_ASSETS.map(a=>a.id)).size,VIKAL_MEDIA_ASSETS.length);
  assert.equal(new Set(VIKAL_MEDIA_ASSETS.map(a=>a.source)).size,VIKAL_MEDIA_ASSETS.length);
  for(const m of MODULAR_DESIGNS){
    const assets=VIKAL_MODEL_MEDIA[m.ref];
    assert.ok(assets.gallery.length>=1);
    assert.ok(assets.gallery.includes(assets.hero));
    assert.equal(assets.plans.length>0,m.status==='standard',m.name);
    for(const a of [assets.hero,...assets.gallery,...assets.plans]){
      assert.match(a.path,/^\/marketing-media\/vikal\/[a-z0-9-]+\.webp$/);
      assert.match(a.source,/^https:\/\/www\.vikalmodular\.com\.au\/wp-content\/uploads\//);
      assert.ok(a.alt.length>10);
    }
    assert.ok(assets.plans.every(a=>a.kind==='plan'));
  }
  assert.equal(VIKAL_MEDIA_ASSETS.filter(a=>a.kind==='plan').length,11);
});
