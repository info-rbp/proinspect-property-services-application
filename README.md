# ProInspect Property Services Application

Independent public marketing website, imported from the accepted V2 preview source.

Source: https://github.com/info-rbp/proinspect/commit/989d77cbf93a7dee2837022ba705cdfc6642a9d5

Includes all 271 sitemap entries, 207 editorial review pages, 52 canonical redirects, the Contact Us conversion strategy, six-band service layouts, photographs, public property listing presentation and operational handoffs.

## Local development

Use Node.js 22 and pnpm 10.17.1. From the repository root:

    pnpm install --frozen-lockfile
    pnpm dev
    pnpm check
    pnpm exec playwright install chromium
    pnpm test:marketing-v2

Local website: http://127.0.0.1:5174. Build with pnpm build.

## Boundaries and publication

This repository contains the public website only. The operational application remains in info-rbp/proinspect. Legal drafts remain unapproved, public listing data is read-only, enquiry submission is disabled without explicitly configured credentials, and review pages are blocked in production. The existing Cloudflare website and domain are untouched. The preview configuration uses a distinct Worker name and placeholder origins to prevent accidental replacement of the existing preview.

See docs/IMPORT_MANIFEST.json for exact source file hashes and migration adaptations; docs/PUBLIC_MARKETING_V2.md and docs/PUBLIC_WEBSITE_DESIGN_GUIDE.md retain upstream design context. The original design guide has historical account-registration references superseded by Contact Us.

The import does not approve services, pricing, legal forms or new subscriptions, nor does it configure Cloudflare credentials or automatic deployment.
