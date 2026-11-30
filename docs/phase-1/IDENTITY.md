# Identity and authority
All identities use issuer/subject, verified email, normal OIDC callback and scoped server-side authorization. Membership and business ownership alone are not permission grants. Staff require MFA. Access changes use CSRF and durable receipts.
| Profile | Scope |
| --- | --- |
| Prospect | Own onboarding and account |
| Owner / agency | Explicit client property grants; approvals and finance only if granted |
| Delegate | Explicit property grant and limited approval authority |
| Tenant | Active authorised tenancy; historical access governed by existing records |
| Operations | Explicit admin property permissions |
| Assessor | Intake assessment, not independent approval |
| Approver | Intake approval, not assessment |
| Finance | Explicit property finance permission |
| System administrator | Explicit global_authority plus separate property and organisation scopes |
| Scoped access administrator | Explicit access administrator and resource scopes; cannot suspend global accounts, revoke all sessions or assign intake authority |
005 defaults existing access administrators to non-global; synthetic seeding explicitly grants the development system administrator global authority. No live bootstrap is performed. A global administrator still needs resource scopes for property and organisation changes. No self-modification. Staff invitations require target binding, verified identity, expiry and MFA; withdrawal or revocation invalidates access. Test the normal identity browser journey and negative access suite. Future Phase 2 owns finer operational assignment and approval roles.
