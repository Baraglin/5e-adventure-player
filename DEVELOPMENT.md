# Development guide

Recommendations for [the architecture](ARCHITECTURE.md). Only Ajv and its locked dependencies are currently used for local contract checks. Add tools only when a [slice](ROADMAP.md) consumes them. Pin compatible versions and lockfile, review licenses and maintenance, and use npm ci for repeatable builds.

| Area | Recommendation and verification gate |
| --- | --- |
| Language and build | Qualified Node.js 24 and npm 11 for local tooling. Strict TypeScript, ESM and tsc type checks. Vite for browser builds. Node APIs are not the Worker baseline. Pin a Workers compatibility date, generate binding types and test the actual bundle in workerd before enabling any Node compatibility flag |
| UI | Preact for small component bundles and responsive stateful views with semantic HTML. Prefer native forms and browser APIs. Check keyboard, touch, screen readers and hydration-free navigation |
| Server | Worker fetch handler and typed DO classes with SQLite-backed storage, hibernation API and direct private R2 bindings. Avoid a router framework until needed. Test alarms, transaction recovery and socket wake behavior |
| Data | @neondatabase/serverless HTTP for parameterized bounded operations. Use node-pg-migrate in Node only for ordered, reviewed migrations with history and locking. Verify PostgreSQL 18, driver transaction semantics, branch isolation, restore and rollback before adoption |
| Contracts | Ajv 2020 strict mode with offline schemas. Generate standalone validators at build time to avoid runtime code generation. Check Worker bundle size, integer precision, duplicate-key rejection before parsing and Unicode code-point canonicalization against upstream bytes. Keep semantic checks separate |
| PDF | Evaluate pdf-lib for standard AcroForm field extraction in an isolated browser worker. Verify maintenance, malicious inputs, size limits and template mappings. Reject XFA, encrypted and flattened sheets unless separately supported |
| Dice | Custom physics core with Three.js as an optional lazy WebGL renderer only. Test low-power devices, reduced motion and recorded replay. Decide on WASM only after profiling |
| Checks and release | Node test runner and strict assertions for pure logic, Workers Vitest pool for runtime bindings and Playwright for browser journeys. Verify tool peer versions against Node 24. Use pinned Wrangler for local simulation, build inspection and separately authorized deployments under [operations](OPERATIONS.md) |

## Intended layout

Start with one npm project. Create directories only with working consumers.

- `src/domain/` contains contracts, matrix, narrative, world, rules by edition, characters, combat and dice. Pure data and deterministic operations with explicit entropy inputs.
- `src/application/` coordinates use cases, authorization, session decisions and ports. Depends on domain.
- `src/worker/` wires HTTP, DO, R2 and Neon adapters to application ports. Keep bindings and private content server-only.
- `src/web/` consumes only public projection and command types from `src/protocol/`. No imports of server catalogues or hidden state.
- `contracts/`, `tools/`, `migrations/` and `tests/` hold versioned contracts, offline authoring and validation, database history and fixtures through browser journeys. Keep private adventures outside Git.

Enforce import boundaries and inspect browser artifacts for leaks. Codex runs focused local checks and records exact evidence under [quality policy](QUALITY.md). Reuse unchanged fixtures and test evidence within governance limits.

Build the [SRD foundation](docs/srd/README.md) separately from AMP-only checks. Keep pinned extraction dependencies and PDF caches outside runtime bundles. Only the edition needed by a consumer may be loaded. Never treat a partial development artifact as a deployable catalogue.
