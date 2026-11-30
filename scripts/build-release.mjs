// Fingerprint the production inputs even when a source-triggered Docker build does not receive its Git SHA.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url)),
  files = [];
async function collect(path) {
  for (const e of await readdir(join(root, path), { withFileTypes: true })) {
    if (
      ['build', 'node_modules', '.react-router', '.wrangler', 'tests', '.tenant-local'].includes(
        e.name,
      )
    )
      continue;
    const next = path + '/' + e.name;
    if (e.isDirectory()) await collect(next);
    else if (
      e.isFile() &&
      !/apps\/marketing\/app\/components\/images\/(?:co-working|modular|innovation|subscription-care)(?:-small)?\.webp$/.test(
        next,
      )
    )
      files.push(next);
  }
}
for (const path of [
  'apps/marketing',
  'apps/workspaces',
  'apps/onboarding/public',
  'packages',
  'apps/tenant-portal',
])
  await collect(path);
files.push(
  'Dockerfile',
  'pnpm-lock.yaml',
  'package.json',
  'apps/admin/public/admin.css',
  'scripts/build-release.mjs',
  'scripts/deploy/optimise-rebuild-images.mjs',
);
const hash = createHash('sha256');
for (const path of files.sort()) {
  const bytes = await readFile(join(root, path));
  hash.update(path + '\0' + bytes.length + '\0').update(bytes);
}
const source = process.env.SOURCE_COMMIT || '';
if (source && !/^[a-f0-9]{40}$/.test(source)) throw Error('Invalid image source commit');
await writeFile(
  resolve(root, 'apps/marketing/build/server/release.json'),
  JSON.stringify({ release: 'Sprint-V.2', fingerprint: hash.digest('hex'), source }),
);
