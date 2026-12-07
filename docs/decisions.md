# Technical decisions

Short reasons for the main choices in EduPortfolio KZ. Requirement IDs refer to [specifications.md](specifications.md).

## Architecture

| Decision | Why | Alternative we did not take |
|---|---|---|
| Three layers: React client, NestJS API, PostgreSQL | Clear split of responsibilities: the browser only shows data and calls the API; business rules live in the API; the database enforces rules that must never break (NFR-12). | Putting logic in the client, which a user can change. |
| Backend layers controller → service → repository | Controllers handle HTTP and validation, services hold the rules (matching, statuses, consent), repositories are the only place that uses Prisma. Each layer is tested with the next one mocked. | Calling Prisma from controllers: shorter, but hard to test and to read. |
| One origin: the API serves the built frontend (`/api` + `dist/`) | The `SameSite=Strict` session cookie works without CORS, and one Docker image is one Render service. | Separate frontend hosting, which needs CORS and a weaker cookie. |
| Shared API types in import-free `*.types.ts` files in `backend/` | Client and server use the same request/response types, so a changed field breaks `typecheck` on both sides. | Writing the types twice, which drifts apart. |

## Technologies

| Choice | Why |
|---|---|
| **NestJS 12** | Modules, dependency injection, guards (`SessionGuard`, `RolesGuard`) and pipes give the structure from the course lectures; easy to unit-test with mocks. |
| **PostgreSQL 18** | Relational data with strong rules: foreign keys, `CHECK` constraints (BIN format), unique document number per organization, triggers that make `audit_log` append-only and forbid deleting awards (FR-18, FR-19). `uuidv7()` gives time-ordered ids. |
| **Prisma 7** | Type-safe queries generated from one schema, and versioned SQL migrations that run on every deploy (`prisma migrate deploy`). Custom SQL (triggers, checks) is added in the migration file. |
| **Zod 4** | Every body, query and path parameter is validated at the API boundary (NFR-3), with one error format `{ error: { code, message } }` and 422 for bad input. |
| **React 19 + Vite + TypeScript strict** | Fast dev server with an `/api` proxy, strict types with no `any` (NFR-3). |
| **Zustand** | Small stores with async actions (session, awards, share links) without Redux boilerplate. |
| **Tailwind 4** | Responsive layouts from 360 px (NFR-2) without writing separate CSS files. |
| **Vitest + Testing Library, Playwright** | One test runner for both apps; UI tests query by role and label like a user; Playwright for one real-browser journey. |
| **Docker on Render (free)** | One reproducible image; deployment was optional, but a live site makes the demo independent of our laptops. |

## Security and personal data

| Decision | Why |
|---|---|
| IIN and phone encrypted with **AES-256-GCM**, searched by **HMAC-SHA256** hash | The database never holds them in plain text, but we can still find a student by IIN (NFR-5). |
| Passwords and OTP codes hashed with **argon2** | Current recommended password hash; login takes the same time with or without an account. |
| Session: **JWT (HS256 only)** in an `httpOnly`, `Secure`, `SameSite=Strict` cookie, 8 h | JavaScript cannot read the token, and other sites cannot send it (NFR-5). |
| Share link token: 256 random bits, only its **SHA-256** stored, shown once | A database leak does not reveal working links (FR-14). |
| Registration claims existing awards only when IIN **and** name **and** phone match | Prevents someone with only an IIN from taking another student's awards (FR-9, FR-10). |
| Rate limits per IP and endpoint (`@nestjs/throttler`) | Stops guessing of OTP codes, passwords and share tokens (NFR-7). |
| Mock SMS provider | No paid SMS gateway for a course project; codes go to the server log. Listed in [limitations.md](limitations.md). |
| Age from the IIN, no stored birth date | Data minimisation (NFR-6): we do not keep a second copy of personal data. |
