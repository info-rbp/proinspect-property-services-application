/** Materialise the approved supplier images at build time. The production site
 * serves only local static media, never a third-party image request or proxy.
 * A previously materialised, valid WebP may be retained in the source tree.
 * A missing or invalid source fails the build rather than shipping broken plans. */
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { VIKAL_MEDIA_ASSETS } from '../../packages/marketing/modular-media.ts';

const root = new URL('../../apps/marketing/public/marketing-media/vikal/',import.meta.url);
const reportDir = new URL('../../artifacts/modular-media/',import.meta.url);
const maxBytes = 24 * 1024 * 1024;
await mkdir(root,{recursive:true});
await mkdir(reportDir,{recursive:true});

async function inspect(bytes){
  const meta=await sharp(bytes,{limitInputPixels:40_000_000}).metadata();
  if(!meta.width||!meta.height||!['jpeg','png','webp'].includes(meta.format))throw Error('Invalid image data');
  return meta;
}
async function download(asset){
  const url=new URL(asset.source);
  if(url.origin!=='https://www.vikalmodular.com.au'||!/^\/wp-content\/uploads\/2026\/\d{2}\/[a-z0-9_.-]+\.(png|jpe?g|webp)$/i.test(url.pathname)||url.search||url.hash)throw Error('Source outside supplier allowlist');
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{Accept:'image/webp,image/png,image/jpeg','User-Agent':'ProInspect authorised marketing asset importer'}});
  if(!response.ok||!/^image\/(jpeg|png|webp)(?:;|$)/i.test(response.headers.get('content-type')??''))throw Error('Supplier response: '+response.status+' '+response.headers.get('content-type'));
  if(Number(response.headers.get('content-length')??0)>maxBytes||!response.body)throw Error('Missing or oversized source');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.byteLength;if(size>maxBytes)throw Error('Source exceeds size limit');chunks.push(Buffer.from(chunk));}
  const original=Buffer.concat(chunks);await inspect(original);
  // Preserve floor-plan aspect ratio and linework; no cropping or overlays.
  const output=await sharp(original,{limitInputPixels:40_000_000}).rotate()
    .resize({width:asset.kind==='plan'?3000:1600,withoutEnlargement:true})
    .webp(asset.kind==='plan'?{lossless:true,effort:4}:{quality:85,effort:4}).toBuffer();
  const meta=await inspect(output);
  return {output,meta,sourceSha256:createHash('sha256').update(original).digest('hex')};
}
async function materialise(asset){
  if(!/^[a-z0-9-]+$/.test(asset.id)||asset.path!=='/marketing-media/vikal/'+asset.id+'.webp')throw Error('Invalid asset ID');
  const file=new URL(asset.id+'.webp',root);
  try{
    const output=await readFile(file),meta=await inspect(output);
    if(meta.format!=='webp')throw Error('Not a WebP');
    return {id:asset.id,source:asset.source,path:asset.path,kind:asset.kind,width:meta.width,height:meta.height,bytes:output.length,sha256:createHash('sha256').update(output).digest('hex'),retained:true};
  }catch{}
  let failure;
  for(let attempt=0;attempt<2;attempt++){
    try{
      const {output,meta,sourceSha256}=await download(asset);
      const temp=new URL(asset.id+'.tmp',root);await writeFile(temp,output);await rename(temp,file);
      return {id:asset.id,source:asset.source,path:asset.path,kind:asset.kind,width:meta.width,height:meta.height,bytes:output.length,sha256:createHash('sha256').update(output).digest('hex'),sourceSha256};
    }catch(e){failure=e;}
  }
  throw Error(asset.id+' ('+asset.source+'): '+failure?.message);
}
const records=[];
for(let i=0;i<VIKAL_MEDIA_ASSETS.length;i+=5){
  const results=await Promise.allSettled(VIKAL_MEDIA_ASSETS.slice(i,i+5).map(materialise));
  const failed=results.filter(r=>r.status==='rejected');
  if(failed.length)throw new Error(failed.map(r=>String(r.reason)).join('\n'));
  records.push(...results.map(r=>r.value));
}
await writeFile(new URL('manifest.json',reportDir),JSON.stringify({source:'Vikal Modular',permission:'Confirmed by ProInspect project owner, 30 November 2026',assets:records},null,2)+'\n');
console.log('Vikal media: '+records.length+' locally served images and plans; '+records.reduce((sum,r)=>sum+r.bytes,0)+' bytes.');
