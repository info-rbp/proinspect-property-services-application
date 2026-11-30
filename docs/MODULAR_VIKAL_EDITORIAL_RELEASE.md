# Vikal Modular editorial implementation — 30 November 2026

Authoritative repository: info-rbp/proinspect-property-services-application. This change ports only the relevant editorial implementation into the Google Cloud/Node application. The existing V2 sitemap already routes all 18 section entries. Preserve its flat primary navigation, immediate-child directory sections, canonical paths, noindex behaviour, enquiry configuration and operational boundaries. No Cloudflare code, deployment settings, payment, booking or private workspace changes.

## Content and design
- Dedicated landing, nine source-attributed model records, reusable seven-band design template, catalogue and five guidance pages.
- Vikal supplier imagery and published floor plans are approved for reproduction, as confirmed by the ProInspect project owner on 30 November 2026. Each design is mapped to the media actually published on its supplier page in packages/marketing/modular-media.ts. All imagery is attributed; design renders and marketing plans remain indicative, not construction documents. Baronia has no published final plan and bespoke designs have no fixed plan. Confirm final specifications, inclusions, lead times and pricing with Vikal.
- Baronia is coming soon; bespoke designs have project-specific specifications. Avoid unsupported commercial commitments. ProInspect is not a builder.
- Build to Rent is an expression-of-interest concept: customer acquisition, installation and a separately agreed rental/property management arrangement. Net rental income may contribute to the cost, not necessarily cover it. Funding, legal, ownership, project costs and rental terms remain open. Retain the sitemap reference and legacy URL.
- All enquiries use existing Contact Us routing (including email fallback if submission is not configured).

## Verification
Run the repository's existing pnpm check and marketing-v2 browser tests, including the new Modular regression tests. The Node/Google Cloud release process remains unchanged. Merging main does not establish live production deployment; compare the deployed source fingerprint and verify the pages after the authorised release.

## Supplier media provenance and build
The approved public supplier asset allowlist is in packages/marketing/modular-media.ts, with an original URL and descriptive alt text for each asset. Media is not drawn from private customer records. The owner's permission confirmation is the publication rights record; the source is Vikal's public model and project galleries. No logos or certification marks were added.

The marketing build imports missing assets from the exact allowlisted HTTPS URLs and encodes same-origin WebP files under apps/marketing/public/marketing-media/vikal/. Plans retain their aspect ratio and are encoded losslessly without cropping or overlays. Vite copies these into the release image; browsers do not fetch the supplier directly. The importer validates type, size and image decodability, and records source/output hashes and sizes in artifacts/modular-media/manifest.json. To avoid repeat dependency on supplier availability, retain the validated generated WebPs in the repository as an approved media snapshot after review. Until that snapshot exists, a clean build requires access to Vikal's asset host; an unavailable or invalid source fails the build rather than publishing broken imagery.

The ambiguous Iris.png and Bindi.png filenames are not used as plans; the explicitly identified Iris Retreat and Banksia floor plans are used instead.
