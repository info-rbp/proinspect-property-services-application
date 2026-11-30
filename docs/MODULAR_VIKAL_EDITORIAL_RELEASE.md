# Vikal Modular editorial implementation — 30 November 2026

Authoritative repository: info-rbp/proinspect-property-services-application. This change ports only the relevant editorial implementation into the Google Cloud/Node application. The existing V2 sitemap already routes all 18 section entries. Preserve its flat primary navigation, immediate-child directory sections, canonical paths, noindex behaviour, enquiry configuration and operational boundaries. No Cloudflare code, deployment settings, payment, booking or private workspace changes.

## Content and design
- Dedicated landing, nine source-attributed model records, reusable seven-band design template, catalogue and five guidance pages.
- Existing concept imagery is expressly illustrative; supplier photos and architectural drawings are linked, not reproduced. Confirm permission, actual plans, specifications, inclusions, lead times and pricing with Vikal before commercial publication.
- Baronia is coming soon; bespoke designs have project-specific specifications. Avoid unsupported commercial commitments. ProInspect is not a builder.
- Build to Rent is an expression-of-interest concept: customer acquisition, installation and a separately agreed rental/property management arrangement. Net rental income may contribute to the cost, not necessarily cover it. Funding, legal, ownership, project costs and rental terms remain open. Retain the sitemap reference and legacy URL.
- All enquiries use existing Contact Us routing (including email fallback if submission is not configured).

## Verification
Run the repository's existing pnpm check and marketing-v2 browser tests, including the new Modular regression tests. The Node/Google Cloud release process remains unchanged. Merging main does not establish live production deployment; compare the deployed source fingerprint and verify the pages after the authorised release.
