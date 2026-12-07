# Development

## 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 24 LTS | ES Modules (`"type": "module"` in both `package.json`); the Docker image uses `node:24-alpine` |
| npm | comes with Node.js | `npm ci` installs from `package-lock.json` |
| PostgreSQL | 18 | Local install or Docker; Render Postgres 18 in production |
| Git | 2.40+ | Conventional Commits |
| Editor | VS Code or Cursor | Extensions below |

Recommended editor extensions:

- ESLint (frontend)
- oxc (oxlint, backend)
- Prettier
- Prisma
- Tailwind CSS IntelliSense
- GitLens
- Conventional Commits
- Vitest

## 2. Technology stack

| Layer | Now | Target |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Router (`src/` in the root); own kk/ru dictionaries in `src/i18n/` (no i18n library) | same |
| Backend | NestJS 12 on Node.js 24, ES Modules, Zod validation (`backend/src/`) | same |
| Database | PostgreSQL 18, Prisma 7 with migrations (`backend/prisma/`) | same |
| Auth | JWT (HS256) in an `httpOnly` `SameSite=Strict` cookie, argon2 password hashes | same |
| SMS | SMS sender chosen by `SMS_PROVIDER`; only `mock` exists (codes go to the server console) | a real SMS provider |
| AI worker | none yet | Separate Node process reading the `ai_jobs` table (jobs are already queued) |
| Tests | Vitest in both apps (Testing Library and jsdom in the frontend, supertest e2e in the backend); both apps fail below 80% coverage (`vite.config.ts`, `backend/vitest.config.ts`); two browser e2e tests with Playwright (Chromium) in `e2e/` (TR-08 award issue, TR-11 organization registration to award), run by `npm run test:e2e:web` against local servers and seed data | 80% threshold in both apps |
| Lint | ESLint in the frontend, oxlint (`--type-aware`) in the backend | same |
| CI | GitHub Actions (`.github/workflows/ci.yml`): lint, type-check, tests with coverage and build for the frontend; lint, type-check and unit tests with coverage for the backend; backend e2e against PostgreSQL 18 | same |
| Deployment | Docker image on Render, one origin for API and frontend ([docs/deployment.md](docs/deployment.md)) | same |

## 3. Repository structure

```
EduPortfolioKZ/
├── src/                    # frontend (React): api/, i18n/, routing/, stores/, types/, ui/, validation/
├── index.html, vite.config.ts, package.json   # frontend build and tests
├── e2e/, playwright.config.ts                 # browser e2e tests (Playwright)
├── backend/
│   ├── src/                # NestJS modules: auth/, awards/, organization-awards/, health/, common/, prisma/
│   ├── test/               # e2e tests (vitest.config.e2e.ts)
│   ├── prisma/             # schema.prisma, migrations/, seed.ts
│   └── .env.example        # copy to backend/.env
├── docs/                   # specifications, database schema, diagrams, deployment
├── Dockerfile              # production image (Render)
├── README.md
├── development.md
└── claude.md
```

## 4. Local setup

See [README.md → Local setup](README.md#local-setup): backend and frontend commands, the Prisma 7 steps after `git pull` with a changed schema, and the Windows `EPERM` note. Creating the database user and database: [README.md → Database setup](README.md#database-setup).

## 5. Environment variables

All server variables are listed with comments in [`backend/.env.example`](backend/.env.example). Copy it to `backend/.env` and fill in the secrets; never commit `.env`. Required: `DATABASE_URL`, `IIN_HMAC_KEY`, `IIN_ENCRYPTION_KEY`, `JWT_SECRET`. Optional: `PORT`, `APP_BASE_URL`, `SMS_PROVIDER`, `SMS_MOCK_ALLOWED_IN_PRODUCTION`, `SMS_API_KEY`, `RATE_LIMIT_DEFAULT` / `RATE_LIMIT_STRICT` / `RATE_LIMIT_SMS` (see [README.md → Rate limit variables](README.md#rate-limit-variables)), `STATIC_DIR`, `SEED_PASSWORD`, `LLM_API_KEY`, `LLM_MODEL`. The frontend has no environment variables.

Deployment to Render (Docker, single origin), production variables and seeding the Render database: see [docs/deployment.md](docs/deployment.md).

## 6. Git workflow

- `main` is always working. Larger changes go through branches and pull requests.
- Branches: `feat/<name>`, `fix/<name>`, `docs/<name>`, `chore/<name>`.
- Small, frequent commits, one logical change each.

### Conventional Commits

Format: `type(scope): short description`

| Type | Use for |
|---|---|
| `feat` | new feature |
| `fix` | bug fix |
| `docs` | documentation only |
| `refactor` | code change without behavior change |
| `test` | adding or changing tests |
| `chore` | tooling, dependencies, config |
| `ci` | CI pipeline |

Examples:

```
docs: add README and specifications
feat(frontend): render awards from API with fetch
chore(backend): initialize Node.js project with ES modules
feat(auth): add student registration with SMS code
fix(otp): expire code after 5 minutes
```

## 7. Code standards

- TypeScript strict mode, zero explicit `any`. `npm run lint` must pass: ESLint in the frontend, oxlint in the backend (`backend/.oxlintrc.json`: `no-explicit-any`, `no-floating-promises`).
- Prettier: `backend/.prettierrc` (single quotes, trailing commas, `printWidth` 100; `npm run format` in `backend/`). The frontend has no Prettier config or dependency yet.
- All input validated at the API boundary (Zod).
- REST: nouns in URLs, correct status codes, JSON errors `{ "error": { "code", "message" } }`.
- No secrets in code. No IIN or phone in logs.
- Every public endpoint has a rate limit.
- New behavior needs a test; statement coverage at least 80%.

## 8. Roadmap (15 weeks)

| Week | Focus | Result |
|---|---|---|
| 1 | Systems and AI orchestration | Repository initialized, AI tools set up |
| 2 | Software engineering blueprint | Idea, personas, first requirements |
| 3 | Frontend foundations (vanilla JS) | `frontend/` with fetch and DOM rendering; scope and draft plan |
| 4 | React 19, TypeScript, Zustand | **Deliverable 1 submitted**; frontend migrated to Vite + React + TS |
| 5 | Node.js ES Modules REST API | `backend/` skeleton, health endpoint, typed API client |
| 6 | PostgreSQL schema and migrations | **Milestone:** Prisma schema and migrations for all tables |
| 7 | Auth | Student registration, mock SMS OTP, login, kk/ru |
| 8 | Midterm exam | **Milestone:** Midterm |
| 9 | UML system diagrams | **Milestone:** class, sequence, state and ER diagrams |
| 10 | Organizations and awards | Admin approval, events, awards, matching on registration |
| 11 | Sharing | Share links, QR, public verification page, revoke |
| 12 | Audit and corrections | Audit log, change requests, award statuses |
| 13 | AI background worker | `ai_jobs` queue, rule checks, LLM flags, Admin review |
| 14 | Hardening | Tests at 80%+, rate limits, responsive check, bug fixes |
| 15 | Final application | **Milestone:** final capstone and oral defense |

Mapping to the stages of the Application Development Plan: stages 1-2 (frontend with mock data) are weeks 3-4; stage 3 (server and database) is weeks 5-7; stage 4 (security) is weeks 7 and 14; stage 5 (audit and corrections) is week 12; stage 6 (pilot) follows week 15.

## 9. Definition of done

- Feature works as described in `docs/specifications.md`
- Tests pass, lint and type-check pass, CI green
- Docs updated if behavior changed
- Commit messages follow Conventional Commits
- Every line of AI-generated code has been read, understood and verified
