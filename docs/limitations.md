# Security, limitations and requirement coverage

Status on 2026-12-08, based on the code in this repository rather than on the plan. Requirement IDs refer to [specifications.md](specifications.md).

## Security: what is done

| Measure | Where |
|---|---|
| IIN and phone are stored encrypted with AES-256-GCM, plus an HMAC-SHA256 hash for lookup. Two separate 32-byte keys are used. | `backend/src/common/identity/identity-crypto.ts` |
| Passwords and OTP codes are hashed with argon2. Login checks a dummy hash when the account does not exist, so the response time does not reveal it. | `backend/src/auth/registration.service.ts`, `otp.service.ts`, `login.service.ts` |
| Sessions use a JWT (HS256, 8 h) in an `httpOnly`, `SameSite=Strict` cookie, which is `Secure` in production. The token is never visible to JavaScript. | `backend/src/auth/session/` |
| Rate limits per IP and endpoint (NFR-7): 60/min by default, 10/min for login, verify-otp, organization registration, `GET /v/:token` and the award PDF (`GET /me/awards/:id/certificate.pdf`), and 5/min for register and resend-otp. Above the limit the API returns 429 with `Retry-After`. | `backend/src/common/rate-limit/rate-limit.ts`, `backend/src/app.module.ts` |
| Share links use a 256-bit random token (`randomBytes(32)`, base64url). Only its SHA-256 hash is stored. Links can expire or be revoked, and a revoked link returns 410. | `backend/src/share-links/share-token.ts` |
| Database triggers make `audit_log` append-only (no UPDATE, DELETE or TRUNCATE) and block DELETE or TRUNCATE on `awards`. CHECK and UNIQUE constraints enforce other rules. Tested by direct SQL (except TRUNCATE). | `backend/prisma/migrations/20261109155942_init/migration.sql`, `backend/test/db-constraints.e2e-spec.ts` |
| Every create, edit and status change writes an `audit_log` row in the same transaction. | the services under `backend/src/` |
| Consent to personal data processing is required and stored with a timestamp. A student under 18 also declares guardian consent (guardian name and relation, timestamp). A minor without it cannot create share links or download the award PDF (its QR code is a share link). | `backend/src/auth/registration.service.ts`, `backend/src/share-links/share-links.service.ts` |
| IIN and phone never appear in responses or logs. The verifier page shows neither. The error filter logs only the error class and path, and the mock SMS log shows the code but not the phone. | `backend/src/common/errors/all-exceptions.filter.ts`, `backend/src/auth/sms/dev-sms-sender.ts` |
| Every request body, query and parameter is validated with Zod. | `backend/src/common/validation/zod-validation.pipe.ts` |

## Known limitations

### Operations and infrastructure
- **SMS is a mock.** No SMS is sent, and OTP codes are written to the server log. On Render this is enabled on purpose with `SMS_MOCK_ALLOWED_IN_PRODUCTION=true`, so anyone with log access can see the codes. A real SMS provider is not integrated.
- **The free Render database expires around 24 December 2026.** The free plan has no backups, a restore of the production data was never tested (NFR-8 not met in production), and uptime is not monitored. Only the local database has a documented backup and a tested restore with `pg_dump` and `pg_restore` (2026-12-08, [backup.md](backup.md)).
- **Rate-limit counters live in the memory of one server instance.** They reset on restart, and running several instances would need a shared store such as Redis.
- **Locally, tests can still write to the development database.** Backend e2e tests use a separate database when `DATABASE_URL_TEST` is set in `backend/.env` (README, "Tests"); without it they use `DATABASE_URL`. The Playwright test always uses `DATABASE_URL`, because it drives the running backend. CI runs the backend e2e tests against a fresh database. Test cleanup cannot remove awards or audit rows (the triggers block it), so test data accumulates in whichever database the tests use.
- **The TRUNCATE triggers on `audit_log` and `awards` are not tested.** TRUNCATE takes an ACCESS EXCLUSIVE lock on the table, and the e2e files run in parallel in CI, so such a test could make other tests time out. On `awards`, PostgreSQL also checks the foreign keys that point at the table before the trigger runs, so a plain TRUNCATE fails without reaching it. The UPDATE and DELETE triggers are tested.
- **Performance was measured only on a local machine** (NFR-1, [load-test.md](load-test.md)). With 50 connections for 20 s and rate limits raised, `GET /api/health` had p99 86 ms and `GET /v/:token` had p99 191 ms, with no errors. Render (free plan, cold starts) was not measured, and neither were `GET /me/awards` or award creation.
- **Data is hosted on Render, outside Kazakhstan**, so the data-residency part of NFR-6 is not met.
- **No security headers.** There is no helmet, CSP or HSTS, and HTTPS is provided by Render rather than enforced by the app.
- **`npm audit` reports vulnerable dependencies.** On 2026-12-07 the frontend had 11 (mostly in the ESLint tool chain) and the backend had 6 (in `@nestjs/cli`, `prisma`, `effect`, `minimatch` and `cross-spawn`).
- **Node 24 is not enforced.** There is no `engines` field and no `.nvmrc`.
- **The seed has a built-in default password** for the demo accounts when `SEED_PASSWORD` is not set, and it prints the password to the console. Always set `SEED_PASSWORD` for any shared database.

### Security trade-offs
- **Logout does not revoke the JWT.** It only clears the cookie, so a copied token stays valid until it expires (up to 8 h). A role change also takes effect only at the next login. Suspending an organization works at once, because the organization status is checked on every request.
- **409 `PARTICIPANT_DATA_MISMATCH` leaks information.** It tells a verified organization that the IIN is already in the registry. By trying different values, the organization can also confirm a guessed name and phone for that IIN. The message does not say which field differs, and only verified organizations can call the endpoint.
- **409 answers from `POST /organizations`** (`ORGANIZATION_BIN_EXISTS` or `LOGIN_EXISTS`) show whether a BIN or an email is already registered. This is accepted for clear error messages and limited by the strict rate limit.
- **Guardian consent is declared, not verified.** No SMS goes to the guardian; confirming consent by SMS is future work.
- **The organization staff email is not confirmed.** There is no password reset, password change or email channel.

### Functional gaps
- **Change requests: no merge of duplicates** (UC-4, FR-6; BE-26, FE-22, FE-23). Revoke and change of IIN work through `/api/change-requests` and `/api/admin/change-requests`, with the request form and "My requests" on `/org` and the review block on `/admin`. A request cannot be withdrawn by the organization once sent. `merge_duplicates` is refused with 422: merging two student records (awards, share links, a claimed account) is not built. The Admin cannot restore a `revoked` award (§9.1 "Admin restores").
- **After a change of IIN the old student record stays.** The award moves to the student with the new IIN; the old record (often `unclaimed`) is kept without this award and is never deleted. Share links of the old student keep the row in `share_link_awards`, but `/v/:token` no longer shows the award, because it belongs to another student now.
- **The Admin does not see the new IIN of a `change_iin` request**, only the fact of the change, the reason and the award. The IIN, name and phone are kept encrypted until the decision and checked again on approval (409 `PARTICIPANT_DATA_MISMATCH` keeps the request `pending`, the Admin can then reject it). `SAME_IIN` and `PARTICIPANT_DATA_MISMATCH` on submit tell the organization whether an IIN is known, as award creation already does.
- **The request reason and the Admin comment are free text.** They are shown to the organization, the Admin and (for an approved revoke) the student; nothing stops a user from typing personal data into them.
- **AI review uses a mock model** (UC-5). The worker runs the rule checks and saves flags, but `LLM_PROVIDER` has only `mock` (a fixed low score), so flags come from the rules alone. No real LLM is called.
- **Failed AI jobs have no Admin screen** (FR-24). The Admin reviews AI flags on `/admin` (UC-5 step 4), but `ai_jobs` rows with status `failed` are visible only in the database. After a confirmed flag, the follow-up action on the award (UC-5 step 5) is a revoke change request, which only the organization can submit (on `/org`); the Admin cannot open one from the flag.
- **The AI worker runs inside the API process** (NFR-9 asks for a separate one). It cannot be scaled on its own, and a heavy LLM call would share the API's resources.
- **A job left in `running` is never taken again.** If the process stops while a job is being processed (a deploy, a crash, a Render restart), that job stays `running`. There is no timeout that returns it to the queue.
- **The old queue is processed at the first start.** Every `ai_jobs` row queued before the worker existed (on Render, and locally the jobs earlier e2e runs left in the development database) is processed when the worker starts, 20 per tick. The first run can create flags for old test awards.
- **No warning for a future event date** (UC-2 A5). The award is saved without a warning; the AI worker flags it later (`FUTURE_EVENT_DATE`).
- **Issuing awards at the same time can return 500.** If two awards go to the same new IIN at once, or an award is issued while that student completes `verify-otp`, both requests try to create the same unclaimed student. The second one fails on the unique `iin_hash` and returns 500 instead of retrying.
- **Award status transitions are checked only by the service.** The `award_status` enum limits the values to `active`, `corrected` and `revoked`, but the database itself would accept any transition, for example `revoked` back to `active`.
- **A user with audit entries cannot be deleted.** `audit_log.actor_id` is `ON DELETE SET NULL`, which is an UPDATE of the audit rows, and the append-only trigger rejects it. There is no account deletion in the app yet, so this matters only for manual database work.
- **Events cannot be edited or deleted** (only `POST` and `GET /api/events`). An award edit changes only the place, document number and event title. A new title moves the award to a new event and leaves the old event in place.
- **Award PDF (BE-33): every download makes a new share link for 365 days.** The token cannot be shown again (UC-3 A5), so the server cannot reuse an earlier link; links pile up in "My links", and the student revokes them there (a revoked link makes the QR code of that PDF answer "link is no longer valid"). The PDF has no digital signature: it is a printout of the registry, and only the QR link proves it. There is one template, Russian or Kazakh (`?lang=`). If the award is revoked between the status check and the link, the answer is 422 `AWARDS_NOT_SHAREABLE`, not 409.
- **Admin screens:** the organization list and the AI flag list have no pagination, and the action buttons have no confirmation dialog.
- **Public organization page (FE-28): no pagination.** `GET /api/organizations/:id` returns only the 50 newest events, and `GET /api/organizations` lists every verified organization at once, sorted by the database collation rather than ru/kk alphabet rules. The web client does not use the list yet (the home page, FE-27, will). The event description and registration link (BE-32) are not shown on the page yet.
- **Fact of the week (BE-34): the rotation ignores the year.** The index is only the ISO week number mod the number of active facts, so at the turn of the year (week 52 or 53, then week 1) the order jumps, and the same fact can come twice in a row. Adding, turning on or off a fact changes the count and can change the fact of the current week at once. The week is counted in UTC, so in Kazakhstan (UTC+5) the fact changes on Monday at 05:00.
- **Facts are not checked beyond format.** The source link must be https, but the server does not check that it works or that it supports the text; texts have no review step. The admin list has no pagination.
- **Deleting a fact is permanent.** There is no undo or restore: the only copy is the `before` snapshot in `audit_log`, and putting it back means adding the fact again (with a new id and date). Deleting or turning a fact off shifts the rotation, so the fact of the week can change at once.
- **Home page facts (`GET /facts`) are sent all at once.** No pagination; all active facts are rendered and kept in the page, which is fine for tens of facts, not thousands. The position in the arrows is not kept after a reload: the block starts again from the fact of the week.
- **The organization contact is public.** `contact` is free text from registration and is shown to anyone on `/organizations/:id`. The form refuses more than 9 digits (no phone numbers), but nothing stops a personal name or a personal email. Since FE-28 the field hint on `/register/organization` says the contact is public; organizations registered before that entered it without this warning, and their contact became public without their notice (in the demo data the contacts are synthetic).
- **Only one staff account per organization.**
- **Re-running the seed does not reset "Demo Pending School" to `pending`.**

### UI and documentation
- Mobile layout (NFR-2) was checked only by hand. Some small controls (the "Retry" buttons, "Log in" / "Log out") are under 44 px.
- A form error already on screen stays in the old language after a language switch, until the form is sent again. User data (names, titles) is never translated.
- Prettier is set up only in the backend.
- The PNG and PDF diagrams and the ERD may lag behind the text of the documents.

## Requirement coverage

Status: **Done**, **Partial** or **Not done**. Backend unit tests (`*.spec.ts`) are under `backend/src/`, backend e2e tests (`*.e2e-spec.ts`) under `backend/test/`, frontend tests (`*.test.ts(x)`) under `src/`, and the Playwright test is `e2e/org-award.spec.ts`.

### Functional requirements

| ID | Requirement (short) | Status | Verified by |
|---|---|---|---|
| FR-1 | Organization registration request (`pending`) | Done | `organizations.service.spec.ts`, `organization-registration.e2e-spec.ts`, `RegisterOrganizationPage.test.tsx` |
| FR-2 | Only Admin changes organization status; an unverified organization gets 403 | Done | `admin-organizations.service.spec.ts`, `organization-status-transitions.spec.ts`, `admin-organizations.e2e-spec.ts`, `AdminPage.test.tsx` |
| FR-3 | Verified organization creates events | Done | `events.controller.spec.ts`, `organization-awards.e2e-spec.ts`, `e2e/org-award.spec.ts` |
| FR-4 | Add an award; duplicate document number gives 409 | Done | `organization-awards.service.spec.ts`, `organization-awards.e2e-spec.ts`, `e2e/org-award.spec.ts` |
| FR-5 | Edit place, document number or title; status `corrected` | Done | `organization-awards.service.spec.ts`, `organization-award-edit.e2e-spec.ts` |
| FR-6 | Change requests approved by Admin | Partial: revoke and change of IIN in the API and the UI (`/org`, `/admin`); no merge of duplicates | `change-requests.service.spec.ts`, `change-requests.contracts.spec.ts`, `change-requests.repository.spec.ts`, `change-requests.e2e-spec.ts`, `ChangeRequestForm.test.tsx`, `OrgChangeRequestsContainer.test.tsx`, `AdminChangeRequestsContainer.test.tsx`, `changeRequestsStore.test.ts`, `adminChangeRequestsStore.test.ts` |
| FR-7 | Student registration with IIN validation | Done | `iin.spec.ts`, `auth.contracts.spec.ts`, `auth-registration.e2e-spec.ts`, `src/validation/iin.test.ts` |
| FR-8 | 6-digit SMS code, 5 minutes, account created only after it | Done (mock SMS) | `otp.service.spec.ts`, `auth-registration.e2e-spec.ts`, `RegisterOtpPage.test.tsx` |
| FR-9 | Claim records only on full IIN, name and phone match | Done | `matching.service.spec.ts`, `auth-registration.e2e-spec.ts` |
| FR-10 | Empty profile when no record; partial match gives 409 | Done | `matching.service.spec.ts`, `auth-registration.e2e-spec.ts` |
| FR-11 | Age from IIN; guardian consent under 18 | Partial: declared, no SMS to the guardian | `registration.service.spec.ts`, `share-links.service.spec.ts`, `auth-registration.e2e-spec.ts`, `share-links.e2e-spec.ts`, `award-certificate.e2e-spec.ts`, `RegisterPage.test.tsx` |
| FR-12 | Student sees own awards; revoked ones marked | Done | `student-awards.service.spec.ts`, `me-awards.e2e-spec.ts`, `ProfilePage.test.tsx`, `AwardCard.test.tsx` |
| FR-13 | Share link with selected awards | Done | `share-links.service.spec.ts`, `share-links.e2e-spec.ts` |
| FR-14 | Random token, only the hash stored, validity period | Done | `share-token.spec.ts`, `share-links.e2e-spec.ts` |
| FR-15 | Revoked or expired link returns 410 | Done | `share-links.e2e-spec.ts` |
| FR-16 | QR code for a link | Done; also in the award PDF (BE-33) | `ShareLinksContainer.test.tsx`; PDF: `certificate-view.spec.ts`, `certificate-pdf.spec.ts`, `award-certificate.service.spec.ts`, `me-awards.controller.spec.ts`, `award-certificate.e2e-spec.ts`, `DownloadCertificateButton.test.tsx`, `ProfilePage.test.tsx` |
| FR-17 | Verifier sees no IIN or phone | Done | `share-links.e2e-spec.ts`, `VerifyPage.test.tsx` |
| FR-18 | Audit log on every change; append-only | Done (TRUNCATE trigger not tested) | `db-constraints.e2e-spec.ts` (UPDATE and DELETE rejected); audit rows checked in `organization-award-edit.e2e-spec.ts`, `admin-organizations.e2e-spec.ts`, `auth-registration.e2e-spec.ts`, `share-links.e2e-spec.ts` |
| FR-19 | Awards are never deleted | Done (TRUNCATE trigger not tested; status transitions checked by the service only) | `db-constraints.e2e-spec.ts` (DELETE rejected), `organization-award-edit.e2e-spec.ts` |
| FR-20 | Whole UI in `kk` and `ru` with a switch | Done | `kk.test.ts`, `src/i18n/index.test.ts`, `LanguageSwitcher.test.tsx` |
| FR-21 | Queue an AI job on create or edit | Done | `organization-awards.repository.spec.ts`, `organization-awards.e2e-spec.ts`, `organization-award-edit.e2e-spec.ts`, `ai-review.e2e-spec.ts` |
| FR-22 | No IIN, phone or name sent to the model | Done (mock LLM) | `ai-review.payload.spec.ts`, `ai-review.repository.spec.ts`, `ai-review.service.spec.ts` |
| FR-23 | AI only creates flags | Done | `ai-review.service.spec.ts`, `ai-review.repository.spec.ts`, `ai-review.e2e-spec.ts`, `admin-ai-flags.service.spec.ts`, `admin-ai-flags.e2e-spec.ts` (a reviewed flag leaves the award unchanged), `AdminAiFlagsContainer.test.tsx` |
| FR-24 | 3 retries with backoff, then `failed` | Partial: retries and `failed` work; `failed` jobs are not visible to the Admin (no screen) | `ai-review.service.spec.ts` |
| FR-25 | Login: student by phone, staff by email | Done | `login.service.spec.ts`, `auth-login.e2e-spec.ts`, `LoginPage.test.tsx` |

### Non-functional requirements

| ID | Requirement (short) | Status | Verified by |
|---|---|---|---|
| NFR-1 | Performance: p95 under 1.5 s with 50 users | Partial: met locally for `/api/health` and `/v/:token`; not measured on Render (free plan), and profile and award creation not measured | `docs/load-test.md` (autocannon, local machine) |
| NFR-2 | Usable from a 360 px screen | Partial | manual check only |
| NFR-3 | Strict TypeScript, Zod at the boundary | Done | `npm run typecheck`, `npm run lint`, `zod-validation.pipe.spec.ts`, CI (`.github/workflows/ci.yml`) |
| NFR-4 | At least 80% coverage | Done: both apps fail below 80% (`vite.config.ts`, `backend/vitest.config.ts`; backend unit tests only), enforced in CI | `npm run test:cov`, CI (`.github/workflows/ci.yml`) |
| NFR-5 | HTTPS, argon2, encrypted IIN and phone, httpOnly cookie | Done (HTTPS by Render) | `identity-crypto.spec.ts`, `session-cookie.spec.ts`, `login.service.spec.ts` |
| NFR-6 | Personal data law: consent, guardian, data residency | Partial: consent stored; data hosted outside Kazakhstan | `registration.service.spec.ts`, `auth-registration.e2e-spec.ts` |
| NFR-7 | OTP and per-IP rate limits | Done | `rate-limit.spec.ts`, `rate-limit.e2e-spec.ts`, `otp.service.spec.ts` |
| NFR-8 | 99% uptime, daily backups, tested restore | Partial: local backup and restore tested by hand on 2026-12-08; no backups on Render (free plan), no schedule, uptime not monitored | `docs/backup.md` (row counts match after restore) |
| NFR-9 | Stateless API, indexed hashes, separate worker | Partial: rate-limit counters in memory; the AI worker runs in the API process (jobs are taken with `SKIP LOCKED`, so several instances are safe) | `ai-review.repository.spec.ts` |
| NFR-10 | All text through i18n | Done | `kk.test.ts` (typecheck of `kk` against `ru`) |
| NFR-11 | ESM, Node 24, React 19, NestJS, Prisma 7 | Done | `package.json` files, `Dockerfile` |
| NFR-12 | Rules enforced in the database (triggers, CHECK, UNIQUE) | Done | `db-constraints.e2e-spec.ts` (triggers, CHECK on BIN, UNIQUE document number per organization), `organization-awards.e2e-spec.ts` (409) |
