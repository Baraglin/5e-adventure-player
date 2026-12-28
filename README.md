# 5e Adventure Player (5EAP)

**Live the Adventure.**

Free-to-play browser-based 5e roleplaying platform with automated Dungeon Master, solo and multiplayer sessions, persistent characters and administrator-published adventures.

The design calls for 5EAW PAP JSON to be transformed by an administrator-operated Claude Pro Project into validated declarative adventure matrices. Runtime requires no live generative AI.

Target stack: Cloudflare Workers, Durable Objects, R2 and Neon PostgreSQL. Codex owns CI/CD. Only main and development remote branches are permitted.

Status — [PAP compatibility audit](docs/contracts/PAP.md) and [approved AMP identity and contract design](docs/contracts/AMP.md) available. [AMP validation and qualification](docs/contracts/AMP.md#contract-checks-and-interpretation) are available. A [local solo reference](DEVELOPMENT.md#local-reference) exercises bounded integration. Complete rules and gameplay qualification remain pending.

- [System architecture](ARCHITECTURE.md) and [approved decisions](docs/architecture/DECISIONS.md)
- [Development guide](DEVELOPMENT.md) and [delivery roadmap](ROADMAP.md)
- [Product specification](PRODUCT.md)
- [Engineering constitution](CONSTITUTION.md)
- [Agent instructions](AGENTS.md)
- [Quality and documentation](QUALITY.md)
- [Operations](OPERATIONS.md)

The [mandatory SRD foundation](docs/srd/README.md) is in progress. Its completion gate precedes adventure runtime implementation.
