# ProInspect — Production sitemap publication and integration audit

Owner instruction: publish the complete originally supplied V2 public marketing sitemap, retain Contact Us instead of Sign-Up/Sign-In, and limit the header to top-level navigation with no dropdowns.

## Coverage register

271 entries: original 273 less the two authentication children, with the gateway replaced by Contact Us. Forms and Notices original source references remain recorded in sourceRef. 208 editorial routes (the previous 207 plus a dedicated general Residential Offering at 2.1), 57 existing destination mappings, 6 shared aliases; 51 alias paths. All exact registered editorial/alias GET/HEAD routes are readable, including informational Commercial and Construction paths. No broad exception to residentialPublicResponse, no new private or operational API, payment product, pricing, catalogue, subscription entitlement or booking activation.

| Primary | Immediate sections |
| --- | ---: |
| Residential | 11 |
| Commercial | 9 |
| Co-Spaces | 9 |
| Maintenance | 6 |
| Construction | 5 |
| Modular | 7 |
| Tenants | 3 |
| Leasing | 4 |
| Subscriptions | 7 |
| Information | 5 |

The authoritative section order and names are V2_PAGES and v2Children in packages/marketing/public-sitemap-v2.ts. The shared landing directory sits immediately after each primary hero. Existing explanatory features, reports and FAQs remain supplementary; subordinate editorial and legacy landing pages expose their direct children. The listing directory retains five filters on one route and dynamic individual listing details rather than invented properties. Shared destinations and canonical redirects remain intact. Header: Home brand, 10 direct division links, Contact Us. Phone/tablet links wrap; no dropdown or hidden second-level menus.

## Integration and content audit

- Contact Us: existing signed enquiry gateway stays fail-closed. The production website currently lacks the configured trusted ingress, secret and backend token integration needed for safe server-side submission. When disabled, do not show a nonfunctional form or internal testing language. Provide a direct email link to the existing published address info@proinspect.systems; opens a mail client, not automatic sending or receipt confirmation. Online form remains available only when configured. Do not collect confidential tenant information by email.
- Discovery calls: 4.9 and 11.5.2 have distinct request actions with contextual enquiry subjects. No invented calendar availability; actual appointment confirmation remains with the team until an approved booking integration is established.
- Leasing: existing public residential feed, photo proxy, filters and individual property detail routes retained. Registration/application processing stays a separate operational workflow. Maintenance and tenant request pages are public guidance, not private requests. Do not send confidential details via general enquiries.
- Legal and statutory: retain draft status, official form reference and limitations; no invented approved legal terms or executable statutory forms. Modular model specs/images/prices must be verified; illustrative photos are not actual models. Commercial and proposed subscription pricing/availability subject to agreement. No paid-service activation.
- Transition: current production origin may use run.app; PLATFORM_ORIGIN remains existing operational proinspect.systems until separated. Avoid self-loop on domain cutover. Keep INDEXING_ENABLED=false until approved canonical domain transition. Editorial content remains noindex pending SEO/content review; this is separate from accessibility.
- Deployment: main merge may trigger configured Cloud Build source deployment, but does not prove the live Cloud Run revision changed. Verify deployed content, actual revision source and /api/health; update BUILD_SHA to actual deployment SHA if manually configured.

## Acceptance

Run production-mode container suite with MARKETING_V2_EXTERNAL=1 MARKETING_V2_PRODUCTION=1 pnpm test:marketing-v2. Verify every registered entry, redirects, filtered states, all editorial page IDs, exact parent-section order and links, flat header at 390 and 1280 px, discovery/email fallback, restricted private APIs/POSTs/legacy commercial booking paths, noindex transition and media delivery. Screenshots and route coverage report retained as CI artifacts. No live submissions or operational mutations.
