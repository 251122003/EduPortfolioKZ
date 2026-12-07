# EduPortfolio KZ

[![CI](https://github.com/251122003/EduPortfolioKZ/actions/workflows/ci.yml/badge.svg)](https://github.com/251122003/EduPortfolioKZ/actions/workflows/ci.yml)

A registry of diplomas and certificates from olympiads and competitions in Kazakhstan. Verified organizations enter awards into a closed database, and students get a profile where their awards appear automatically. Universities check that an award is authentic through a QR code or a share link. Course project for PED 741.

**Live demo:** https://eduportfolio-kz.onrender.com (demo only: SMS codes are not sent, see [limitations](docs/limitations.md)).

## Roles

| Role | What they do |
|---|---|
| Student | Registers with IIN, name and phone, confirms the SMS code, sees awards, creates share links and QR codes |
| Organization | Registers, waits for admin verification, then creates events and issues and edits its own awards |
| Admin | Verifies, rejects, suspends or reinstates organizations |
| Verifier (university) | Opens a share link; no account needed |

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Zustand (`src/`, repository root)
- **Backend:** Node.js 24 LTS (ES Modules), NestJS, Zod, Prisma 7 (`backend/`)
- **Database:** PostgreSQL 18
- **Tests:** Vitest (unit and backend e2e), Playwright (one browser test)
- **Deploy:** Docker on Render, with frontend and API served from one origin ([docs/deployment.md](docs/deployment.md))

## Team

- **Zhasmin:** backend, database, deployment, UC-3 (share links and verification)
- **Zhanel:** frontend, design, admin panel, organization registration, consents

## Local setup (Windows, PowerShell)

### 1. Install

- Node.js 24 LTS (`node -v` should print `v24.x`; nothing in the repo enforces it)
- PostgreSQL 18, with `psql` on `PATH`

### 2. Create the database (once)

Pick your own password instead of `<db_password>`:

```powershell
psql -U postgres -c "CREATE USER eduportfolio WITH PASSWORD '<db_password>';"
psql -U postgres -c "CREATE DATABASE eduportfolio OWNER eduportfolio;"
```

### 3. Create `backend/.env`

```powershell
Copy-Item backend/.env.example backend/.env
```

Fill in these keys (the comments in `.env.example` explain the rest):

| Key | Value |
|---|---|
| `DATABASE_URL` | `postgresql://eduportfolio:<db_password>@localhost:5432/eduportfolio?schema=public` |
| `IIN_HMAC_KEY` | 32 random bytes as 64 hex characters |
| `IIN_ENCRYPTION_KEY` | 32 random bytes as 64 hex characters, different from `IIN_HMAC_KEY` |
| `JWT_SECRET` | at least 32 characters |
| `APP_BASE_URL` | `http://localhost:5173` |
| `SMS_PROVIDER` | `mock` |
| `SEED_PASSWORD` | optional: password for the demo accounts |

Generate each secret with a separate run of this command:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Never commit `.env`. Do not change the two IIN keys after data exists: if you do, stored IINs and phones can no longer be found or decrypted.

### 4. Install dependencies

```powershell
npm ci
cd backend
npm ci
```

### 5. Create the schema and demo data (in `backend/`)

```powershell
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

In Prisma 7 `migrate dev` does not generate the client, so after a `git pull` that changes the schema run `migrate dev`, then `generate`, then restart the backend.

### 6. Run

Use two terminals:

```powershell
# terminal 1, in backend/  -> API on http://localhost:3000/api
npm run start:dev

# terminal 2, in the repository root  -> app on http://localhost:5173
npm run dev
```

Vite forwards `/api/*` to port 3000.

### 7. SMS code

SMS is a mock. After registration the code is printed in the **backend console**:

```
Dev SMS (not sent): otpId <id>, code <6 digits>
```

### Windows: `npm ci` fails with `EPERM`

`npm ci` deletes `node_modules` first. A running process can hold a file there, usually the native `argon2` module. Stop the backend and any test watchers, close other terminals that use `node_modules`, and run `npm ci` again.

## Demo accounts (from the seed)

The password for both logins is the value of `SEED_PASSWORD` in `backend/.env`. If it is not set, the seed uses its built-in default, which is fine only on your own machine. The seed prints the logins when it finishes.

| Login | Role |
|---|---|
| `admin@eduportfolio.test` | Admin |
| `org@eduportfolio.test` | Staff of "Demo Olympiad Center" (verified) |

The seed also creates "Demo Pending School" (pending, no login) for the admin demo. It adds three unclaimed students with synthetic IINs and awards, which you can claim by registering with their data from `backend/prisma/seed.ts`.

## Tests

| What | Where | Command |
|---|---|---|
| Frontend lint, types, unit tests | root | `npm run lint`, `npm run typecheck`, `npm test` (`npm run test:cov` fails below 80%) |
| Backend lint, types, unit tests | `backend/` | `npm run lint`, `npm run typecheck`, `npm test` (`npm run test:cov` fails below 80%) |
| Backend e2e (HTTP + real DB) | `backend/` | `npm run test:e2e` |
| Browser test (Playwright, UC-2) | root | `npx playwright install chromium` (once), then `npm run test:e2e:web` |

- Backend e2e and Playwright use the database from `backend/.env`. **Run them only against a local development database**, never against Render. They add awards and audit rows, and the database does not allow deleting those.
- Playwright needs migrations and the seed. It reuses a running backend (3000) and frontend (5173), or starts them itself.
- Reports go to `playwright-report/` and `test-results/`. Both are git-ignored.

### CI

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every pull request and on every push to `main`, with Node 24. It has three jobs. **frontend** runs lint, typecheck, unit tests with coverage and the build. **backend** runs `prisma generate`, lint, typecheck and unit tests with coverage. **backend-e2e** applies the migrations and the seed to a fresh PostgreSQL 18, then runs `npm run test:e2e`. The coverage runs fail below 80% in both apps. The e2e keys (`JWT_SECRET`, `IIN_HMAC_KEY`, `IIN_ENCRYPTION_KEY`) are generated for each run and never stored in the repository. Playwright does not run in CI.

## Documentation

- [docs/specifications.md](docs/specifications.md): requirements (FR/NFR), use cases, API
- [docs/limitations.md](docs/limitations.md): security measures, known limitations, requirement coverage
- [docs/database-schema.md](docs/database-schema.md): schema, ERD, design reasons
- [docs/deployment.md](docs/deployment.md): deployment to Render
- [docs/diagrams/](docs/diagrams/): UML diagrams
- [development.md](development.md): structure, workflow, roadmap
- [claude.md](claude.md): rules for AI coding assistants

## License

To be decided.
