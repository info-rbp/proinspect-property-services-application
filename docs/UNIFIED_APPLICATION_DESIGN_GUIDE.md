# ProInspect unified application design guide
Status: development governing standard. Preserve the public editorial identity and existing route structure. This guide supplements, not replaces, PUBLIC_WEBSITE_DESIGN_GUIDE.md.

| Page family | Implementation and rules |
| --- | --- |
| Public editorial / landing / support | Existing React Router components and home-derived editorial system; preserve established content, responsive hero and navigation. |
| Public transactional | Focused task, explicit labels, validation and confirmation; no unrelated promotional panels. |
| Onboarding | Existing conditional wizard, resumable steps, progress and review; use shared shell outside wizard. |
| Account | Single-column shell, sign-in and verified identity, workspace choice only for actual grants. |
| Operational dashboard | Shared shell, page heading, metrics and prioritised record panels. |
| Register | Search/filter form, list or semantic table, status text, record links, empty state. |
| Detail / property workspace | Page heading, summary definition list, scoped related records, explicit actions. |
| Workflow / approval | Labelled fields, clear consequences, server-side permissions, CSRF and nonce, feedback and confirmation. |
| Documents and communications | Private authorised links, quarantined evidence not downloadable, chronological messages, no sensitive text in notifications. |

## Tokens and primitives
The private shell loads apps/admin/public/admin.css then apps/workspaces/workspace.css. Use existing navy #203440, teal #076c78, background #f5f7f7, line #dce4e6, muted #526873, white, amber #805719 and green #285d3d. System font 14px/1.5; existing heading scale. Shared spacing uses --space-1 through --space-4, control minimum 44px and existing 5px/7px control/panel radii. Public tokens remain governed separately.
Use shell, panel, rowsView, dataTable, status, feedback, empty, textField, select, form and link from apps/workspaces/views.mjs. Render untrusted strings through esc; never interpolate unchecked HTML. Forms use POST, CSRF, nonce, and revision where applicable. Prefer existing semantic lists for small/mobile registers; wide tables use labelled scroll regions and column headers. Status always has text; colour is supplementary. Error feedback is an alert, normal feedback a status. Keep permissions enforced server-side.
## Navigation and accessibility
Preserve seven client, seven core admin, four tenant and two onboarding destinations, with permission-dependent admin items. Mark exact page and parent location, expose skip link and main landmark. Account/sign-out are separate. Responsive wrapping at narrow widths, no horizontal page overflow, visible keyboard focus, reduced motion support. On errors provide a clear explanation and safe return; do not reveal unauthorised record existence. Empty results are not errors. For asynchronous interactions use disabled controls, descriptive pending text and aria-busy; never falsely report success.
## Acceptance
Use tests/foundation/design.test.mjs for shared semantic and escaping contracts, identity.spec.mjs for responsive/accessibility checks and existing public, admin, tenant and unified browser suites. Expand representative authenticated page coverage as each module is implemented. Do not redesign marketing pages or replace established components solely to achieve uniformity.
