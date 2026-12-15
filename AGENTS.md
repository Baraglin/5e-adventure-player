# Contributor policy

Follow the mandatory [token efficiency policy](CONSTITUTION.md#token-efficiency) for every task.

Before any work read CONSTITUTION.md, PRODUCT.md, QUALITY.md and OPERATIONS.md. Consult ARCHITECTURE.md and docs/architecture/DECISIONS.md for design authority, DEVELOPMENT.md for tooling and ROADMAP.md for slice scope. Owner authorization governs scope, commits and deployments. Codex owns engineering and CI/CD. Stop on conflicts.

Only main and development remote branches are allowed. Develop on development; promote qualified commits to main with owner authorization. Never publish temporary branches, force-push or rewrite history. No GitHub Actions or external CI.

Fix root causes. One authoritative owner per rule, state transition and policy. Preserve inward dependencies, explicit ports, security and transactional consistency. Remove superseded implementations; no silent fallbacks, test-only runtime paths or speculative abstractions. Changes must reach real consumers.

Run native Codex checks proportionate to impact; escalate for shared contracts, security, persistence and releases. Never weaken tests to pass. No production data in tests. Report exact commands, results, skips and blockers. Never claim deployment or availability without evidence.

Update current documentation in the same commit as behavior changes. Keep secrets, temporary files, generated evidence and private data outside Git. Do not provision resources, publish adventures or deploy without explicit authorization.
