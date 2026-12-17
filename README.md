# Timetrax

Timesheets, expense reports and weekly status reports. This replaces the classic ASP Timetrax with a React web app that works on phones, and a TypeScript API.

The API currently serves **synthetic sample data from memory**. Its tables use the production SQL Server table and column names (`apps/api/src/db/tables.ts`; the full schema scripts are kept outside git), so connecting the real database means swapping one module (see [Connecting SQL Server](#connecting-sql-server)).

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
| John Doe | Log time, expenses and status reports on 5 projects |
| Joe Bloggs | Everything above, plus approve timesheets and expenses, and status report lead |
| Erika Mustermann | Admin pages: users, projects, expense categories, work items |

Sample data is relative to the current week and resets each time the API restarts.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Builds `shared`, then runs shared (watch), API and web together |
| `npm run dev:api` / `npm run dev:web` | Run one side only |
| `npm run build` | Production build of all three packages |
| `npm run typecheck` | Type-check every workspace |
| `npm test` | Unit tests (Vitest): API services, and web screens with Testing Library in jsdom |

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

Services and controllers don't change. Point the app at a **non-production copy** first; schema changes go in reviewed migration scripts.

## Sign-in

Staff and contractors sign in with their company **Google Workspace** account. There are no Timetrax passwords.

| Step | What happens |
|---|---|
| 1 | "Sign in with Google" sends the browser to `/api/auth/google/start`, which redirects to Google (authorization code + PKCE, state and nonce kept in a signed, short-lived cookie). |
| 2 | Google returns to `/api/auth/google/callback`. The API exchanges the code (the client secret stays on the server) and checks the ID token: issuer, audience, expiry, nonce, verified email, and a Workspace domain from `GOOGLE_ALLOWED_DOMAINS`. |
| 3 | The email is matched to `UserMaster.usr_Email` (case-insensitive) on exactly one **Active** user. No match, an inactive user or two active users with the same email are refused with a message. |
| 4 | The API sets an httpOnly session cookie (`tt_session`, signed with `SESSION_SECRET`, `SESSION_HOURS` long). Writes also need the `X-Requested-With: timetrax` header, as a CSRF check. |

**Setting up Google** (Workspace admin):

1. In a Google Cloud project owned by the company, set the OAuth consent screen to **Internal**.
2. Create an OAuth client of type **Web application**. Authorized redirect URI: `http://localhost:5173/api/auth/google/callback` for development, and `https://<app host>/api/auth/google/callback` in production.
3. Put the client ID, client secret and the Workspace domain(s) in `apps/api/.env` (see `.env.example`). Never commit them.

Google sign-in stays off until all three are set. Users are added by an admin first, with their company email. With sample data, add yourself under Admin → Users to test.

**Development personas** (John Doe, Joe Bloggs, Erika Mustermann; fictional) sign in without Google. They're disabled when `NODE_ENV=production`, where `SESSION_SECRET` is also required.

## Installable app (PWA)

The web app is a PWA, built with `vite-plugin-pwa` (config in `apps/web/vite.config.ts`).

| Part | Behaviour |
|---|---|
| Manifest | "Timetrax", standalone, theme `#35526C`. Icons in `apps/web/public/` (192, 512, maskable 512, Apple 180), generated from `favicon.svg` with `@vite-pwa/assets-generator`. |
| Service worker | Precaches the app shell (HTML, JS, CSS, icons, Latin fonts), so the app opens offline. `/api` is never cached. Off in `npm run dev`: run `npm run build`, then `npx vite preview` in `apps/web` to try it (port 4173, `/api` proxied to the API; `API_PROXY=http://localhost:3100` points it elsewhere). |
| Updates | A new version shows "New version available" with Reload, and never reloads by itself, so unsaved hours stay. Open tabs check every hour. |
| Install prompt | On phones from the second visit (one visit = one browser session): the browser's Install button on Android/Chrome, a Share → Add to Home Screen note on iOS. "Not now" hides it for good. |
| Offline reading | Me, Home, weeks (the open one and the weeks either side), expenses and reference lists are kept in IndexedDB (TanStack Query persister, 7 days, reset by each build). Admin and approval screens need a connection. |
| Offline hours | Every edit is written to IndexedDB first (`lib/offline/drafts.ts`), then saved after a 1.5 s pause, on reconnect, at sign-in and when the app returns to the foreground. One request per week at a time. |
| Conflicts | Each project-week has a `version` (a hash of its status and hours, so classic Timetrax edits change it too). Saves send `baseVersion`; a mismatch is a 409 with the conflicting projects, and nothing is saved. The week shows mine against theirs per day: Keep mine, Use theirs, or Recall and keep mine if it was submitted meanwhile. |
| Offline receipts | Files added offline are kept on the device as "Waiting to upload" and sent when the connection returns. A refused upload stays with its reason until removed. |
| Sign out | Clears drafts, queued receipts and the cached data from the device, after a warning if anything hasn't synced. |
| Not offline | Submit, approve, reject, reports and admin. The sign-in page says the device is offline and continues once the connection returns. |

Hosting must serve `sw.js`, `manifest.webmanifest` and `index.html` with `Cache-Control: no-cache`, and `/assets/*` (hashed names) as long-lived `immutable`. Otherwise updates are slow to arrive.

## Demo deployment (Render)

`render.yaml` defines one free web service that runs the API and serves the built web app (`WEB_DIST`). In Render: **New → Blueprint**, pick this repository, apply. It signs in as sample users (`DEMO_LOGIN=true`), uses the built-in sample data only, and keeps it in memory: data resets when the service restarts or sleeps (~15 idle minutes on the free plan). To try the receipt reader, add `RECEIPT_READER` and the API key in the Render dashboard.

To check it locally: `npm run build`, then from the repository root `NODE_ENV=production DEMO_LOGIN=true WEB_DIST=apps/web/dist SESSION_SECRET=<32+ characters> node apps/api/dist/main.js`.

## Configuration

Copy `apps/api/.env.example` to `apps/api/.env` to change the port, the CORS origin, the data source, or to set up Google sign-in.
