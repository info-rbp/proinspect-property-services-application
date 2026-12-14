import { onboardingEntry } from '../packages/marketing/onboarding-entry.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { V2_PAGES,V2_ALIASES,V2_PRIMARY,v2ByRef,v2ReviewPath } from '../packages/marketing/public-sitemap-v2.ts';
import { V2_EDITORIAL } from '../packages/marketing/v2-editorial.ts';
test('V2 register has unique ids and routes, and every editorial page has relevant structured content',()=>{
 assert.equal(V2_PAGES.length,271);
 assert.equal(new Set(V2_PAGES.map(p=>p.ref)).size,V2_PAGES.length);
 assert.equal(new Set(V2_PAGES.map(p=>p.path)).size,V2_PAGES.length);
 for(const page of V2_PAGES){
  if(page.parent)assert.ok(v2ByRef(page.parent),page.ref);
  assert.ok(page.href.startsWith('/')&&!page.href.startsWith('//'),page.ref);
  if(page.mode==='alias')assert.ok(V2_PAGES.some(p=>p.path===page.href&&p.mode==='review'),page.ref);
 }
 const review=V2_PAGES.filter(p=>p.mode==='review');
 assert.equal(review.length,208);
 assert.deepEqual(Object.keys(V2_EDITORIAL).sort(),review.map(p=>p.ref).sort());
 assert.equal(new Set(review.map(p=>V2_EDITORIAL[p.ref].lead)).size,review.length);
 for(const p of review){
  const d=V2_EDITORIAL[p.ref];
  assert.ok(d.lead.length>=45&&d.activities.length>=3&&d.outcome.length>=25&&d.prepare.length>=25&&d.boundary.length>=25,p.ref);
  assert.ok(v2ReviewPath(p.path));
 }
 assert.equal(v2ByRef('12')?.href,'/contact');
 assert.ok(V2_PRIMARY.every(p=>p.type.startsWith('PT02')));
 assert.ok(V2_ALIASES.every(p=>p.path!==p.href));
});

test('residential offering has its own canonical page and all header items remain top-level',()=>{
 const p=v2ByRef('2.1')!;assert.equal(p.href,p.path);assert.equal(p.mode,'review');
 assert.equal(V2_PRIMARY.length,10);assert.deepEqual(V2_PRIMARY.map(p=>p.ref),['2','3','4','5','6','7','8','9','10','11']);
 assert.equal(V2_ALIASES.length,51);
});

test('onboarding entry is staging only and forwards no arbitrary query data',()=>{
 const target=new URL('https://onboarding-staging.example.com');
 assert.deepEqual(onboardingEntry('staging',target,'https://marketing.example.com/onboarding?sector=co-living&returnTo=https://evil.example&token=do-not-forward'),{status:302,location:'https://onboarding-staging.example.com/co-living'});
 assert.equal(onboardingEntry('production',target,'https://marketing.example.com/onboarding').status,404);
 assert.equal(onboardingEntry('staging',null,'https://marketing.example.com/onboarding').status,503);
 for(const sector of ['//evil.example','__proto__','https://evil.example','../contact',''])assert.equal(onboardingEntry('local',target,'http://localhost/onboarding?sector='+encodeURIComponent(sector)).status,400);
});

test('onboarding service deep links are allowlisted interest only',()=>{const target=new URL('https://onboarding-staging.example.com');assert.deepEqual(onboardingEntry('staging',target,'https://marketing.example.com/onboarding?sector=residential&service=routine-inspection&token=do-not-forward'),{status:302,location:'https://onboarding-staging.example.com/residential?service=routine-inspection'});assert.equal(onboardingEntry('staging',target,'https://marketing.example.com/onboarding?sector=commercial&service=routine-inspection').status,400);});

import { V2_LAUNCH_PRIMARY, V2_LAUNCH_PAGES, v2LaunchChildren, isLaunchArchivedPath } from '../packages/marketing/public-sitemap-v2.ts';
test('residential launch preserves the full archive but exposes only six primary sections',()=>{
 assert.deepEqual(V2_LAUNCH_PRIMARY.map(p=>p.title),['Residential','Co-Spaces','Maintenance','Tenants','Leasing','Information']);
 assert.equal(V2_PAGES.length,271);
 for(const path of ['/commercial','/construction','/modular/modular-designs','/subscriptions','/co-spaces/co-working','/co-spaces/onboarding-process/co-working-onboarding-process','/information/help-centre/commercial-help-centre'])assert.ok(isLaunchArchivedPath(path),path);
 for(const path of ['/residential','/residential/subscriptions','/co-living','/co-spaces/co-living','/leasing','/maintenance','/tenants','/information','/subscription-terms','/commercial-application/recover','/account'])assert.ok(!isLaunchArchivedPath(path),path);
 assert.ok(v2LaunchChildren('4').every(p=>p.ref!=='4.3'));
 assert.ok(V2_LAUNCH_PAGES.every(p=>!isLaunchArchivedPath(p.path)));
});
