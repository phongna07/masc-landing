# Repository Guidelines

## Command rules

- Run project commands from the repository root (`git rev-parse --show-toplevel`). The checkout path differs between machines, so do not hardcode it.
- This is a pnpm workspace. Use pnpm; do not substitute npm, yarn, bun, or npx. The version is pinned by `packageManager` in the root package.json.
- Do not guess package scripts. Read the root and owning package's package.json, then use one of the commands documented below.
- Database changes are pre-authorized; see [Database access](#database-access).

## Runtime setup

Node.js 22 or newer and the pinned pnpm are required. Check with `node --version` and `pnpm --version`.

- If pnpm is missing, activate the pinned version with `corepack enable pnpm`. If Corepack would write to a system directory, add `--install-directory` with the directory containing the active `node`.
- If Node.js itself is missing, report it instead of installing it system-wide.
- On WSL, node and pnpm must be Linux installations. If either resolves under /mnt/c/, report it; do not use Windows executables from WSL.

## Workspace map

The workspace includes each immediate subdirectory of apps/ and packages/.

- **apps/web** (package name **web**): Next.js 16 App Router application. Routes and route handlers are in src/app, app-only components in src/components, translations in messages, and images/fonts in src/assets.
- **apps/pdf-exporter** (**pdf-exporter**): Node.js background worker that claims export jobs from the database and streams submission ZIP archives to R2. Deployed through render.yaml.
- **packages/ui** (**@masc-landing/ui**): shared shadcn/Tailwind components, hooks, utilities, and global styles. It exports source files directly; there is no separate UI build output.
- **packages/api** (**@masc-landing/api**): tRPC context, routers, registration/round business rules, ticketing and payments, email delivery, and R2 file operations.
- **packages/auth** (**@masc-landing/auth**): Better Auth setup backed by the database package.
- **packages/db** (**@masc-landing/db**): Drizzle/Neon database client, schema files in src/schema, and migrations in src/migrations.
- **packages/env** (**@masc-landing/env**): validated server and browser environment variables through the ./server and ./web exports.
- **packages/config** (**@masc-landing/config**): shared strict TypeScript configuration.

Import app code through **@/** and shared code through public workspace exports such as **@masc-landing/ui**. Do not reach into another package through relative paths or unexported internals.

## Install and development commands

~~~bash
pnpm install --frozen-lockfile   # install without changing the lockfile
pnpm install                     # install after changing dependencies; keep pnpm-lock.yaml in sync
pnpm dev:web                     # web app on http://localhost:3000 (long-running)
~~~

Run long-running commands in the background. For package-scoped work use `pnpm --filter PACKAGE_NAME` with a package name from the workspace map, not a directory name.

### Environment variables

Local values belong in the gitignored apps/web/.env; apps/web/.env.example documents every variable. If required values are missing, report that clearly. Do not create fake secrets, commit an .env file, print secret values, or bypass validation with SKIP_ENV_VALIDATION unless the user explicitly asks.

### PDF exporter

The exporter does not load an .env file itself, so pass one when running it locally:

~~~bash
pnpm --filter pdf-exporter build
node --env-file=apps/web/.env apps/pdf-exporter/dist/index.cjs
curl localhost:3001/health
~~~

It listens on port 3001, matching PDF_EXPORTER_URL. Rebuild and restart it after changing its source or DATABASE_URL. While running, it polls the active database every 5 seconds, processes pending exports, and deletes expired ZIP archives from R2. Agents may start it when a task needs it.

## Database access

**The user has granted agents full permission to apply changes to both the development and production databases** configured by DATABASE_URL in apps/web/.env. This covers `pnpm db:migrate`, `pnpm db:push`, and direct SQL. No separate confirmation of the target is needed. The site is live: this database holds real registrations, personal data and paid orders. Before a change that deletes or rewrites existing rows, count the affected rows and confirm a backup or restore point exists.

apps/web/.env can hold two connection strings, one active and one commented out. Commands use the active one. Its comments may not say correctly which is which, so in your report, name the database host you changed (never the full URL).

Use the root scripts. They run with packages/db as the working directory, which matters because drizzle.config.ts loads ../../apps/web/.env. Do not run raw drizzle-kit from the repository root.

~~~bash
pnpm db:check      # read-only connection test
pnpm db:bootstrap  # empty database only: create the tables that predate the migrations, then run db:migrate
pnpm db:generate   # generate a migration from schema changes
pnpm db:migrate    # apply pending migrations to the active database
pnpm db:push       # reconcile the schema directly, without a migration
pnpm db:studio     # interactive browser; not part of validation
~~~

- After editing packages/db/src/schema/*, run db:generate, inspect the generated SQL, then apply it with db:migrate when the task needs it.
- Apply migrations before deploying the code that needs them.
- Prefer db:migrate over db:push so that the migration history stays accurate.
- Do not manually edit generated migration metadata. Commit schema changes and their migration/metadata files together.

## Coding and ownership conventions

Use strict TypeScript and match nearby formatting; tabs are common in TS/TSX. Components use PascalCase exports in kebab-case files, such as AuthForm in auth-form.tsx; functions and variables use camelCase.

Keep pages and layouts as Server Components unless hooks, browser APIs, or client-side state require "use client". Put reusable primitives in packages/ui and page-specific compositions in apps/web. Business rules and tRPC procedures belong in packages/api, authentication wiring in packages/auth, schema/query primitives in packages/db, and environment declarations in packages/env.

Before creating or changing UI, inspect existing components and comparable screens. Match the project's established visual style, including typography, spacing, colors, borders, and interaction patterns. Reuse existing components and their variants from packages/ui and apps/web wherever suitable instead of introducing duplicate components or a separate design style.

Colours and breakpoints are listed at the top of apps/web/src/styles/base.css; use those names instead of new values. CSS is loaded per group of pages from apps/web/src/styles/pages, and only base.css and shared.css load everywhere. The landing pages in src/app/(site) are static and get their language from the address, so they must not read cookies or headers. Everything else is in src/app/(app). Send client components their translations through `PageMessages`; `pnpm --filter web test` reports missing ones.

Use the existing Sonner integration and shared toast components for toast notifications and transient alerts. Display them at the bottom right of the screen (`position="bottom-right"`) and follow existing toast usage patterns.

User-facing text must be added to both apps/web/messages/en.json and apps/web/messages/vi.json. Follow these translation guidelines:

- Write Vietnamese copy for the context, audience, and purpose of each page using natural language appropriate for a Vietnamese website. Do not translate English into Vietnamese word for word.
- Individual Vietnamese entries may differ in wording and meaning from their English counterparts when that better serves the context; preserve essential facts, required actions, and interpolation placeholders.
- Keep English terms when a Vietnamese translation would feel unnatural or less appropriate. For example, retain "Dashboard", "Email" (do not translate it as "Thư"), and "Check-in" where suitable; "Timeline cuộc thi" may be more appropriate than "Lịch cuộc thi".
- Preserve brand names exactly, including "Marketing All-Star Challenge", "Hypernova", and "VinUni House of Marketers".

No formatter is configured, so avoid unrelated formatting churn.

## Validation and testing

Validate in proportion to the change, and report which commands ran. If one cannot run, report the exact blocker.

| Change | Run |
| --- | --- |
| Shared TypeScript or UI | Type check for the owning package and web |
| packages/api logic | API type check, API tests, and web type check |
| Next.js route, component, or config | Web type check, then the production build |
| Cross-package | Type checks for all touched packages and web, API tests, and the production build |
| Database schema | DB type check, db:generate, and inspection of the generated SQL |
| PDF exporter | Exporter type check, test, and build |

Independent checks can run in parallel. Do not run the web type check and the production build at the same time, because both use apps/web/.next/types.

### Type checks

~~~bash
pnpm check-types                       # every package and the web app
pnpm --filter PACKAGE_NAME check-types # one package: web, pdf-exporter, or an @masc-landing package
~~~

The web script generates next-env.d.ts and the route types first. A root-level `pnpm exec tsc --noEmit` does not check the web app.

### Lint

~~~bash
pnpm lint   # Biome, lint rules only
~~~

Biome's formatter is disabled on purpose. React dependency warnings are hidden by this command; run `pnpm exec biome lint` to see them.

### Tests

Tests use the Node.js test runner. No test reaches a real database, bucket or email provider: suites that need PostgreSQL build the real schema in memory with `createTestDatabase()` from `@masc-landing/db/test-database`.

~~~bash
# Every suite
pnpm test

# Full API suite
pnpm --filter @masc-landing/api test

# One API test file
pnpm --filter @masc-landing/api exec tsx --test --experimental-test-module-mocks src/configurable-rounds.test.ts

# Migrations on an empty database, Google sign-in, PDF exporter, translations and entrance info
pnpm --filter @masc-landing/db test
pnpm --filter @masc-landing/auth test
pnpm --filter pdf-exporter test
pnpm --filter web test
~~~

The API test script lists its files explicitly, so add each new API test file to the script in packages/api/package.json. Run the auth test after every Better Auth upgrade: new versions can require schema changes that types and the build do not catch.

GitHub Actions (.github/workflows/ci.yml) runs lint, type checks, tests and the production build on every pull request.

### Production build

~~~bash
CI=1 NEXT_TELEMETRY_DISABLED=1 pnpm --filter web exec next build --webpack
~~~

Always preserve CI=1, NEXT_TELEMETRY_DISABLED=1, and --webpack unless the user explicitly requests different build settings. The root `pnpm build` uses different settings and does not replace this command. The build requires the environment variables in apps/web/.env.

### Browser validation

Do not automatically open a browser session to validate visible UI changes; sessions are not expected to be logged in. Check desktop/mobile layouts, keyboard interaction, and both locales only when the user requests browser validation and provides or confirms a suitably authenticated session. Otherwise, report that it was not performed.

## Git and pull requests

Preserve unrelated working-tree changes. Never commit .env files, secrets, build artifacts, or ad hoc generated files. Recent history uses Conventional Commit prefixes such as feat:, fix:, style:, docs:, and chore:; use an imperative, focused subject and keep each commit cohesive.

Pull requests should explain the change and validation performed, link related issues, call out schema/environment changes, and include before/after screenshots for visible UI work.
