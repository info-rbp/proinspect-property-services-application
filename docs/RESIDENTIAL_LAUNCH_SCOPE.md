# Residential-first launch

Public offer: Residential property services, Co-Living and Leasing. Primary navigation: Residential, Co-Spaces (Co-Living only), Maintenance, Tenants, Leasing and Information. Contact Us, account access and existing residential subscription information remain available. Commercial, Construction, Modular, standalone Subscriptions and Co-Working are deferred. The complete V2 sitemap and existing components remain in source; V2_LAUNCH_PAGES selects the published scope. Deferred marketing URLs are unavailable rather than advertising services that are not in the launch. Existing transaction and access-control policies are unchanged. Leasing discovery filters residential and Co-Living, without widening the listing publication gate.

Reactivation: review and remove the relevant deferred refs and path gates, restore explicit marketing routes and promotional tiles from Git history, and re-run the existing archived section browser acceptance checks. This is a public website scope change, not approval to activate services, fees, paid subscriptions or listing types.

Deployment: this repository currently documents a Node/Cloud Run architecture. The existing Cloudflare Worker must be built and verified from its own compatible source and release pipeline; do not overwrite a deployed Worker with this Node build.
