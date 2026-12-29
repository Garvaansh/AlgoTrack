# AlgoTrack

A lightweight, local-first desktop app for tracking Data Structures and Algorithms practice. Organize coding problems into categories, import YouTube playlists, track completion, and resume practice.

Built with Electron, electron-vite, React, TypeScript, Tailwind CSS, shadcn/ui, PostgreSQL (`pg`), and Zod.

## Current status

Phase 1 (application foundation) is implemented:

- Centralized environment config (Zod validated, main process only).
- PostgreSQL pool, connection test, and transaction helper.
- SQL migration runner with `schema_migrations` tracking and an advisory lock.
- Initial database schema (all MVP tables).
- Secure typed IPC (`app:get-version`, `db:test-connection`).
- Minimal dark status screen that shows the app version and database status, with a retry button.

Not implemented yet: categories, problems, playlist import, matching, dashboard, resume workflow, settings. See `TASKS.md`.

## Prerequisites

- Node.js 20+ (tested on Node 22)
- PostgreSQL 13+ running locally
- npm

## Install

```bash
npm install
```

## Create the database

The app does not create or drop databases. Create the `algotrack` database once.

With psql:

```bash
psql -U postgres -c "CREATE DATABASE algotrack;"
```

Or use pgAdmin: right-click Databases -> Create -> Database -> name `algotrack`.

## Environment

Copy `.env.example` to `.env` and fill in your values:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=algotrack
DB_USER=postgres
DB_PASSWORD=your-password
YOUTUBE_API_KEY=
```

- In development the app reads `.env` from the project root.
- In a packaged app it reads `.env` from the app resources folder or the folder next to the executable.
- `YOUTUBE_API_KEY` is optional for local features.
- Secrets stay in the main process. Do not commit `.env`.

## Migrations

```bash
npm run db:migrate
```

The runner applies every file in `src/main/db/migrations` in filename order, one transaction per file, and records applied files in `schema_migrations`. Running it again is safe. Packaged builds ship migrations in `resources/migrations`.

## Development

```bash
npm run dev
```

Other commands:

```bash
npm run typecheck   # TypeScript checks for node and web
npm run test        # Vitest
npm run build       # typecheck + electron-vite build
npm run build:win   # package for Windows
npm run lint
```

## Project structure

```text
src/
  main/       Electron main process: env config, db, migrations, ipc, utils
  preload/    contextBridge API (window.api)
  renderer/   React UI
  shared/     Types and IPC contracts shared by all processes
tests/        Vitest tests
```

See `AGENTS.md` for conventions and `TASKS.md` for the roadmap.

## Known limitations

- Only the foundation screen exists.
- Manual schema changes must go through a new numbered migration file.
- PostgreSQL must be reachable for the database status check; the rest of the app is not built yet.

## License

MIT
