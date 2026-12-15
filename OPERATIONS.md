# Operations and native Codex CI/CD

GitHub stores source and release history. Codex owns all CI/CD, integration, native build/test qualification, release orchestration and production smoke verification. No GitHub Actions, external CI or mandatory Docker. Cloudflare hosts target runtime; Neon stores durable relational data; R2 stores content. Provider configuration and costs must be verified before provisioning.

Follow [system ownership and recovery](ARCHITECTURE.md) and [tooling guidance](DEVELOPMENT.md). Provider qualification does not prove deployment readiness.

Only main and development remote branches. Work against development; verify remote refs and clean status, inspect diff, run impact-based checks, commit and push authorized candidate to development. Release only with owner approval: qualify exact SHA, verify main ancestry and remote heads, fast-forward main without force, deploy that exact qualified source via Codex, verify deployed identity and smoke paths, record release/tag if authorized. Stop on divergence or failed gates. No automatic production publication from arbitrary pushes.

Separate staging and production resources, credentials and data. Use least privilege, secret bindings, migration compatibility, backups/recovery and rollback plan. Never expose secrets in logs. No live deployment, resource creation or adventure publication without explicit authorization. Report source integration, test qualification, deployment and observed availability separately. Missing provider access blocks only affected operations.

Codex startup must read root AGENTS.md and referenced policies, verify branch/remotes, toolchain and environment; no automatic destructive actions. Setup script and startup skill remain pending actual toolchain selection. No CI/CD implementation or provider deployment exists at bootstrap.
