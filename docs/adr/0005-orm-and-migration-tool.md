# 0005 - Data access and migration tool for apps/api

- Status: accepted (user decision 2026-11-28: Kysely + `pg`); evaluated using this project's needs only
- Date: 2026-11-28

## Context (this project only)
- PostgreSQL 17, schema fixed by the DBA as plain DDL in docs/data/schema.md. Migrations "must reproduce this DDL exactly". The DDL includes `CHECK` constraints, a partial unique index (one primary education entry), FKs (skills -> categories), all-or-none image checks and `UNIQUE (sort_order) DEFERRABLE INITIALLY DEFERRED`.
- Two roles (ADR 0002). The runtime role is read-only (`default_transaction_read_only = on`); the migrator role owns the schema.
- Use cases and their transaction needs:

| Use case | Statements | Required semantics | Isolation choice |
|---|---|---|---|
| U1 `GET /hero` | profile + primary `EDUCATION` career entry (dependent read) | both values from one snapshot | `REPEATABLE READ, READ ONLY` transaction, or one joined statement under `READ COMMITTED` |
| U2 `GET /tech-stack` | categories + skills | one snapshot (no skill of a category deleted mid-seed) | `REPEATABLE READ, READ ONLY` (or one statement) |
| U3 `GET /career`, `/projects` (`/story-passages` removed 2026-12-02, EOB-361) | single statement | statement-level consistency | `READ COMMITTED` (default) |
| U4 seed | clear flags, upsert x N tables, delete stale rows, deferred unique check at COMMIT | all-or-nothing; serialized against a concurrent Job | `READ COMMITTED` + `pg_advisory_xact_lock` (the lock removes concurrent writers, so `SERIALIZABLE` would only add retry handling without benefit) |
| U5 migration | DDL per migration | each migration atomic (PG DDL is transactional); reversible | one transaction per migration, `lock_timeout` set |

- Nest 11 with DI, `.entity.ts` / `.repository.ts` suffixes, OOP domain models and use cases (docs/rules/coding.md), explicit return types, no `any`.
- Security: programmatic migrations (no migration CLI in images, SR-K8S-4); raw SQL with interpolation banned by a lint/SAST rule (SR-API-6).
- Stack default is Drizzle; anything else is a deviation the user must approve.

## Evaluation
Ratings: ++ strong, + adequate, - weak or needs workarounds. Items marked "verify" must be confirmed against the pinned version during the foundation story.

| Criterion | Drizzle ORM + drizzle-kit | TypeORM 0.3 | Prisma | Kysely (query builder) |
|---|---|---|---|---|
| Atomic transactions around dependent calls | ++ `db.transaction(async (tx) => ...)`, rollback on throw, nested = savepoints | + `dataSource.transaction(...)` / QueryRunner. Pitfall: repositories injected by Nest do NOT join the transaction unless taken from `manager`, so atomicity can be lost without any error | + interactive `$transaction(async (tx) => ...)` with timeout; batch form for independent writes | ++ `db.transaction().execute(async (trx) => ...)`; controlled transactions with savepoints in recent versions (verify) |
| Isolation level per use case | ++ `{ isolationLevel, accessMode: 'read only', deferrable }` options | + level argument; `READ ONLY` needs a raw `SET TRANSACTION` | + `isolationLevel` option; no read-only access mode | ++ `.setIsolationLevel('repeatable read').setAccessMode('read only')` (verify on pinned version) |
| Constraint enforcement in schema/migrations (CHECK, partial unique, FK) | + `check()`, `.where()` partial indexes, FKs in the TS schema | + `@Check`, `@Index({ where })`, relations | - CHECK and partial indexes are not in the Prisma schema DSL: they need hand-edited SQL migrations the schema does not know about | ++ migrations are TS with the schema builder or raw `sql` DDL, so the DBA's DDL is pasted 1:1 |
| Deferrable constraints | - not expressible in the schema DSL (verify); needs custom SQL migrations, and the drizzle-kit snapshot does not know about them, so a later `generate` can silently re-emit them non-deferrable | + `deferrable` option on relations and, for Postgres, on `@Unique` (verify) | - not modeled; custom SQL only, invisible to the schema | ++ written directly in the DDL (builder `.deferrable().initiallyDeferred()` or `sql`) |
| Explicit transaction API ergonomics | ++ | + (the manager-vs-repository pitfall above) | + | ++ |
| Migration up/down | - forward-only (drizzle-kit generate/migrate); down is hand-written outside the tool | ++ class migrations with `up`/`down`, generated from entities, `transaction: 'each'`, programmatic `runMigrations` / `undoLastMigration` | - forward-only; down scripts produced manually with `migrate diff` | ++ built-in `Migrator` with `up`/`down`, `migrateToLatest` / `migrateDown`, programmatic, one transaction per migration on Postgres |
| Programmatic migrations (no CLI in images) | + `migrate()` from `drizzle-orm/node-postgres/migrator` | ++ `dataSource.runMigrations()` | - `prisma migrate deploy` is a CLI | ++ `Migrator` API |
| Type safety | ++ inferred from the TS schema | - QueryBuilder uses strings; relations are typed as loaded even when they are not | ++ generated client | ++ inferred from a `Database` interface (hand-written or generated); drift between the interface and the DDL must be tested |
| Nest fit | + custom provider (`DRIZZLE` token), no official module | ++ official `@nestjs/typeorm` | + documented `PrismaService` recipe | + custom provider (`KYSELY` token), no official module |
| coding.md fit (`.entity.ts`, `.repository.ts`, OOP domain) | + table objects in `*.table.ts`, domain classes in `*.entity.ts` | ++ decorator classes are the `.entity.ts`; matches the `typeorm-user.repository.ts` example literally | - `schema.prisma` DSL; entities are generated types | + domain classes in `*.entity.ts`, `kysely-*.repository.ts`, table types in `database.types.ts` |
| Runtime footprint / attack surface | + moderate | - heavy (reflect-metadata, many transitive deps) | - generated client plus engine/adapter; larger image | ++ no runtime dependency besides `pg` |
| In project or defaults | ++ stack default | - deviation | - deviation | - deviation |

Also considered: MikroORM (unit of work, up/down migrations, official Nest module). Rejected because unit-of-work and identity-map overhead buys nothing for a read-only API, and it is decorator-heavy like TypeORM.

## Options
### A. Kysely + `pg` (chosen)
Best on the ACID criteria: explicit transaction builder with isolation and access mode, every DBA constraint (including deferrable ones) expressed exactly, reversible migrations built in and run programmatically. Very high type safety and the smallest dependency tree.
- Costs: deviates from stack-defaults (Drizzle). No schema-diff migration generation: the DBA hand-writes each migration (already the working mode here). The `Database` type interface must be kept in sync, guarded by an integration test that introspects `information_schema` (or `kysely-codegen` as a dev dependency, which is a further new-library decision). Small custom Nest provider.
### B. TypeORM + @nestjs/typeorm
Best Nest and coding.md fit; true up/down migrations and deferrable support.
- Costs: weakest type safety; the transaction/repository pitfall needs a team rule (always `manager.getRepository` inside transactions, with a lint/review check); read-only transactions need raw SQL; heaviest runtime; deviates from defaults.
### C. Drizzle ORM + drizzle-kit (stack default)
Excellent types and transaction options; no deviation.
- Costs: no down migrations; deferrable unique constraints only through custom SQL that the drizzle-kit snapshot does not track (drift risk on exactly the constraints the seed depends on).
### D. Prisma
Not recommended: forward-only migrations, CHECK/partial/deferrable constraints outside the schema, CLI-based deploys, no read-only transactions.

## Decision
**A: Kysely + `pg`** (accepted). This is a recorded deviation from stack-defaults (Drizzle), approved by the user.
- Packages: `kysely`, `pg` (runtime); migrations use Kysely's built-in `Migrator` with `FileMigrationProvider` (or a static provider), run by the migrator image. The runtime image contains no migration code path. Any further library (`kysely-codegen`, a Nest wrapper module) is a new-library decision.
- Nest integration: a small `DatabaseModule` that provides two tokens, `KYSELY_RO` (API, read-only role, pool 5) and `KYSELY_OWNER` (migrator only, pool 2), each a `Kysely<IDatabase>` over `pg.Pool`. Destroyed in `onApplicationShutdown`.
- Types: `IDatabase` and one `I<Name>Table` interface per table, hand-written in `src/database/database.types.ts`, mirroring docs/data/schema.md. Drift is caught by the NFR-M5 introspection test.
- Each migration file exports `up` and `down` (`src/database/migrations/NNNN-<slug>.migration.ts`), with the DBA DDL embedded via the schema builder or `sql` templates. Postgres runs each migration in its own transaction.

### How docs/rules/coding.md naming applies with Kysely
| Role | File | Content |
|---|---|---|
| Domain entity (OOP) | `career-entry.entity.ts` | class `CareerEntry` with readonly properties and domain rules; no DB types |
| Repository port | `career-entry.repository.ts` | interface `ICareerEntryRepository` (returns entities) |
| Repository adapter | `kysely-career-entry.repository.ts` | class `KyselyCareerEntryRepository implements ICareerEntryRepository`; Kysely queries plus row -> entity mapping (the role suffix stays `.repository.ts`; the `kysely-` prefix names the technology, as `typeorm-user.repository.ts` does in coding.md) |
| Use case | `get-career.usecase.ts` | class `GetCareerUseCase`; owns the transaction for multi-read use cases (`REPEATABLE READ`, `READ ONLY`) via a small `ITransactionRunner` port, and the version -> mapper selection (ADR 0010) |
| Controller | `career.controller.ts` | GET only, `@Version('1')`, maps use-case output to the contract DTO |
| Table types | `database.types.ts` | `IDatabase`, `ICareerEntriesTable`, ... (`I` prefix, interfaces) |
| Migration | `0001-init.migration.ts` | `up` / `down` |
| Seed | `portfolio.seed.ts` (+ `seed-profile.type.ts` with `TSeedProfile`) | transaction, advisory lock, upsert/delete |

## Rejected alternatives
- **TypeORM:** best Nest/coding.md fit and real up/down migrations, but the weakest type safety, transactions silently bypassed by injected repositories, no first-class read-only transactions, and the heaviest runtime.
- **Drizzle (stack default):** forward-only migrations, and deferrable unique constraints only through custom SQL that the drizzle-kit snapshot does not track (drift risk on the constraints the seed relies on).
- **Prisma:** forward-only migrations, CHECK/partial/deferrable constraints outside the schema, CLI-based deploys, no read-only transactions.
- **MikroORM:** unit-of-work overhead with no benefit for a read-only API; decorator-heavy.

## Rules
- Migrations are run programmatically by the migrator image; the runtime image has no migration tooling.
- Use cases U1/U2 use one `REPEATABLE READ READ ONLY` transaction (or one statement); U4 uses one transaction with `pg_advisory_xact_lock` and deferred constraints.
- Raw SQL with interpolation is banned in `apps/api/src` by lint/Semgrep (`sql.raw`, `sql.lit`, `sql.id` with non-literal arguments, `pool.query` with template strings) (SR-API-6). Migrations are exempt and reviewed by the DBA.
- An integration test asserts that the migrated schema equals docs/data/schema.md (constraint names, deferrability, partial index predicate).

## Amendment 2026-11-29 (owner decision, story EOB-221, D-221-3)
Rule 1 changes: migrations and seed are compiled into the API image and run only by the migrator entrypoint with the owner credential; the API process never imports that code (unit test) and holds only the read-only credential. Exception to SR-K8S-4 recorded by Cybersec.
