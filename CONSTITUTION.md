# Engineering constitution

## Authority
The sole owner approves product scope, material architecture changes, releases and expenditure. Codex owns implementation, integration, testing, release orchestration and production verification. Amendments require explicit owner approval.

## Engineering law
Production-grade, secure, maintainable and accessible implementation. Fix root causes. One authoritative domain owner; explicit contracts and inward dependencies. No duplicate engines, hidden fallback behavior, dead code, mock production paths, speculative infrastructure or undocumented technical debt. Prefer small coherent changes. Never fabricate evidence.

## Token efficiency
Token efficiency is mandatory in development and maintenance. Preserve correctness, security, maintainability, accessibility, documentation and required validation.

- **Context.** Read mandatory startup governance once per task. Retrieve only relevant source, contracts and direct consumers using targeted searches and line ranges. Reuse unchanged context. Expand only for concrete dependencies or failures. Avoid repeated summaries and explanations.
- **Implementation.** Make the smallest coherent root-cause fix. Reuse authoritative implementations. Avoid parallel mechanisms, speculative abstractions, unnecessary dependencies and unrelated refactoring. Prefer deterministic tools for repetitive work and batch independent operations when safe. Revise the hypothesis before retrying a failed approach.
- **Validation.** Apply QUALITY.md with the smallest sufficient impact-based checks. Escalate for shared contracts, security, persistence, concurrency, migrations and releases. Reuse evidence only with unchanged relevant inputs and environment. Avoid automatic full regression for isolated low-risk changes. Never weaken gates, suppress failures or skip required checks to save tokens.
- **Documentation.** Keep one authoritative location per policy and reference it elsewhere. Update only affected documentation. Keep it concise, current and actionable. Leave detailed history to Git.
- **Reporting.** Report changed files, validation evidence, blockers and next required action concisely. Omit full files, verbose logs and unchanged context unless requested. Never claim unverified success.

## Source control
Exactly two permitted remote branch names: main (qualified release baseline) and development (integration). No other remote branches, including Codex-generated branches. Local ephemeral refs may exist but must never be pushed. No force pushes, history rewrites or unauthorized deletion. Inspect remote heads and working tree before work. Integrate on development, qualify exact candidate, then fast-forward main when authorized; stop on divergence. No GitHub Actions or external CI. GitHub stores source and release history only.

## Architecture and data
Serverless target: Cloudflare Workers, Durable Objects for coordinated sessions, R2 for immutable adventure assets, Neon for durable relational records. Define one authoritative owner for each state; cross-store writes require idempotency, recovery and reconciliation. Server validates every command, authorization, rule and transition. Clients cannot author authoritative outcomes. Version contracts independently from releases. No executable code in adventure packages. Preserve active sessions on immutable adventure/rules versions.

## Security and licensing
Least privilege, secret bindings, separate environments, input validation, rate limits, secure sessions, admin authorization, privacy-by-design, data deletion and auditability. Never commit secrets or personal data. Use only cleared SRD and original/licensed assets with attribution; keep editions distinct. No unlicensed rulebook reproduction. Validate uploads and prevent spoiler leakage.

## Delivery
Every change includes applicable tests, current documentation and migration/recovery plan where relevant. Codex runs native CI/CD; no mandatory Docker or external CI. Never deploy, provision resources or publish content without owner authorization. Report validation, deployment and observed availability separately. Missing access is a blocker, not success.
