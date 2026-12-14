# Timetrax

Timesheets, expense reports and weekly status reports. This replaces the classic ASP Timetrax with a React web app that works on phones, and a TypeScript API.

The API currently serves **synthetic sample data from memory**. Its tables use the production SQL Server table and column names (`db/table.sql`), so connecting the real database means swapping one module (see [Connecting SQL Server](#connecting-sql-server)).

## Quick start

Requires Node 22 or later.

```bash
npm install
npm run dev
```

- Web: http://localhost:5173 (Vite proxies `/api` to the API)
- API: http://localhost:3000/api

On the sign-in page, pick a development persona:

| Persona | Can do |
|---|---|
| Resource 1 | Log time, expenses and status reports on 5 projects |
| Approver A | Everything above, plus approve timesheets and expenses, and status report lead |
| Admin 1 | Admin pages: users, projects, expense categories, work items |

Sample data is relative to the current week and resets each time the API restarts.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Builds `shared`, then runs shared (watch), API and web together |
| `npm run dev:api` / `npm run dev:web` | Run one side only |
| `npm run build` | Production build of all three packages |
| `npm run typecheck` | Type-check every workspace |
| `npm test` | Unit tests (Vitest) |

## Structure

```
apps/
  api/                 NestJS API
    src/
      common/          validation pipe, RFC 9457 errors, dev auth guard, date helpers
      db/
        tables.ts      row types with the exact SQL Server column names
        repositories/  abstract repositories (the data-access contract)
        memory/        in-memory implementation and seed data
      modules/         one folder per feature: time, expenses, approvals,
                       status-reports, reports, home, me, reference, admin, auth,
                       workflow (submit / approve / reject routing)
  web/                 React 18 + Vite + Mantine 7 + TanStack Query
    src/
      app/             providers, router, theme, app shell (sidebar / bottom tabs)
      components/      shared UI: status badge, sheets, timeline, week switcher…
      features/        one folder per area, matching the API modules
      lib/             API client, query keys, session, formatting
packages/
  shared/              Zod schemas and week helpers used by both API and web
db/                    SQL Server schema scripts (tables, procedures, indexes)
```

The API contract lives in `packages/shared`: each endpoint's request and response is a Zod schema. The API validates input with it, and in development the web app checks responses against it.

## How the legacy workflow is modelled

Status codes are kept as stored in `TimeSheetHeader.tsh_Status` and `ExpenseHeader.exh_Status`:

| Code | Meaning |
|---|---|
| 10 | Draft (legacy "New") |
| 15 | Rejected, back with the employee |
| 20 | Submitted, waiting on approver 1 |
| 30–60 | Waiting on approver 2–5 |
| 90 | Approved |

- **Submit:** copies the project's `RouteApproval` row into `tsh_Route1..5` / `exh_Route1..5`.
- **Approve:** moves to the next non-empty approver or to 90.
- **Every step:** writes a `RouteLog` row.
- **Holiday and Vacation:** hours on these tasks are non-billable.

Parts of this are inferred, because the ASP source wasn't available. Inferred logic is marked in code comments.

## Connecting SQL Server

1. Implement the abstract classes in `apps/api/src/db/repositories` against SQL Server, for example with Kysely and the `tables.ts` types.
2. Bind them in `apps/api/src/db/database.module.ts` (for example when `DATA_SOURCE=mssql`).
3. Replace dev sign-in (`auth` module, `dev.<id>` tokens) with company SSO. Dev sign-in is disabled when `NODE_ENV=production`.

Services and controllers don't change. Point the app at a **non-production copy** first; schema changes go in reviewed migration scripts.

## Configuration

Copy `apps/api/.env.example` to `apps/api/.env` to change the port, the CORS origin or the data source.
