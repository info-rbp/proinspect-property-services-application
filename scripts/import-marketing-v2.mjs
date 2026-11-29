import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const SOURCE='989d77cbf93a7dee2837022ba705cdfc6642a9d5';
const upstream=path.resolve(process.argv[2]??'');
const root=process.cwd();
assert.ok(upstream!==root&&existsSync(path.join(upstream,'.git')));
assert.equal(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),SOURCE);
assert.equal(process.env.GITHUB_REPOSITORY,'info-rbp/proinspect-property-services-application');
const src=p=>readFileSync(path.join(upstream,p),'utf8');
const put=(p,data)=>{const dest=path.join(root,p);mkdirSync(path.dirname(dest),{recursive:true});writeFileSync(dest,data);};
const replace=(s,from,to)=>{assert.ok(s.includes(from),'Expected exact source fragment: '+from.slice(0,150));return s.replace(from,to);};
const override=new Map();
let info=src('apps/marketing/app/routes/information.tsx');
info=info.replace(/^import .*from .*platform\/worker\/features\/.*;\r?\n/gm,'').replace(/^import \{runtimeContext\}.*;\r?\n/gm,'').replace(/^import type \{Env\}.*;\r?\n/gm,'');
info=replace(info,'export async function loader({ params,context }: LoaderFunctionArgs)', 'export async function loader({ params }: LoaderFunctionArgs)');
info=info.replace(/    const env=context\.get\(runtimeContext\)\.env as Env;[\s\S]*?    if\(approved\)return [^\n]+\n/,'    // No operational database; only labelled public review drafts are available.\n');
assert.ok(!info.includes('currentLegalDocument')&&!info.includes('managedPrivacyDocument')&&!info.includes('env.DB'));
info=replace(info,'legalApproved: PUBLIC_LEGAL_APPROVAL[legalKey].approved','legalApproved: false');
override.set('apps/marketing/app/routes/information.tsx',info);
let listing=src('apps/marketing/app/routes/leasing-index.tsx');
listing=listing.replace(/^import type \{ Env \}.*;\r?\n/gm,'').replace(/^import .*from .*platform\/worker\/features\/.*;\r?\n/gm,'');
listing=replace(listing,'as Env & { PLATFORM_ORIGIN?: string }','as Record<string,string>');
listing=replace(listing, " // The unified platform retains its original data access. The independent marketing\n // Worker has no database binding and uses only the existing public listing API.\n if(env.DB) rows=await publicListings(env) as unknown as typeof rows;\n else {\n   try {\n     rows=await fetchPublicMarketingListings(env.PLATFORM_ORIGIN,request.url);\n   }catch{unavailable=true;}\n }"," // Read-only published listing feed; never access the operational database.\n try { rows=await fetchPublicMarketingListings(env.PLATFORM_ORIGIN,request.url); }catch{unavailable=true;}");
listing=replace(listing,' let checks=0;\n','');
listing=replace(listing,'applicationReady=env.DB&&checks++<6?await rentalListingReady(env,p.slug):null;','applicationReady=null;');
assert.ok(!listing.includes('env.DB')&&!listing.includes('rentalListingReady'));
override.set('apps/marketing/app/routes/leasing-index.tsx',listing);
let worker=src('apps/marketing/worker/app.ts');
worker=replace(worker,"'../../platform/app/lib/public-routes'","'../../../packages/marketing/public-routes'");
override.set('apps/marketing/worker/app.ts',worker);
let sitemap=src('apps/marketing/app/routes/sitemap.ts');
sitemap=replace(sitemap,"'../../../platform/app/lib/public-routes'","'../../../../packages/marketing/public-routes'");
override.set('apps/marketing/app/routes/sitemap.ts',sitemap);
let policy=src('apps/platform/app/lib/public-routes.ts');
policy=policy.replaceAll('../../../../packages/domain/','../domain/').replaceAll('../../../../packages/marketing/','./');
override.set('packages/marketing/public-routes.ts',policy);
override.set('packages/database/context.ts',"import { createContext } from 'react-router';\n/** Marketing request context only. No operational database bindings. */\nexport const runtimeContext = createContext<{env: unknown;ctx: ExecutionContext;nonce: string}>();\n");
let crypto=src('packages/auth/crypto.ts');
override.set('packages/auth/crypto.ts',crypto.slice(0,crypto.indexOf('export function randomToken')));
let lease=src('packages/marketing/leasing.ts');
override.set('packages/marketing/leasing.ts','/** Public listing presentation helpers only; applicant and listing mutations stay on the platform. */\n'+lease.slice(lease.indexOf('export const handoffDisclaimer'),lease.indexOf('export const leasingEventKinds'))+lease.slice(lease.indexOf('export function safeApplicationUrl')));
let cfg=JSON.parse(src('apps/marketing/wrangler.jsonc'));
cfg.name='proinspect-property-services-local';
cfg.env['website-preview'].name='proinspect-property-services-preview';
cfg.env['website-preview'].vars.APP_ORIGIN='https://preview.example.invalid';
cfg.env['website-preview'].vars.MARKETING_ORIGIN='https://preview.example.invalid';
cfg.env['website-preview'].vars.PLATFORM_ORIGIN='https://proinspect.systems';
override.set('apps/marketing/wrangler.jsonc',JSON.stringify(cfg,null,2)+'\n');
let pw=src('playwright.marketing-v2.config.ts');
pw=replace(pw,"const preview='https://proinspect-website.delicate-dream-e4c9.workers.dev';","const preview=process.env.MARKETING_V2_PREVIEW_ORIGIN;\nif(hosted&&!preview)throw new Error('Set MARKETING_V2_PREVIEW_ORIGIN for an explicitly deployed preview.');");
override.set('playwright.marketing-v2.config.ts',pw);
let pkg=JSON.parse(src('package.json'));
pkg.name='proinspect-property-services-application';
pkg.scripts={dev:'pnpm --filter @proinspect/marketing dev',build:'pnpm --filter @proinspect/marketing build',typecheck:'tsc --noEmit',test:'node --experimental-strip-types --test tests/public-marketing-v2.test.ts','test:marketing-v2':'playwright test --config playwright.marketing-v2.config.ts',check:'pnpm typecheck && pnpm test && pnpm build'};
override.set('package.json',JSON.stringify(pkg,null,2)+'\n');
override.set('pnpm-lock.yaml',src('pnpm-lock.yaml').replace(/^  apps\/(?:platform|private-document-scanner): \{\}\r?\n\r?\n/gm,''));
const seeds=[
 '.gitignore','.node-version','.prettierrc.json','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','tsconfig.json',
 'apps/marketing/package.json','apps/marketing/react-router.config.ts','apps/marketing/vite.config.ts','apps/marketing/wrangler.jsonc',
 'apps/marketing/app/root.tsx','apps/marketing/app/entry.server.tsx','apps/marketing/app/routes.ts','apps/marketing/worker/app.ts',
 'packages/domain/virtual.d.ts','playwright.marketing-v2.config.ts','tests/public-marketing-v2.test.ts','tests/marketing-v2-browser/website.spec.ts',
 'scripts/deploy/optimise-rebuild-images.mjs','docs/PUBLIC_MARKETING_V2.md','docs/PUBLIC_WEBSITE_DESIGN_GUIDE.md','docs/REBUILD_HOME_IMAGERY.md'
];
for(const m of src('apps/marketing/app/routes.ts').matchAll(/['"](routes\/[^'"]+\.tsx?)['"]/g))seeds.push('apps/marketing/app/'+m[1]);
const allowed=p=>/^(?:apps\/marketing\/|packages\/(?:marketing|ui|domain|service-catalogue)\/|packages\/database\/context\.ts$|packages\/auth\/crypto\.ts$|docs\/|tests\/|scripts\/deploy\/optimise-rebuild-images\.mjs$)/.test(p)||seeds.includes(p);
const forbidden=p=>/\/(?:commercial-application|commercial-recipient|commercial-recover|commercial-start|commercial-session\.server|commercial-application-fields|leasing-cancel|leasing-property|open-home-check-in|rental-application|rental-package|rental-recipient-verify|rental-recover|rental-start|private-scan|managed-rental-policy|temporary-rental-policy)(?:\.tsx?|\/)/.test(p);
const done=new Set();
function add(p){
 p=path.posix.normalize(p);
 if(done.has(p))return;
 assert.ok(allowed(p)&&!forbidden(p),'Unexpected operational or out-of-scope import: '+p);
 const original=path.join(upstream,p);
 assert.ok(override.has(p)||existsSync(original)&&statSync(original).isFile(),'Missing source file: '+p);
 const bytes=override.has(p)?override.get(p):readFileSync(original);
 put(p,bytes);done.add(p);
 if(!/\.(?:ts|tsx|mjs)$/.test(p))return;
 const s=typeof bytes==='string'?bytes:bytes.toString('utf8');
 // Static import/export specifiers, side-effect imports, dynamic literal imports.
 const imports=[...s.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]|\bimport\s*['"](\.[^'"]+)['"]|\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g)].map(m=>m[1]??m[2]??m[3]);
 for(const spec of imports){
  const base=path.posix.normalize(path.posix.join(path.posix.dirname(p),spec.split('?')[0]));
  const candidates=[base,base+'.ts',base+'.tsx',base+'.mjs',base+'.json',base+'/index.ts',base+'/index.tsx'];
  const match=candidates.find(x=>override.has(x)||existsSync(path.join(upstream,x))&&statSync(path.join(upstream,x)).isFile());
  assert.ok(match,'Unresolved relative import '+spec+' in '+p);add(match);
 }
}
for(const seed of seeds)add(seed);
// Vite glob plus deterministic optimisation build inputs. Preserve exact tracked photographs.
for(const dir of ['apps/marketing/app/components/images','apps/marketing/app/routes/images']){
 for(const name of readdirSync(path.join(upstream,dir)))if(/\.(?:jpg|jpeg|webp|png|svg)$/i.test(name))add(dir+'/'+name);
}
assert.ok(done.has('packages/marketing/public-sitemap-v2.ts')&&done.has('packages/marketing/v2-editorial-other.ts')&&done.has('packages/marketing/v2-editorial-residential-commercial.ts'));
const sha=(p)=>execFileSync('git',['-C',upstream,'hash-object',p],{encoding:'utf8'}).trim();
const manifest={sourceRepository:'info-rbp/proinspect',sourceCommit:SOURCE,sourcePreviewEvidence:'https://github.com/info-rbp/proinspect/actions/runs/46255675236',copied:[...done].sort().filter(p=>!override.has(p)).map(p=>({path:p,sourceBlob:sha(p)})),adapted:[...done].sort().filter(p=>override.has(p)),excluded:['apps/platform','apps/private-document-scanner','operational database bindings','operational release workflows','private applicant and authentication routes','secrets and local data'],publication:'Review-stage content remains noindex and blocked in production; no deployment performed.'};
put('docs/IMPORT_MANIFEST.json',JSON.stringify(manifest,null,2)+'\n');
put('README.md',[
 '# ProInspect Property Services Application',
 '',
 'Independent public marketing website, imported from the accepted V2 preview source.',
 '',
 'Source: https://github.com/info-rbp/proinspect/commit/'+SOURCE,
 '',
 'Includes all 271 sitemap entries, 207 editorial review pages, 52 canonical redirects, the Contact Us conversion strategy, six-band service layouts, photographs, public property listing presentation and operational handoffs.',
 '',
 '## Local development',
 '',
 'Use Node.js 22 and pnpm 10.17.1. From the repository root:',
 '',
 '    pnpm install --frozen-lockfile',
 '    pnpm dev',
 '    pnpm check',
 '    pnpm exec playwright install chromium',
 '    pnpm test:marketing-v2',
 '',
 'Local website: http://127.0.0.1:5174. Build with pnpm build.',
 '',
 '## Boundaries and publication',
 '',
 'This repository contains the public website only. The operational application remains in info-rbp/proinspect. Legal drafts remain unapproved, public listing data is read-only, enquiry submission is disabled without explicitly configured credentials, and review pages are blocked in production. The existing Cloudflare website and domain are untouched. The preview configuration uses a distinct Worker name and placeholder origins to prevent accidental replacement of the existing preview.',
 '',
 'See docs/IMPORT_MANIFEST.json for exact source file hashes and migration adaptations; docs/PUBLIC_MARKETING_V2.md and docs/PUBLIC_WEBSITE_DESIGN_GUIDE.md retain upstream design context. The original design guide has historical account-registration references superseded by Contact Us.',
 '',
 'The import does not approve services, pricing, legal forms or new subscriptions, nor does it configure Cloudflare credentials or automatic deployment.'
].join('\n')+'\n');
console.log('Prepared '+done.size+' source/dependency files, including '+manifest.copied.filter(x=>/\.(jpg|webp|png|svg)$/i.test(x.path)).length+' exact image assets.');
