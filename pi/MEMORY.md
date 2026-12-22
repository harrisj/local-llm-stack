# Project Memory
<!-- Durable repo facts only (<100 lines). Put transient task state in SCRATCHPAD.md. -->

## Commands & Environment
- **Test:** `make test` (or `pytest` / `bundle exec rspec`)
- **Lint:** `ruff check .` (or `bundle exec rubocop`)
- **Env quirks:** (e.g., required `.env` vars, sandbox mounts, local DB ports)

## Architecture & Key Paths
- **Entrypoints:** `src/main.py` — brief 1-line note on core flow
- **Data/State:** `src/db/` — brief 1-line note on schema/storage boundaries

## Gotchas & Decisions
- YYYY-MM-DD: Concise 1-line summary of a non-obvious constraint, workaround, or architectural choice.
