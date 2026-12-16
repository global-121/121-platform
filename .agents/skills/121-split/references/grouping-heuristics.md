# Grouping heuristics

Goal: every chunk is reviewable on its own (~400 changed lines, excluding generated files), has one intent, and depends only on earlier chunks (or on nothing, so it can merge to `main` alone).

## Default stack order

1. Pure refactors, renames, moves (no behaviour change), when they separate at file level; keep a refactor with its feature when splitting it out would need hunk-level splits
2. Database migrations and entities
3. 121-service logic, DTOs, endpoints (with their unit/integration tests)
4. Portal API services and domain code (with unit tests)
5. Portal components/pages (with `messages.xlf` changes from `npm run extract-i18n`)
6. e2e tests and page objects travel with the chunk whose behaviour they cover (a change to selectors or flows breaks e2e otherwise); give them their own chunk only when they cover several chunks or are too large
7. Docs and configuration

Chunks 1-4 are usually invisible to users and safe to land early; user-facing UI (5) goes last.

Deviate when the diff suggests a better intent-based grouping (e.g. two independent features: one stack each, or one chunk per feature slice). Independent features should not depend on each other.

## Hunk-level splitting

Allowed only when the user agreed to "hunks allowed" (see SKILL.md step 3).

- Use it for shared files that several intents touch, typically `app.routes.ts`, `app-routes.const.ts`, layout components, page components, page objects in `e2e/portal/pages/`.
- Split along intent only: all hunks of one intent go to the same chunk. Never cut through a single logical change.
- Each hunk must land in a chunk at or after the chunks that provide what it uses; the chunk must still typecheck and lint standalone.
- Never hunk-split generated files; regenerate them.
- Prefer file-level when it gives chunks within ~2x the target size.

## Rules

- Unit and integration tests travel with the code they cover.
- A file that is imported by another chunk must be in an earlier-or-same chunk.
- A chunk that needs another chunk at runtime depends on it, even without an import: Portal code calling a new or changed endpoint, code relying on a migration, code using a new dependency. Stack it after that chunk.
- Two chunks that touch the same file, including a generated file such as `messages.xlf`, are not independent: they would conflict when merged. Stack them (do not merge them into one chunk).
- File moves/renames: move the file in the chunk that needs the new location, and only pull the files that import it into that chunk when no hunk split can keep them apart.
- Slice by feature intent (for example: move card A, move card B, new navigation) rather than by file type when the diff is mostly one layer (such as all portal components).
- Mechanical, noisy changes (formatting, renames) get their own chunk so reviewers can skim them.
- Dependency updates (`package.json`, lockfiles) get their own chunk.
- Never exceed ~400 lines if a natural seam exists; accept larger only when the files cannot be separated, and say why.
- If module imports change in 121-service, include the regenerated `services/121-service/module-dependencies.md` in that chunk.

## Generated files (excluded from line counts)

Keep this list in sync with the excludes in `scripts/measure.sh`.

- `interfaces/portal/src/locale/messages.xlf`
- `services/121-service/module-dependencies.md`
- `package-lock.json` (at any level)
- Test snapshots (`__snapshots__/`, `*.snap`)

## Branch naming

`<username>/<feature>-<n>-<slug>`, e.g. `jane-doe/otp-1-service-endpoints`, `jane-doe/otp-2-portal-form`.
