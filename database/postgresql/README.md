# Production workspace migrations

Apply `001_onboarding.sql` then `002_workspaces.sql` once to the same PostgreSQL database using a migration owner. Each file runs in a transaction. They create the `onboarding` and `portal` schemas. Neither file imports historical customer data or grants an account access. Use a separate restricted database role for the running application.

The [unified production guide](../../docs/UNIFIED_PRODUCTION.md) describes identity, property assignments, provider configuration, migration and rollback. `verify_onboarding.sql` rehearses the original onboarding constraints. GitHub runs the shared-workspace acceptance suite against disposable PostgreSQL.
