# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# LibreChat

## Project Overview

LibreChat is a monorepo with the following key workspaces:

| Workspace | Language | Side | Dependency | Purpose |
|---|---|---|---|---|
| `/api` | JS (legacy) | Backend | `packages/api`, `packages/data-schemas`, `packages/data-provider`, `@librechat/agents` | Express server — minimize changes here |
| `/packages/api` | **TypeScript** | Backend | `packages/data-schemas`, `packages/data-provider` | New backend code lives here (TS only, consumed by `/api`) |
| `/packages/data-schemas` | TypeScript | Backend | `packages/data-provider` | Database models/schemas, shareable across backend projects |
| `/packages/data-provider` | TypeScript | Shared | — | Shared API types, endpoints, data-service — used by both frontend and backend |
| `/client` | TypeScript/React | Frontend | `packages/data-provider`, `packages/client` | Frontend SPA |
| `/packages/client` | TypeScript | Frontend | `packages/data-provider` | Shared frontend utilities |

`@librechat/agents` (major backend dependency, same team) source is at `/home/danny/agentus`.

---

## Workspace Boundaries

- **All new backend code must be TypeScript** in `/packages/api`.
- Keep `/api` changes to the absolute minimum (thin JS wrappers calling into `/packages/api`).
- Database-specific shared logic goes in `/packages/data-schemas`.
- Frontend/backend shared API logic (endpoints, types, data-service) goes in `/packages/data-provider`.
- Build data-provider from project root: `npm run build:data-provider`.

---

## Architecture

### Backend (api/)

The Express server in `/api` is the legacy entry point. Routes are registered in `api/server/routes/index.js` and mounted by the server. All routes use JWT auth (`requireJwtAuth` middleware). Controllers live in `api/server/controllers/`. Mongoose models in `api/db/`.

**Adding a new feature in legacy `/api`:**
1. Create model → `api/db/`
2. Create controller → `api/server/controllers/`
3. Create route → `api/server/routes/`
4. Register route in `api/server/routes/index.js`

### Build System

- **Turborepo** orchestrates builds with caching (`turbo.json`).
- Build dependency chain: `data-provider` → `data-schemas` → `api` (packages).
- `node_modules` are managed from the root (`npm install` or `npm run smart-reinstall`).

### Testing

- **Unit/Integration**: Jest per-workspace. Run from the workspace dir: `cd api && npx jest <pattern>`.
- **E2E**: Playwright. Configs in `e2e/playwright.config.local.ts`. Requires a running backend.
  - `npm run e2e` — run full E2E suite
  - `npm run e2e:headed` — headed mode (visual debugging)
  - `npm run e2e:debug` — debug mode with `PWDEBUG=1`
  - `npm run e2e:codegen` — generate tests from live browser session
  - `npm run e2e:login` — capture auth state for reuse
- Use `mongodb-memory-server` for a real in-memory MongoDB in tests.

### Data-Provider Integration

- Endpoints definition: `packages/data-provider/src/api-endpoints.ts`
- Data service functions: `packages/data-provider/src/data-service.ts`
- Query/mutation keys: `packages/data-provider/src/keys.ts`
- Query types: `packages/data-provider/src/types/queries.ts`

### Auth

- JWT-based (`requireJwtAuth` middleware on all routes).
- OAuth providers configured in `api/server/routes/oauth.js`.
- User management CLI scripts in `config/` (create-user, ban-user, reset-password, etc.).

### Config Scripts

The `config/` directory contains management CLI scripts for users, balance, migrations, etc. Run them directly with Node.

---

## Code Style

### Structure and Clarity

- **Never-nesting**: early returns, flat code, minimal indentation. Break complex operations into well-named helpers.
- **Functional first**: pure functions, immutable data, `map`/`filter`/`reduce` over imperative loops. Only reach for OOP when it clearly improves domain modeling or state encapsulation.
- **No dynamic imports** unless absolutely necessary.

### DRY

- Extract repeated logic into utility functions.
- Reusable hooks / higher-order components for UI patterns.
- Parameterized helpers instead of near-duplicate functions.
- Constants for repeated values; configuration objects over duplicated init code.

### Iteration and Performance

- **Minimize looping** — especially over shared data structures like message arrays, which are iterated frequently throughout the codebase.
- Consolidate sequential O(n) operations into a single pass whenever possible.
- Choose data structures that reduce the need to iterate (e.g., `Map`/`Set` for lookups instead of `Array.find`/`Array.includes`).
- Prevent memory leaks: careful with closures, dispose resources/event listeners, no circular references.

### Type Safety

- **Never use `any`**. Explicit types for all parameters, return values, and variables.
- **Limit `unknown`** — avoid `unknown`, `Record<string, unknown>`, and `as unknown as T` assertions.
- **Don't duplicate types** — reuse and extend existing types (especially from `packages/data-provider`).
- All TypeScript and ESLint warnings/errors must be addressed.

### Import Order

1. **Package imports** — sorted shortest to longest line length (`react` always first).
2. **`import type` imports** — sorted longest to shortest (package types first, then local types; length resets between sub-groups).
3. **Local/project imports** — sorted longest to shortest.

Multi-line imports count total character length across all lines. Always use standalone `import type { ... }` — never inline `type` inside value imports.

---

## Frontend Rules (`client/src/**/*`)

### Localization

- All user-facing text must use `useLocalize()`.
- Only update English keys in `client/src/locales/en/translation.json`.
- Semantic key prefixes: `com_ui_`, `com_assistants_`, etc.

### Components

- TypeScript for all React components with proper type imports.
- Semantic HTML with ARIA labels (`role`, `aria-label`) for accessibility.
- Group related components in feature directories (e.g., `SidePanel/Memories/`).
- Use index files for clean exports.

### Data Management

- Feature hooks: `client/src/data-provider/[Feature]/queries.ts` → `[Feature]/index.ts` → `client/src/data-provider/index.ts`.
- React Query (`@tanstack/react-query`) for all API interactions; proper query invalidation on mutations.
- QueryKeys and MutationKeys in `packages/data-provider/src/keys.ts`.
- Use `encodeURIComponent` for dynamic URL parameters.

---

## Development Commands

| Command | Purpose |
|---|---|
| `npm run smart-reinstall` | Install deps + build via Turborepo |
| `npm run reinstall` | Clean install — wipe `node_modules` and reinstall |
| `npm run backend` | Start the backend server (production) |
| `npm run backend:dev` | Start backend with file watching (development) |
| `npm run build` | Build all via Turborepo |
| `npm run frontend` | Build frontend (sequential, legacy) |
| `npm run frontend:dev` | Start frontend dev server (HMR, port 3090) |
| `npm run build:data-provider` | Rebuild data-provider package |
| `npm run build:packages` | Build data-provider + data-schemas + api + client packages |
| `npm run e2e` | Run Playwright E2E tests |
| `npm run e2e:headed` | Run E2E with headed browser |
| `npm run e2e:debug` | Run E2E in debug mode |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm run format` | Run Prettier |
| `npm run test:api` | Run API tests |
| `npm run test:client` | Run client tests |
| `npm run test:packages:data-provider` | Run data-provider tests |

- Node.js: v20.19.0+ or ^22.12.0 or >= 23.0.0
- Database: MongoDB
- Backend: `http://localhost:3080/`; frontend dev: `http://localhost:3090/`

---

## Testing Philosophy

- **Real logic over mocks.** Exercise actual code paths. Mocking is a last resort.
- **Spies over mocks.** Assert that real functions are called with expected arguments.
- **MongoDB**: use `mongodb-memory-server` for a real in-memory instance. Test actual queries and schema validation.
- **MCP**: use real `@modelcontextprotocol/sdk` exports. Don't stub SDK internals.
- Only mock what you cannot control: external HTTP APIs, rate-limited services, non-deterministic system calls.
- Heavy mocking is a code smell, not a testing strategy.
- Cover loading, success, and error states for UI/data flows.

---

## Contacts Feature

There is a Contacts integration in this repo (Serri fullstack work) — see `CONTACTS_README.md` for full details. Summary:

- **Model**: `api/db/Contact.js` — MongoDB with text indexes on name/company/role/email/notes
- **Routes**: `api/server/routes/contacts.js` — JWT-protected CRUD + CSV import
- **Controller**: `api/server/controllers/ContactController.js` — CRUD + streaming CSV import
- **Chat integration**: Contacts are retrieved before prompts and injected into the agent run context in `api/server/controllers/agents/client.js` when contact-related intent is detected
- **Frontend**: `client/src/components/SidePanel/Contacts/` (panel, detail, form)
- **Data hooks**: `client/src/data-provider/Contacts/queries.ts`

---

## Formatting

Fix all formatting lint errors using auto-fix when available. All TypeScript/ESLint warnings and errors **must** be resolved.
