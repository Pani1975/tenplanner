<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Ten Planner

- Antes de cambiar algo que vea el usuario, lee `docs/PRODUCT.md`. Si una decisión de producto cambia, actualízalo en el mismo PR.
- Antes de abrir un PR: `pnpm lint`, `pnpm typecheck`, `pnpm test` y la skill `verify` (`pnpm verify`), que recorre la web en un navegador con datos inventados.
- `main` se despliega en producción: no fusiones sin el visto bueno de David.
- Las migraciones desde la 0096 no están en `db/migrations/meta/_journal.json`: `pnpm db:migrate` no las aplica. No toques ese archivo ni ejecutes migraciones contra producción sin que David lo pida.
