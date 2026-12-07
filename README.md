# EduPortfolioKZ

A nationwide registry of diplomas and certificates from competitions and olympiads. Verified organizations enter results into a closed database; students get a personal profile where their awards appear automatically; universities verify authenticity through a QR code or a secure link.


## Problem

Diplomas and certificates are scattered across paper folders and chats, are easy to forge, and universities have no quick way to check them. Students have no single place to show their achievements.

## Solution

- **Organizations** register (verified by the project team) and enter participants and results.
- **Students** register with IIN, full name and phone, confirm the phone by SMS code, and the system attaches all matching awards to their profile.
- **Universities** open a student's shared portfolio via QR/link and see whether each award is authentic.

## Key features

- Closed database: awards are not publicly searchable
- Student profile with active diplomas and certificates
- Matching by IIN + full name + phone, confirmed by SMS code
- QR code and secure link with random token, expiry and revocation
- Audit log of every change; awards are never deleted, only marked corrected or revoked
- Two interface languages: Kazakh and Russian

## Roles

| Role | What they do |
|---|---|
| Student | Registers, views awards, creates share links |
| Organization | Enters and edits its own events and results |
| Admin (project team) | Verifies organizations, approves global changes |
| Verifier (university) | Opens a shared link, no account needed |

## Tech stack

React + TypeScript, Node.js (NestJS), PostgreSQL, Prisma, Docker. See [development.md](development.md).

## Documentation

- [docs/specifications.md](docs/specifications.md): requirements (SRS), use cases, NFRs
- [docs/database-schema.md](docs/database-schema.md): database schema, ERD and design reasons
- [docs/diagrams/](docs/diagrams/): UML diagrams (use case, activity, state machine, CRC, class, sequence)
- [docs/deployment.md](docs/deployment.md): deployment to Render (Docker, single origin)
- [development.md](development.md): structure, workflow, roadmap
- [claude.md](claude.md): rules for AI coding assistants in this repo

## Quick start

```bash
git clone https://github.com/251122003/EduPortfolioKZ.git
cd EduPortfolioKZ
```

Then follow [Local setup](#local-setup).

## Local setup

Prerequisites: Node.js 24 LTS, npm, PostgreSQL 18 with the database from [Database setup](#database-setup).

**Backend** (NestJS, port 3000), in `backend/`:

```bash
cd backend
cp .env.example .env     # fill in IIN_HMAC_KEY, IIN_ENCRYPTION_KEY and JWT_SECRET (see comments in the file)
npm ci
npx prisma migrate dev   # apply migrations
npx prisma generate      # generate the typed client into src/generated/prisma
npx prisma db seed       # optional: synthetic demo data and demo accounts
npm run start:dev
```

**Frontend** (Vite, port 5173), in the repository root:

```bash
npm ci
npm run dev
```

The Vite dev server forwards `/api/*` to `http://localhost:3000` unchanged. With `SMS_PROVIDER=mock` no SMS is sent: the registration code is printed in the backend console.

**Checks** (in the root and in `backend/`): `npm run lint`, `npm run typecheck`, `npm test`.

### Browser e2e test (Playwright)

One test in `e2e/` runs UC-2 in Chromium: the seed organization `org@eduportfolio.test` logs in, creates an event, issues an award to a seed student and sees it in "Issued awards" on `/org` (also after a reload). It is not part of `npm test`.

```bash
npx playwright install chromium   # once: downloads the browser
npm run test:e2e:web
```

- Before the run: PostgreSQL is running, `backend/.env` is filled in, migrations are applied and `npx prisma db seed` has run. The password is `SEED_PASSWORD` from the environment or the seed default.
- Servers: if the backend (port 3000) and the frontend (port 5173) are already running, the test uses them; otherwise Playwright starts `npm --prefix backend run start` and `npm run dev` itself (`webServer` in `playwright.config.ts`) and stops them afterwards.
- Every run adds one event and one award with unique names (`E2E Olympiad <time>`, `E2E-<time>`). Awards are never deleted, so run it only against a local development database.
- Reports: `playwright-report/` (open with `npx playwright show-report`) and `test-results/` (trace of a failed test); both are git-ignored.
- Student registration is not covered: the mock SMS code is only printed in the backend console, and an IIN can register only once.

### After `git pull` with a changed schema

In Prisma 7 `migrate dev` does **not** generate the client. When `backend/prisma/schema.prisma` or the migrations changed, run in `backend/`, in this order:

1. `npx prisma migrate dev`
2. `npx prisma generate`
3. restart `npm run start:dev`

### Windows: `npm ci` fails with `EPERM`

`npm ci` deletes `node_modules` first. If a running process holds a file there (typically the native `argon2` module), it fails with `EPERM`. Stop `npm run start:dev` and close the programs that use `node_modules` (other terminals, test watchers), then run `npm ci` again.

### Rate limit variables

Optional, in `backend/.env`. Requests per minute, counted per client IP and per endpoint (BE-15, NFR-7). Empty means the default; a value that is not a positive integer stops the server at start.

| Variable | Default | Applies to |
|---|---|---|
| `RATE_LIMIT_DEFAULT` | 60 | every route without its own limit |
| `RATE_LIMIT_STRICT` | 10 | `POST /api/auth/login`, `POST /api/auth/verify-otp` |
| `RATE_LIMIT_SMS` | 5 | `POST /api/auth/register/student`, `POST /api/auth/resend-otp` |

Above the limit the API answers 429 `{ "error": { "code": "TOO_MANY_REQUESTS", ... } }` with a `Retry-After` header.

## Known limitations

- Events cannot be edited or deleted: the API has only `POST /api/events` and `GET /api/events`.
- `PATCH /api/awards/:id` edits only place, document number and event title of an own award (the edit form is in "Issued awards" on `/org`, FE-21). A new event title moves just this award to a new event (same date, level, subject), so the old event stays in `GET /api/events`, possibly without awards. The event date, level and subject and the award type cannot be changed, and an edit cannot be undone (only edited again).
- The admin API lists organizations (`GET /api/admin/organizations`, no pagination) and verifies, rejects, suspends or reinstates one (`PATCH /api/admin/organizations/:id`). The admin page `/admin` has buttons for all four actions, without a confirmation dialog. Change requests and AI flags are out of scope for now.
- Organizations register through the page `/register/organization` (`POST /api/organizations`); the request stays `pending` until an admin verifies it. The staff email is not confirmed, and only one staff account is created per organization.
- `POST /api/organizations` answers 409 `ORGANIZATION_BIN_EXISTS` or `LOGIN_EXISTS`, so a caller can learn whether a BIN or an email is already registered (an accepted trade-off for clear errors; limited by the strict rate limit).
- The seed does not reset the demo organization "Demo Pending School" to `pending` after an admin has verified it; to repeat the demo, verify another `pending` organization.
- Rate limit counters are kept in the memory of one server instance: they reset on restart, and several instances would need a shared store.
- `npm audit` reports vulnerabilities in dependencies. On 2026-12-07: frontend 11 (9 moderate, 1 high, 1 critical; mostly the ESLint / typescript-eslint tool chain), backend 6 (5 high, 1 critical; in `@nestjs/cli`, `prisma` / `@prisma/config`, `effect`, `minimatch`, `cross-spawn`).
- Guardian consent for a student under 18 is declared, not verified: the student enters the guardian's full name and relation and confirms that the guardian agrees (`guardianConsent: true`). No SMS goes to the guardian; confirming the consent by an SMS code sent to the guardian's phone is future work.
- User data is never translated: event titles, free-text subjects, full names and organization names are shown as entered.
- A form error that is already shown stays in the previous language after the interface language is switched, until the form is sent again.
- Prettier is configured only in the backend (`backend/.prettierrc`, `printWidth` 100). The frontend has no Prettier config or dependency, and some lines in `src/` are longer than 100 characters.
- There is no CI yet (no `.github/workflows`), so lint, type-check and tests run only locally. The frontend test run fails below 80% coverage; the backend has no coverage threshold yet.
- Not every control is 44 px high: the "Retry" buttons on `/me` and in "Issued awards", the "Log in" / "Log out" controls in the header are smaller. The checkboxes themselves are 20 px; their row with the label is the 44 px tap target.
- The PNG/PDF diagrams and the ERD (`docs/diagrams/**/*.png`, `docs/erd.png`, `docs/erd.pdf`) are not regenerated and may lag behind the text of the documents.

## Team

- <Zhanel>: frontend
- <Zhasmin>: backend

## License

To be decided.

## Database setup

The schema is in [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma). Design, ERD and justification: [`docs/database-schema.md`](docs/database-schema.md).

Prerequisites: PostgreSQL 18 and the `DATABASE_URL` variable in `backend/.env` (see `backend/.env.example`).

```bash
# create the database user and database (once)
psql -U postgres -c "CREATE USER eduportfolio WITH PASSWORD 'change_me';"
psql -U postgres -c "CREATE DATABASE eduportfolio OWNER eduportfolio;"

# inspect the data
npx prisma studio
```

Applying the migrations and generating the client: see [Local setup](#local-setup). The migrations are already in `backend/prisma/migrations`; do not create a new `init` migration.

Run the `npx prisma` commands from the directory that contains `prisma/` (`backend/`). Schema changes are made only through Prisma migrations, never by editing the database by hand.
