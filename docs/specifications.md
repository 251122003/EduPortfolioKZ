# Software Requirements Specification (SRS)

**Project:** EduPortfolio KZ — national registry of verified diplomas and certificates
**Course:** PED 741 Software Development Practice
**Team:** Zhasmin, Zhanel
**Version:** 2.0 (Assignment 3)

| Document | Where |
|---|---|
| Database schema and ERD | [database-schema.md](database-schema.md) |
| Behavioral UML: use case, activity, state machine | [diagrams/behavioral/](diagrams/behavioral/) |
| Structural UML: CRC cards, class, sequence | [diagrams/structural/](diagrams/structural/) |
| Executable schema | [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) |

## 1. Introduction

### 1.1 Purpose

This document specifies what EduPortfolio KZ shall do (functional requirements) and how well it shall do it (non-functional requirements). It is the single reference for design, implementation, testing and grading. Every requirement has an ID so that tests, diagrams and commits can point to it.

### 1.2 Definitions

| Term | Meaning |
|---|---|
| IIN | Individual identification number of a Kazakhstan citizen: 12 digits, encodes the birth date, ends with a check digit |
| BIN | Business identification number of an organization: 12 digits |
| Award | One diploma or certificate issued to one student for one event |
| Unclaimed record | A student record created by an organization before the student has an account |
| OTP | One-time password: the 6-digit SMS code used to confirm a phone number |
| HMAC hash | Keyed SHA-256 hash; lets the system find a record by IIN without storing the IIN in plain text |
| Share link | A secret URL with a random token that shows a chosen set of awards to anyone who has it |
| Verifier | A university admission officer who opens a share link; has no account |

## 2. Problem space and solution space

### 2.1 Problem space (what is wrong today)

| # | Problem | Who suffers | Consequence |
|---|---|---|---|
| P1 | Olympiad and competition results exist only as paper or PDF diplomas | Students, universities | Diplomas get lost; a student cannot prove an achievement years later |
| P2 | Paper diplomas are easy to forge | Universities, honest students | Admission and scholarship decisions are made on unverified documents |
| P3 | There is no single place that collects results from different organizers | Students | A student keeps dozens of files from schools, districts and national olympiads |
| P4 | Checking a diploma means calling or writing to the organizer | Universities | Verification takes days and often does not happen at all |
| P5 | School pupils' personal data (IIN, phone) is spread across spreadsheets and chats | Students, parents | Risk of leaks; violation of the personal data law |

### 2.2 Solution space (what EduPortfolio KZ does)

| Problem | Solution | Requirements |
|---|---|---|
| P1, P3 | Verified organizations enter results once; the system attaches each award to the student automatically by IIN | FR-3 – FR-5, FR-9, FR-10 |
| P2 | Only admin-verified organizations can issue awards; every change is audited; awards are never deleted; an AI worker flags suspicious records | FR-1, FR-2, FR-18, FR-19, FR-21 – FR-24 |
| P4 | A student creates a share link or QR code; a verifier sees the current status in seconds without an account | FR-13 – FR-17 |
| P5 | IIN and phone are stored encrypted, searched by keyed hash, and never shown to verifiers or sent to AI | NFR-5, NFR-6, FR-17, FR-22 |

### 2.3 System boundary

**Inside the system:** web client (React), REST API (NestJS), PostgreSQL database, background AI review worker.
**Outside the system (external actors):** SMS gateway (sends OTP codes), LLM API (plausibility check), the user's browser.

**In scope (MVP):** organization registration and verification, events and awards, student registration with SMS confirmation, student profile, share links with QR, audit log, corrections, kk/ru interface, background AI review.
**Out of scope (later):** integration with ministry databases, eGov/EDS login, mobile apps, bulk import from national registries, payments.

## 3. User personas

| Persona | Profile | Goals | Pain points today | Tech level |
|---|---|---|---|---|
| **Aruzhan, student (17)** | 11th grade, Shymkent; won a regional math olympiad and two district competitions | Keep all achievements in one place; show them to universities abroad and in Kazakhstan | Diplomas are photos in her phone gallery; one was lost | Uses a smartphone daily; no laptop of her own |
| **Gulnara, organizer (42)** | Methodologist at a regional education department; runs 6 olympiads a year with ~500 participants each | Publish results fast and once; stop answering "is this diploma real?" calls | Fills Excel sheets, prints and signs diplomas by hand | Office software; comfortable with web forms |
| **Daniyar, admission officer (35)** | University admission office; checks 2,000 applications per season | Confirm in seconds that a diploma is genuine and not revoked | Has to email organizers; forged diplomas slip through | Works on a desktop browser all day |
| **Admin (project team, later the ministry)** | 1–2 people who run the registry | Keep the registry trustworthy: approve real organizations, resolve disputes | — | High |

## 4. Roles and permissions

| Action | Student | Organization | Admin | Verifier |
|---|---|---|---|---|
| Register | yes (SMS) | request, then verified by Admin | created manually | no account |
| Log in with | phone + password | email + password | email + password | — |
| View own awards | yes | no | yes | only via link |
| Create / edit events and awards | no | own only | yes | no |
| Request a global change | no | yes | approves | no |
| Verify organizations | no | no | yes | no |
| Create share link | yes | no | no | no |
| View audit log | no | own records | all | no |
| Review AI flags | no | no | yes | no |
| View a verified organization's public page (name, type, contact, events; FE-28) | yes | yes | yes | yes, no account |

## 5. Use cases

The use case diagram and the full tabular specifications (actors, pre/post-conditions, `<<include>>` / `<<extend>>`) are in [diagrams/behavioral/use-case-diagram.md](diagrams/behavioral/use-case-diagram.md). Summary:

| ID | Use case | Primary actor | Main requirements |
|---|---|---|---|
| UC-1 | Student registers and receives awards | Student | FR-7 – FR-12 |
| UC-2 | Organization enters awards | Organization | FR-3, FR-4, FR-21 |
| UC-3 | Student shares portfolio, university verifies | Student, Verifier | FR-13 – FR-17 |
| UC-4 | Correction of an award | Organization, Admin | FR-5, FR-6, FR-18, FR-19 |
| UC-5 | Background AI review of new awards | AI worker, Admin | FR-21 – FR-24 |

### UC-1: Student registers and receives awards

- **Actor:** Student. **Secondary:** SMS gateway.
- **Preconditions:** the student has a 12-digit IIN and a phone that receives SMS; no account exists for this IIN.
- **Main success scenario:**
  1. Student opens the registration page and selects Kazakh or Russian.
  2. Student enters IIN, full name, phone and password and ticks the consent to personal data processing (sent as `consent: true`).
  3. If the IIN shows the student is under 18 (the server counts the age from the IIN on its own UTC clock; no age flag from the client is accepted), the student also enters the guardian's full name and relation (`mother`, `father` or `guardian`) and declares that the guardian agrees (fields `guardianFullName`, `guardianRelation`, `guardianConsent: true`). The consent is declared by the student, not confirmed by the guardian (variant A).
  4. System validates the IIN format and checksum and checks that the IIN is not registered yet (lookup by HMAC hash).
  5. System sends a 6-digit SMS code valid for 5 minutes.
  6. Student enters the code.
  7. System creates the user and searches for an unclaimed student record matching IIN + full name + phone.
  8. System links the record, marks it `claimed` and opens the profile with all attached awards.
- **Alternative and error flows:**
  - A1. Invalid IIN format or checksum: form error, no SMS is sent.
  - A2. IIN already registered: generic failure message that does not reveal whether the IIN exists.
  - A3. Wrong code: attempt counter increases; after 5 attempts the code is locked for 15 minutes.
  - A4. Code expired: student requests a new code (at most one per 60 seconds and 3 per hour per phone).
  - A5. No student record with this IIN: an empty profile is created.
  - A5a. A record with this IIN exists, but the normalized full name or the phone differs: 409 `STUDENT_DATA_MISMATCH` with one generic text ("data does not match the organizer's record, contact the organizer") that does not say which field differs; no account is created and no awards are attached.
  - A6. Under 18 without the guardian fields (any of `guardianFullName`, `guardianRelation` missing or `guardianConsent` not exactly `true`): 422 `VALIDATION_ERROR` naming each missing field (for example `guardianConsent: Guardian consent is required`), no SMS is sent. With the fields, they travel inside the encrypted pending registration (`otp_codes.payload_encrypted`); on a correct code the student record gets `guardian_consent_at` (time of verify-otp), `guardian_relation` and the guardian's name encrypted, and verify-otp answers `guardianConsentRequired: false`. This also applies when a minor claims a record an organization created. For an adult the guardian fields are checked for shape but then ignored and never stored (the client may count the age differently on a birthday, so a 422 would block an honest user). `guardianConsentRequired: true` is now returned only for a minor whose registration was started before BE-23 (no guardian data in the payload). Until `guardian_consent_at` is set, such a student under 18 sees own awards but cannot share them: `POST /me/share-links` answers 403 `GUARDIAN_CONSENT_REQUIRED` and creates nothing (FR-11, BE-24). The `/register` page (FE-20) also counts the age from the IIN and shows the guardian fields before sending; when the server still answers 422 naming guardian fields (the age differs on a birthday), the page shows the guardian block with an error under each named field.
  - A7. No consent to personal data processing (`consent` missing, `false` or not a boolean `true`): 422 `{ "error": { "code": "VALIDATION_ERROR", "message": "consent: Consent is required" } }`, no SMS is sent.
- **Postconditions:** user account exists, student is `claimed`, code is marked used, event is written to the audit log. The guardian's name and relation are never logged, written to `audit_log` (the `student` entry carries only `guardianConsentAt`), put in URLs, returned by any endpoint or echoed in error messages. The consent time is stored in `users.consent_accepted_at`: the server takes it from its own clock when the form arrives (step 2), keeps it in the encrypted pending registration and writes it with the new user in step 7; it is also in the `user:create` audit entry. It is never returned by any endpoint. Users created before this column existed, staff and admins have NULL.

### UC-2: Organization enters awards

- **Actor:** Organization (verified).
- **Preconditions:** organization status is `verified` and the user is logged in.
- **Main success scenario:**
  1. Organization creates an event (title, date, level, subject).
  2. Organization adds an award: participant IIN, full name, phone, place, award type, document number.
  3. System validates the data and looks up the student by IIN hash.
  4. If no student record exists, system creates an `unclaimed` record; otherwise it attaches the award to the existing record.
  5. System saves the award with status `active`, writes the audit log and puts an AI review job in the queue.
- **Alternative and error flows:**
  - A1. Organization is not `verified`: request rejected with 403.
  - A2. Document number already exists for this organization: 409, nothing is saved.
  - A3. Invalid IIN or missing field: 422, nothing is saved.
  - A4. A record with this IIN exists but the full name or phone differs: 409 "participant data does not match"; the organization checks the data or files a change request.
  - A5. Event date is in the future: warning, the award is saved and flagged for AI review.
- **Postconditions:** award exists with status `active`, audit entry created, AI job queued.

### UC-3: Student shares portfolio, university verifies

- **Actors:** Student, Verifier.
- **Preconditions:** the student is logged in and has at least one award.
- **Main success scenario:**
  1. Student selects awards and a validity period (default 30 days).
  2. System generates a random token, stores only its hash, builds the link and a QR code, and shows them once.
  3. Student sends the link or shows the QR code.
  4. Verifier opens the link.
  5. System checks token, expiry and revocation, then shows student name, selected awards, organization, date, document number and current status. IIN and phone are never shown.
- **Alternative and error flows:**
  - A1. Link expired or revoked: page "link is no longer valid" (410).
  - A2. Unknown token: neutral "not found" page (404), no hints.
  - A3. A selected award was revoked after the link was created: it is shown with a visible "revoked" mark.
  - A4. Too many requests from one IP: 429.
  - A5. Student wants to share again after closing the page: the token cannot be shown again; a new link is created.
- **Postconditions:** share link record exists; revocation makes it unusable immediately.

### UC-4: Correction of an award

- **Actors:** Organization, Admin.
- **Preconditions:** the award belongs to the organization; the organization is `verified`.
- **Main success scenario (global change):**
  1. Organization opens an award and requests a global change (change of IIN, revoke, merge duplicates) with a reason.
  2. System creates a change request with status `pending`.
  3. Admin reviews the request and approves it.
  4. System applies the change, sets the award status to `corrected` or `revoked`, and writes the audit log with before and after values.
- **Alternative and error flows:**
  - A1. Minor edit of own award (place, document number, event title): applied immediately, status becomes `corrected`, audit log written, a new AI review job is queued (FR-21), no Admin step. A new event title moves only this award to a new event with that title (same date, level and subject); the other awards of the old event are not changed. Implemented as `PATCH /awards/:id` (BE-25, §11).
  - A2. Organization tries to change another organization's award: 403.
  - A3. Admin rejects the request: a reason is required, award unchanged, decision logged.
  - A4. Award is already `revoked`: new requests are rejected with 409, except an Admin restore.
- **Postconditions:** award status reflects the decision; audit log contains the full history.
- **Current version (BE-26, §11 "Change requests"; FE-22, FE-23, §10 `/org` and `/admin`):** steps 1–4 and A2–A4 are implemented for `revoke` and `change_iin`, in the API and in the UI (request form and "My requests" on `/org`, "Change requests" on `/admin`). One award has at most one `pending` request (409). `merge_duplicates` is not accepted (422) and the Admin restore is not built (see [limitations.md](limitations.md)).

### UC-5: Background AI review of new awards

- **Actors:** AI worker (system), Admin. **Secondary:** LLM API.
- **Preconditions:** an award was created and a review job is queued.
- **Main success scenario:**
  1. Worker takes the job and builds a sanitized payload (event title, level, subject, date, place, award type, organization name; no IIN, phone or full name).
  2. Worker runs rule checks (duplicate document number across organizations, unusual number of awards for one event, future date) and asks an LLM to assess plausibility.
  3. Worker saves an `ai_flag` with score, reasons and model name.
  4. Admin sees flagged awards in a queue and marks each flag `confirmed` or `dismissed`.
  5. For a confirmed flag the Admin opens a change request or revokes the award.
- **Alternative and error flows:**
  - A1. LLM API error or timeout: retry 3 times with exponential backoff, then job status `failed`; the award is unaffected.
  - A2. Model returns invalid output: the output is discarded and only rule-check results are saved.
  - A3. No anomaly found: no flag is created.
- **Postconditions:** flags exist for suspicious awards. The worker never changes award status by itself; the decision always belongs to a human.

## 6. Functional requirements

Priority: **Must** = needed for the MVP demo; **Should** = planned for the MVP, can slip. Every requirement is verified by an automated test unless the last column says otherwise.

### 6.1 Organizations

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-1 | The system shall accept an organization registration request with name, 12-digit BIN, type (`school`, `university`, `organizer`, `other`), contact and the email and password of its first staff member, and store the organization with status `pending` together with that staff account. | Must | API test |
| FR-2 | The system shall let only an Admin change an organization's status to `verified`, `rejected` or `suspended`, and shall reject event and award creation (403) from any organization that is not `verified`. | Must | API test |
| FR-3 | The system shall let a verified organization create an event with title, date, level (`school`, `district`, `regional`, `national`, `international`) and subject. | Must | API test + browser e2e |
| FR-4 | The system shall let a verified organization add an award to its own event with participant IIN, full name, phone, place, type (`diploma` / `certificate`) and document number, and shall reject a document number that already exists in the same organization (409). | Must | API test + DB unique constraint + browser e2e |
| FR-5 | The system shall let an organization edit place, document number or event title of its own award, set the award status to `corrected`, and write the change to the audit log. A revoked award cannot be edited (409). Implemented in the API (`PATCH /awards/:id`, BE-25) and as the edit form in "Issued awards" on `/org` (FE-21, §10). | Should | API test (`organization-award-edit.e2e-spec.ts`) |
| FR-6 | The system shall route a change of IIN, a revocation or a merge of duplicates through a change request that takes effect only after Admin approval. Implemented for revocation and change of IIN in the API (`/change-requests`, `/admin/change-requests`, BE-26, §11) and the UI (`/org`, `/admin`, FE-22, FE-23, §10); merge of duplicates is not implemented yet. | Should | Unit + API test (`change-requests.service.spec.ts`, `change-requests.e2e-spec.ts`); UI tests (`ChangeRequestForm.test.tsx`, `OrgChangeRequestsContainer.test.tsx`, `AdminChangeRequestsContainer.test.tsx`) |

### 6.2 Students

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-7 | The system shall let a student start registration with IIN, full name, phone and password, and shall reject an IIN with a wrong format, impossible birth date or wrong check digit (422) before sending any SMS. | Must | Unit test (`iin.spec.ts`) + API test |
| FR-8 | The system shall send a 6-digit SMS code valid for 5 minutes and shall create the account only after the correct code is entered. | Must | API test with mock SMS provider |
| FR-9 | The system shall link an unclaimed student record to the new account only when IIN, normalized full name (case, spaces, Ё/Е ignored) and phone all match. | Must | Unit + API test |
| FR-10 | The system shall create an empty profile when no student record has the IIN. When a record has the IIN but the normalized full name or the phone differs, the system shall refuse the registration with 409 and a generic message, and shall never attach awards on such a partial match. | Must | Unit + API test |
| FR-11 | The system shall derive the age from the IIN and mark a student under 18 as needing parental/guardian consent. Current version (BE-23, variant A): under 18 the registration requires the guardian's full name, relation and a declared consent (`guardianConsent: true`), otherwise 422 before any SMS; on verify-otp the server stores `guardian_consent_at`, `guardian_relation` and the encrypted guardian name, and returns `guardianConsentRequired: false`. The `/register` form shows the guardian block for a student under 18 (FE-20). Until `guardian_consent_at` is set, a student under 18 (age from the IIN on the server clock) cannot share awards: `POST /me/share-links` and the award PDF `GET /me/awards/:id/certificate.pdf` (its QR code is a share link, BE-33) answer 403 `GUARDIAN_CONSENT_REQUIRED` (BE-24); own awards, the link list, revoke and `/v/:token` work as before. An SMS confirmation sent to the guardian is future work. | Must | Unit test (`isMinor`, `share-links.service.spec.ts`) + API test |
| FR-12 | The system shall show a logged-in student all own awards with status `active`, `corrected` or `revoked`, with revoked awards visibly marked, and the student's own full name. | Must | API + UI test |
| FR-25 | The system shall authenticate a student by phone number and password, and staff (organization, admin) by email and password. | Must | API test |

### 6.3 Sharing and verification

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-13 | The system shall let a student create a share link that contains only the awards the student selects (at least one). | Must | API test |
| FR-14 | The system shall build each link from a random token of at least 128 bits, store only the token's SHA-256 hash, and let the student choose a validity period (default 30 days). | Must | Unit test + DB check |
| FR-15 | The system shall let a student revoke a link at any time, after which the link shall answer 410 within one request. | Must | API test |
| FR-16 | The system shall generate a QR code for every new link. The student can also download a PDF confirmation of one award with a QR code of a new 365-day link (BE-33, §11). | Should | UI test; PDF: unit + API test (`certificate-pdf.spec.ts`, `award-certificate.e2e-spec.ts`) |
| FR-17 | The system shall show a verifier the student name, the selected awards, organization, date, document number and current status, and shall never show IIN or phone. | Must | API test checks the response body |

### 6.4 Audit and corrections

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-18 | The system shall record every create, update and status change in the audit log with actor, entity, action, time, and before/after values, and shall reject any UPDATE or DELETE of an audit row. | Must | DB trigger test |
| FR-19 | The system shall never delete an award; awards change only between `active`, `corrected` and `revoked`. | Must | DB trigger test |

### 6.5 Localization

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-20 | The system shall offer the whole interface in Kazakh and Russian with a language switch on every page. | Should | Missing-key check in CI |

### 6.6 AI review

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| FR-21 | The system shall queue a background review job for every new or corrected award. | Should | API test checks `ai_jobs` |
| FR-22 | The AI worker shall send no IIN, phone or full name to an external model. | Must | Unit test on the payload builder |
| FR-23 | The AI worker shall only create flags; only an Admin shall change an award's status. | Must | Code review + test |
| FR-24 | The AI worker shall retry a failed job up to 3 times with exponential backoff and then mark it `failed`, visible to the Admin. | Should | Unit test with a failing LLM stub |

**Implementation (BE-27, `backend/src/ai-review/`).**
- The worker runs inside the API process (Render runs one service), not as a separate service (see NFR-9 in [limitations.md](limitations.md)). `AiReviewScheduler` starts a timer every `AI_WORKER_INTERVAL_MS` (default 10 000 ms). `AI_WORKER_ENABLED=false` turns the timer off; the e2e tests run with it off. A tick takes due jobs one by one, at most 20, and a tick that is still running is not started again.
- A job is taken with one statement: `UPDATE ai_jobs SET status = 'running'` for the oldest `queued` job whose `run_after <= now`, picked with `FOR UPDATE SKIP LOCKED`. Parallel ticks or instances never take the same job.
- Payload (FR-22) is built field by field by `buildAiReviewPayload`: event title, level, subject and date, place, award type, organization name. The award is read with no student fields at all. The document number is used only by the rule checks inside the database and is never sent to the model.
- Rule checks (they run without the LLM): `DUPLICATE_DOCUMENT_NUMBER` (the same number in another organization, weight 0.9), `MANY_AWARDS_FOR_EVENT` (more than 100 awards for the event, 0.5), `FUTURE_EVENT_DATE` (event date after today, UTC day, 0.7).
- LLM: interface `LlmClient`, chosen by `LLM_PROVIDER`. Only `mock` exists (the default): no network call, always `{ score: 0.1, reasons: [] }`, model `mock`. Any other value stops the app from starting. `LLM_API_KEY` and `LLM_MODEL` are reserved. The answer is validated with Zod (`score` 0–1, up to 5 reasons of up to 200 characters). An invalid answer is discarded and only the rule results are used, with model `null` (UC-5 A2). A call slower than `AI_LLM_TIMEOUT_MS` (default 10 000 ms) counts as an error.
- Flag: created when a rule fired or the model score is 0.5 or more. Score = the highest rule weight or model score. `reasons` = `[{ source: 'rule', code }, ...]` plus `{ source: 'llm', code: 'LLM_ASSESSMENT', details: [...] }` for a model anomaly. With no anomaly no flag is created (A3) and the job becomes `done`.
- Retries (FR-24, UC-5 A1): an LLM error or timeout increases `attempts` and puts the job back to `queued` with `run_after = now + AI_RETRY_BASE_MS · 2^(attempts − 1)` (default 30 s, then 60 s) and `last_error` (error class and message, at most 500 characters). The third failure sets `failed`, `finished_at` and `last_error`. Because the rule checks do not depend on the LLM, a flag from the rules (model `null`) is still saved then. `failed` jobs are visible in the database only; there is no Admin screen for them yet. The flags themselves are reviewed on `/admin` (BE-28, FE-24, §11).
- FR-23: the worker writes only `ai_flags`, `ai_jobs` and `audit_log`. Its repository has no method that writes awards. The flag, the final job status and their audit entries are written in one transaction: `ai_flag` / `create` (`after { awardId, score, model, ruleCodes }`) and `ai_job` / `done` or `failed` (`before { status: 'running' }`, `after { status, attempts, flagged }`), both with `actor_id = NULL` (the system). Taking a job and a retry are not audited.
- Logs carry only the job id, attempt number, outcome, rule codes and the error class: no payload, titles, names or document numbers.
- Tests: `ai-review.payload.spec.ts` (FR-22), `ai-review.rules.spec.ts`, `ai-review.service.spec.ts` (flag, no flag, invalid answer, retries, `failed`, no award write), `ai-review.scheduler.spec.ts`, `ai-review.repository.spec.ts`, `test/ai-review.e2e-spec.ts` (an award with a future date gets a flag, the award stays `active`).

## 7. Non-functional requirements

| ID | Area | Requirement (measurable) | How it is checked |
|---|---|---|---|
| NFR-1 | Performance | The API shall answer profile, verification and award-creation requests in under **1.5 s at the 95th percentile** with **50 concurrent users**; `GET /api/health` in under **200 ms**. | Load test (autocannon) before release |
| NFR-2 | Responsive UI | The UI shall be usable from **360 px** width; layouts checked at 375, 768 and 1280 px. | Manual check, screenshots in PR |
| NFR-3 | Type safety | All code shall compile with TypeScript `strict: true` and **zero** explicit `any` (lint rule `no-explicit-any` = error); every request body, query and path parameter shall be validated with Zod at the API boundary. | `tsc` and `oxlint` in CI |
| NFR-4 | Testing | Each app shall keep at least **80% statement coverage**. | Coverage threshold fails CI |
| NFR-5 | Security | Traffic shall use **HTTPS only**; passwords shall be hashed with **argon2**; IIN and phone shall be stored with **AES-256-GCM** and searched by **HMAC-SHA256**; the guardian's full name (FR-11) shall be stored with **AES-256-GCM** too; IIN and phone shall never appear in logs, URLs, public pages or audit entries; JWT shall be kept in an `httpOnly`, `Secure`, `SameSite=Strict` cookie. | Unit tests (`identity-crypto.spec.ts`), code review, log checks |
| NFR-6 | Privacy | The system shall comply with the Law of the Republic of Kazakhstan "On personal data and their protection": collect only listed fields, require guardian consent under 18, and keep data inside the country for production. | Review before pilot |
| NFR-7 | Anti-abuse | OTP codes shall expire after **5 min** and lock after **5** wrong attempts for **15 min**; at most **one SMS per phone per 60 s** and **3 SMS per phone per hour**; login, OTP check (`verify-otp`), organization registration (`POST /organizations`) and public verification shall be limited to **10 requests per minute per IP**, registration and resend (each sends an SMS) to **5**, every other route to **60** (then 429 `TOO_MANY_REQUESTS` with a `Retry-After` header). Each limit is counted per client IP **and per endpoint** (`@nestjs/throttler` keys the counter by controller, handler and IP), not as one counter for all routes. The client IP is taken from `X-Forwarded-For` added by exactly one proxy (`trust proxy` = 1, Render); limits can be changed with `RATE_LIMIT_DEFAULT`, `RATE_LIMIT_STRICT`, `RATE_LIMIT_SMS` (empty = default; a value that is not a positive integer stops the server at start). Current version: counters are kept in the memory of one instance (reset on restart); several instances will need a shared store. Public verification `GET /v/:token` has the strict limit. | Automated tests (`rate-limit.e2e-spec.ts`) |
| NFR-8 | Availability | The production service shall be available **99% per month** (≤ 7.3 h downtime); the database shall be backed up **daily** with a restore tested before release (RPO ≤ 24 h, RTO ≤ 4 h). | Uptime monitor on `/api/health`, restore test |
| NFR-9 | Scalability | The API shall be stateless; lookups shall use indexes on `iin_hash`, `phone_hash`, `token_hash`; the AI worker shall scale separately from the API. | Query plans reviewed |
| NFR-10 | Localization | All user-facing text shall go through i18n with `kk` and `ru` keys. | Missing-key check in CI |
| NFR-11 | Runtime | Both apps shall use ES Modules on Node.js 24 LTS: React 19 + Vite + Zustand on the client, NestJS 12 + Prisma 7 + PostgreSQL 18 on the server. | `package.json` `"type": "module"` |
| NFR-12 | Data integrity | Rules that must never break (BIN format, unique document number per organization, no deleted awards, append-only audit log) shall be enforced by the database itself through constraints and triggers, not only by application code. | Migration review + DB tests |

## 8. Data model

The full schema, ERD and design reasons are in [database-schema.md](database-schema.md); the executable version is [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma). The class diagram in [diagrams/structural/class-diagram.md](diagrams/structural/class-diagram.md) shows the same entities with types and cardinalities.

| Table | Main fields |
|---|---|
| `organizations` | id, name, bin, type, status, contact, created_at, updated_at |
| `users` | id, role, login (staff only), password_hash, locale, organization_id, created_at, consent_accepted_at |
| `students` | id, user_id, iin_hash, iin_encrypted, phone_hash, phone_encrypted, full_name, status, guardian_consent_at, guardian_relation, guardian_full_name_encrypted |
| `events` | id, organization_id, title, event_date, level, subject |
| `awards` | id, organization_id, event_id, student_id, place, type, document_number, status, created_by |
| `change_requests` | id, award_id, requested_by, type, payload, payload_encrypted, reason, status, reviewed_by, review_comment, reviewed_at |
| `share_links` / `share_link_awards` | id, student_id, token_hash, expires_at, revoked_at / share_link_id, award_id |
| `otp_codes` | id, phone_hash, iin_hash, code_hash, payload_encrypted, expires_at, attempts, status |
| `audit_log` | id, actor_id, entity, entity_id, action, before, after, created_at |
| `ai_flags` | id, award_id, score, reasons, model, status, reviewed_by |
| `ai_jobs` | id, award_id, status, attempts, last_error, run_after, finished_at |
| `facts` | id, text_ru, text_kk, source_name, source_url, theme, active, created_at |

## 9. State machines

Diagrams with triggers and guards: [diagrams/behavioral/state-machine-diagram.md](diagrams/behavioral/state-machine-diagram.md).

### 9.1 Award

| From | Event | Guard | To | Side effects |
|---|---|---|---|---|
| (new) | Organization creates award | org `verified` | `active` | audit log, AI job queued |
| `active` | Organization edits own award | owner, org `verified` | `corrected` | audit log, AI job queued |
| `corrected` | Organization edits own award | owner, org `verified` | `corrected` | audit log, AI job queued |
| `active` / `corrected` | Change request approved (non-revoke) | Admin | `corrected` | audit log |
| `active` / `corrected` | Change request approved (revoke) | Admin | `revoked` | audit log |
| `revoked` | Admin restores | Admin | `corrected` | audit log |
| `revoked` | Any other event | - | rejected | 409 |

Current version: both "change request approved" rows are implemented (BE-26): a `revoke` request sets `revoked`, a `change_iin` request moves the award to the student with the new IIN and sets `corrected`. Neither queues an AI job: the AI payload has no student fields, so it would review the same data. "Admin restores" is not implemented.

### 9.2 Organization

| From | Event | To |
|---|---|---|
| (new) | Registration request | `pending` |
| `pending` | Admin approves | `verified` |
| `pending` | Admin rejects | `rejected` |
| `verified` | Admin suspends | `suspended` |
| `suspended` | Admin reinstates | `verified` |

Current version: every transition above is implemented: the registration request (`POST /organizations`, BE-21), and approval, rejection, suspension and reinstatement (`PATCH /admin/organizations/:id`, BE-09, BE-22). Any other transition, including one to the same status, gives 409. `rejected` is final. The table lives in one place in the code (`backend/src/admin/organization-status-transitions.ts`).

### 9.3 Student record

| From | Event | Guard | To |
|---|---|---|---|
| (new) | Organization adds award for unknown IIN | - | `unclaimed` |
| (new) | Student registers, no match | correct SMS code | `claimed` |
| `unclaimed` | Student registers | IIN + name + phone match, correct SMS code | `claimed` |

### 9.4 Share link

| From | Event | To |
|---|---|---|
| (new) | Student creates link | `active` |
| `active` | `expires_at` reached | `expired` |
| `active` | Student revokes | `revoked` |
| `expired` / `revoked` | Any | no change (terminal) |

### 9.5 Change request

| From | Event | To |
|---|---|---|
| (new) | Organization submits | `pending` |
| `pending` | Admin approves | `approved` |
| `pending` | Admin rejects (reason required) | `rejected` |

Current version (BE-26): every transition is implemented (`POST /change-requests`, `PATCH /admin/change-requests/:id`). `approved` and `rejected` are final; any decision about them gives 409. The decision is a conditional update (`WHERE status = 'pending'`) on a locked row, and a partial UNIQUE index allows one `pending` request per award.

### 9.6 OTP code

| From | Event | To |
|---|---|---|
| (new) | SMS sent | `issued` |
| `issued` | Correct code entered | `verified` |
| `issued` | 5 minutes pass | `expired` |
| `issued` | 5 wrong attempts | `locked` |

## 10. Architecture and CRC cards

The backend follows a layered structure: **controller** (HTTP, validation) → **service** (business rules) → **repository** (Prisma, the only layer that touches PostgreSQL). CRC cards for every class are in [diagrams/structural/crc-cards.md](diagrams/structural/crc-cards.md); the HTTP flows are in [diagrams/structural/sequence-diagram.md](diagrams/structural/sequence-diagram.md).

**Frontend.** React SPA in the repository root (`src/`). Routes:

| Path | Page | Access |
|---|---|---|
| `/` | Home | Public |
| `/register` | Student registration | Public |
| `/register/otp` | SMS code confirmation | Public |
| `/register/organization` | Organization registration request (FR-1) | Public |
| `/login` | Sign in | Public |
| `/me` | Student profile | Signed-in users; others are redirected to `/login` |
| `/org` | Organization area: events, "create event" and "issue award" forms, issued awards | Role `organization` only; a guest goes to `/login`, a student to `/me`, an admin to `/admin` |
| `/admin` | Admin area in four tabs: organizations (verify, reject, suspend and reinstate, §9.2), change requests, AI flags, facts | Role `admin` only; a guest goes to `/login`, a student to `/me`, an organization to `/org` |
| `/v/:token` | Public verification | Public |
| `/organizations/:id` | Public page of a verified organization (FE-28) | Public |
| `/privacy` | How the course project uses data (FE-26) | Public |
| any other | 404 | Public |

The browser calls the API only under the **`/api`** prefix on its own origin (for example `/api/auth/me`). The NestJS server itself puts every route under `/api` (`setGlobalPrefix` in `backend/src/app.setup.ts`, also used by the e2e tests). In development the Vite proxy forwards `/api/*` unchanged to `http://localhost:3000`. In production one server is the single origin: it serves the API under `/api`, the built frontend from `dist/` as static files, and `index.html` for any other `GET` path, so React Router opens `/me`, `/login` and `/v/:token` after a reload; an unknown `/api/...` path still gets the JSON 404. The `SameSite=Strict` session cookie works in both cases. Deployment steps: [deployment.md](deployment.md). API payload types live in `backend/src/auth/auth.types.ts`, `backend/src/awards/awards.types.ts` and `backend/src/organization-awards/organization-awards.types.ts`, `backend/src/admin/admin-organizations.types.ts`, `backend/src/change-requests/change-requests.types.ts`, `backend/src/organizations/organizations.types.ts`, `backend/src/share-links/share-links.types.ts` (files without imports) and are shared by both sides.

**Home page announcements (BE-32).** `/` has a section "Upcoming competitions" between the hero and "For whom". It loads the public `GET /api/announcements` without a session (`src/api/announcements.ts`; the data stays in the component, not in a store) and keeps the server order (nearest first). Each card shows the title, the date (DD.MM.YYYY), the level and the subject (named as on `/me`), "Organizer: <name>", the description when it is set and "Registration until DD.MM.YYYY" when the deadline is set; a passed deadline does not hide the card. The link "Go to registration" is shown only when `registrationUrl` passes `isHttpsRegistrationUrl` (`src/validation/registrationUrl.ts`, the same rule as the server); it opens in a new tab with `target="_blank"` and `rel="noopener noreferrer"`, and its accessible name ends with "(opens in a new tab)". Without the link the rest of the card is shown. Cards are one column on phones, two from 640 px. States: loading; empty ("no announcements of upcoming competitions yet"); a failed load shows a quiet text (`role="status"`, not an alert) with "Retry", and the rest of the home page works as usual. Organization data is shown as entered and is never translated. The empty state also has the small shared picture (see "Home page layout" below).

**Home page layout (FE-27).** Blocks of `/` in order: hero, "Upcoming competitions" (BE-32, above), "For whom", "How it works", "Verified organizations", "Did you know?" (`<FactOfWeek />`, BE-34: the fact of the week with ← → arrows to browse all active facts; hidden when there is none), "Frequently asked questions". Texts: `home` in `src/i18n/ru.ts` and `kk.ts`.
- Hero: title, subtitle and the buttons, and next to them a decorative picture (`HeroIllustration`, inline SVG in the project colors: a diploma with a check, a dashed link to a QR code, a verification shield). It has no people, photos, logos or text inside and is hidden from screen readers (`aria-hidden`).
- "How it works": the three numbered steps; each step has a decorative lucide-react icon next to its number (`BuildingComplex`, `GraduationCap`, `ShieldCheck`; `aria-hidden`, 24 px, `text-primary`), in the same row, so the card does not grow taller.
- "Verified organizations": loads the public `GET /api/organizations` without a session through `getPublicOrganizations` in `src/api/organizations.ts` (the data stays in the component, not in a store) and keeps the server order (by name). Each card is one link to `/organizations/:id`: a round avatar with the initials (`initialsOf`, hidden from screen readers), the name as entered (never translated) and the type (the names of the registration form). States: loading; empty ("no verified organizations yet" with the small shared picture `EmptyIllustration`, also used by the empty "Upcoming competitions"); a failed load shows a quiet text (`role="status"`, not an alert) with "Retry"; a retry does not start while a request is still running; the rest of the home page works as usual.
- FAQ: six questions as native `<details>`/`<summary>` (closed by default; no script state): how a university checks a diploma (UC-3), what the status "revoked" means (§9.3, UC-3 A3), what a link shows and does not show (FR-17), how long a link is valid (FR-14, FR-16), students under 18 (FR-11), and that this is a course project with synthetic data (`/privacy`). Answers must stay in line with this document and `/privacy`.

**Registration and sign-in pages (UC-1, FR-25).**
- `/register` has fields IIN, last name, first name, middle name (optional), phone, password and a required checkbox "consent to personal data processing". The client joins the names into `fullName` = "Last First Middle" (the middle name only when given). Without the consent checkbox the form is not sent and the error is shown under the checkbox; with it the client sends `consent: true`, and the server stores the time in `users.consent_accepted_at` and never returns it (UC-1 A7, postconditions). Before sending, the client removes spaces and dashes from the IIN (`normalizeIin`; the same value is sent) and checks it with the same rules as the server (`src/validation/iin.ts`, mirroring `backend/src/common/identity/iin.ts`): 12 digits, digit 7 from 1 to 6, a real birth date and a correct check digit. A wrong format shows "IIN must have 12 digits", any other failure shows "check the IIN: no such number exists"; the error is shown under the field (`aria-describedby`) and the form is not sent. For the other fields the client checks format only (a full phone, see "Phone input" below; password at least 8 characters); the phone operator is checked by the server, and the server checks the IIN again (422). Right under the consent checkbox, outside its label, is the link "How we use data" to `/privacy`; it opens in a new tab (`target="_blank"`, `rel="noopener noreferrer"`, the accessible name ends with "(opens in a new tab)"), so following it never ticks the box and the entered data stays in the form (it is never put in storage to survive a page change).
- Guardian block (FR-11, UC-1 A6; FE-20). The client counts the age from the IIN like the server's `isMinor` (UTC birth date, `isMinorIin` in `src/validation/iin.ts`). While the IIN is incomplete or invalid, or belongs to an adult, the block is hidden. For a student under 18 a group "Consent of a parent or guardian" appears under the password: guardian's full name (1–255 characters after trimming), "relation" select (empty "choose" option, then mother, father, legal representative: `mother` / `father` / `guardian`) and a required checkbox "the parent or guardian agrees to personal data processing". An empty field shows its error under it (`aria-describedby`), the first invalid field gets the focus and nothing is sent. The request carries `guardianFullName` (trimmed), `guardianRelation` and `guardianConsent: true` only while the block is shown; an adult request has none of these keys. When the IIN is changed to a valid adult IIN, the block values and errors are cleared. A 422 `VALIDATION_ERROR` whose message names `guardianFullName`, `guardianRelation` or `guardianConsent` shows the block with an error under each named field and no general alert; any other 422 is shown as before. The block stays shown until the IIN is changed. Guardian data lives only in the page component: never in a store, router state, storage or a log. Text inputs, the select and the checkbox rows are at least 44 px high, one column at 375 px.
- After 202 the page opens `/register/otp` and passes only `otpId` in the router state, never IIN, phone or guardian data. If the state is missing (page reloaded), `/register/otp` asks to start registration again.
- `/register/organization` (FR-1; FE-18) is titled "Organization registration" and sends `POST /api/organizations`. Links to it: the home page hero and "Are you an organization? Submit a registration request" under the `/login` form. Fields: organization name, BIN, type (select `school` / `university` / `organizer` / `other`, default `school`), contact (plain text, hint "will be shown on the public organization page; give a shared email, website or address, not personal data; no phone number", FE-28), staff email (becomes the login) and password. Before sending, the client checks the same rules as the server schema (`registerOrganizationSchema`): name and contact 1–255 characters after trimming, BIN exactly 12 digits (no check digit), at most 9 digits in the contact (otherwise "do not put a phone number in the contact"), email of the form `x@y.z`, password 8–128 characters. Errors are shown under the field (`aria-describedby`), the first invalid field gets the focus and nothing is sent. Name, contact and email are sent trimmed. The types come from `backend/src/organizations/organizations.types.ts` through `src/types/api.ts` (`export type` only; the frontend has no zod, so the schema itself is not imported).
  - Errors: 422 `VALIDATION_ERROR` puts "check this field" under every field named in the server message, or the general text above the button when no field is known; 409 `ORGANIZATION_BIN_EXISTS` is shown under the BIN and 409 `LOGIN_EXISTS` under the email; 429 and any other code are shown above the button by `error.code`. The entered data stays after an error.
  - The button is disabled while the request runs and a second submit sends nothing. After 201 the form is replaced by "request sent, wait for the administrator to verify the organization" and a "Go to sign in" link to `/login`; the form values, the password included, are cleared. The form state lives only in the page component: BIN, email and password are never put in a store or a log.
  - Layout: one column at every width (at most 448 px, like `/register`); inputs, the select and the button are at least 44 px high.
- `/register/otp` takes a 6-digit code. "Send again" is disabled for 60 seconds after each code; a resend replaces `otpId`. Wrong code shows `attemptsLeft`; 423 `OTP_LOCKED` disables the form. After 201 the client loads `/auth/me` and opens `/me`; when `guardianConsentRequired` is true, `/me` shows a notice.
- `/me` (FR-12) is titled "My awards" and loads `GET /api/me/awards`. Under the title the student's full name is shown from the session (`fullName` of `GET /api/auth/me`), also while the awards load; when the session has no name (not a student, or an older session without the field) the line is not shown. The name is kept only in the session store, never in router state, `localStorage` or a log, and is not translated. A summary shows the total number of awards and the number of valid ones; valid means `active` or `corrected` (a corrected award is still genuine, only `revoked` is not). Each award shows type and place (when set), subject, event, level, organization (a link to `/organizations/:id` when the organization is `verified`, plain text otherwise, FE-28), date (DD.MM.YYYY), the document number in a monospace font, and the status as text and color: `active` green "valid", `corrected` yellow "corrected", `revoked` red "revoked". A revoked award is muted and shows `revokeReason` when it is not null. The subject is free text on the server; known codes (`mathematics`, `physics`, `chemistry`) are shown by their name from the dictionary of the current language (`src/i18n/ru.ts`, `src/i18n/kk.ts`), any other value as it is. States: loading; empty ("no awards yet"); an error text chosen by `error.code` with a "Retry" button; 403 `FORBIDDEN` (an organization or admin) shows "this is a student page" without a retry. Awards are cleared before every load, so another user in the same tab never sees the previous list.
- "Download PDF" on `/me` (BE-33). Every award card except a `revoked` one has the button "Download PDF" (at least 44 px) with the note that the PDF gets a QR code and a 365-day link that appears in "My links". The client calls `GET /api/me/awards/:id/certificate.pdf?lang=<current language>` through the API client (`downloadAwardCertificate` in `src/api/awards.ts`, `requestBlob` in `src/api/http.ts`). While it runs the button is disabled and reads "preparing PDF…", and a second click sends nothing. On 200 the browser saves the file under the name from `Content-Disposition` (fallback `EduPortfolio-award.pdf`) and the "My links" list is loaded again. Errors are shown under the button by `error.code`: 403 `GUARDIAN_CONSENT_REQUIRED` "a PDF with a QR code needs the consent of a parent or guardian", 404 "award not found, reload the page", 409 `AWARD_REVOKED` "the award is revoked, no PDF", anything else the general text of that code; the server `message` is never shown.
- `/org` (UC-2) is titled "Organization area" and shows the organization name from `GET /api/auth/me`. The route is guarded by `RequireRole` inside `RequireAuth`: any role other than `organization` is redirected to its own page (`homePathFor`). When the organization status in the session is not `verified`, the page sends no request (FR-2) and shows a text for that status: `pending` "the request is still being reviewed by the administrator", `rejected` "the request was rejected by the administrator", `suspended` "the organization's work was suspended by the administrator; awards cannot be issued or viewed until the administrator reinstates it". The status is read from the session (`GET /api/auth/me`) when the page opens. Otherwise the "Issued awards" section loads `GET /api/awards`. Each award shows type and place (when set), the status as text and color (same colors as on `/me`), participant name, event title, event date (DD.MM.YYYY), the document number in a monospace font and the issue date (UTC day of `createdAt`). Cards are one column on phones, two from 640 px, three from 1024 px. States: loading; empty ("the organization has not issued any awards yet"); an error text chosen by `error.code` with a "Retry" button (disabled while loading; a second load is not started while one runs); 403 `ORGANIZATION_NOT_VERIFIED` (the status changed after sign-in) shows the general text "the organization is not verified by the administrator; awards can be issued and viewed after verification" and 403 `FORBIDDEN` shows "this page is for organizations only", both without a retry. Awards are cleared before every load.
- `/org` events and the award form (UC-2). For a verified organization the page has, in this order, "Events", "Issue an award" and "Issued awards"; from 1024 px the first two stand side by side, below that everything is one column. Inputs, selects and buttons are at least 44 px high. A not verified organization sees only the not-verified text: no forms and no requests.
  - "Events" loads `GET /api/events` and lists title, date (DD.MM.YYYY), level and subject (named as on `/me`). States as for issued awards: loading, empty ("no events yet, create the first one"), an error with "Retry", and the two 403 texts without a retry. The "Create event" form has title, date (`type="date"`), level (select, default `school`) and subject (free text); empty fields are not sent. Under them a group "competition announcement (optional)" (BE-32) has description (up to 2000 characters), registration link (`type="url"`, up to 2048, hint "only an address that starts with https://"), registration deadline (`type="date"`) and the checkbox "show in the announcements on the home page", off by default. The link is checked before sending with the same rule as the server (`src/validation/registrationUrl.ts`: `https://` in any case, parsed by `URL`, non-empty host, no spaces); a wrong link shows "enter a full link that starts with https://" under the field, gets the focus and nothing is sent. Optional fields that are empty after trimming are left out of the body, and `showInAnnouncements: true` is sent only when the box is ticked, so a form with only the four old fields sends the same body as before; a description or a link without the box is saved but not announced. A 422 that names an announcement field shows "check this field" under it. After an error the entered values stay. After 201 the event is added to the list in date order (newest first) and to the award form, the whole form is cleared (the announcement fields too, and the box is unticked, so the next event is not announced by accident) and "event created" is shown.
  - "Issue an award" needs at least one event; with none it shows "create an event first" instead of the form. Fields: event (select, the newest event first), participant IIN, participant full name (one field, "Last First Middle"), phone, award type (diploma / certificate), place (optional, whole number from 1) and document number. Before sending, the client checks the IIN with `src/validation/iin.ts`, a full phone (see "Phone input"), the place and the required fields; it sends the IIN without spaces and dashes and `place: null` when empty. The student is found by the server by IIN; an unknown IIN creates an `unclaimed` student, so there is no "student not found" error.
  - Errors: 422 `VALIDATION_ERROR` puts "check this field" under every field named in the server message (`field: problem; ...`, only the names are read; the param `id` means the event), or the general text when no field is known; 409 `AWARD_EXISTS` is shown under the document number; 409 `PARTICIPANT_DATA_MISMATCH` ("a participant with this IIN exists, but the name or phone differ"), 404 `NOT_FOUND` ("event not found"), 403 `ORGANIZATION_NOT_VERIFIED` and other codes are shown above the button. The entered data stays after an error.
  - After 201 the form shows "award issued", clears every field except the chosen event, moves the focus to the IIN and reloads `GET /api/awards`. Both submit buttons are disabled while their request runs and a second submit is ignored. IIN and phone are kept only in the form, never in a store or a log.
  - Edit an award (FE-21, FR-5, UC-4 A1). An `active` or `corrected` award in "Issued awards" has an "Edit" button; a `revoked` one has none (the server would answer 409 `AWARD_REVOKED`). The form opens inside the same card in place of the details (title and status stay visible), so the card grid keeps its layout; only one award is edited at a time, the "Edit" buttons of the other cards are disabled meanwhile. Fields, filled with the current values: place (optional, whole number 1 – 32767, empty means no place), document number (1 – 100 characters) and event title (1 – 255 characters), plus "Save" and "Cancel". IIN, phone and participant name are not in the form. Wrong values get a text under the field and nothing is sent. `PATCH /api/awards/:id` gets only the changed fields (`place` as a number or `null`, `documentNumber`, `eventTitle`, text trimmed); with no change no request is sent, the form closes and the card shows "no changes". While the request runs both buttons are disabled, "Save" reads "Saving…" and a second submit is ignored.
    - After 200 the card takes the award from the response (status `corrected`, yellow "corrected" as on `/me`, new place, number and event title), the form closes and the card shows "award corrected". When the event title changed, `GET /api/events` is loaded again, because the server moved the award to a new event; this resets the "Issue an award" form, its event choice falls back to the newest event.
    - Errors: 422 `VALIDATION_ERROR` puts "check this field" under every field named in the server message, or the general text; 409 `AWARD_EXISTS` is shown under the document number; 409 `AWARD_REVOKED` ("the award is revoked and cannot be corrected, the list is updated") and 404 `NOT_FOUND` ("award not found, the list is updated") close the form, show the text above the list and reload `GET /api/awards` (the text stays during the reload); 403 `ORGANIZATION_NOT_VERIFIED`, 403 `FORBIDDEN` and other codes are shown above the buttons by `error.code`. The server text is never shown, and the entered values stay after an error.
    - Layout: inputs and buttons are at least 44 px high; on phones the cards are one column and both buttons take the full width, from 640 px they stand side by side.
  - Request a change (FE-22, UC-4 steps 1–2, FR-6). An `active` or `corrected` award in "Issued awards" also has "Request a change" next to "Edit"; a `revoked` one has neither. The form opens in the same card like the edit form; one form (edit or request) is open at a time, and the buttons of every card are disabled meanwhile. On phones the two buttons take the full width one under the other, from 640 px they stand side by side.
    - Fields: "what to change" (select: "revoke the award" `revoke`, default, or "change the participant's IIN" `change_iin`) and the reason (multi-line, required, 1–1000 characters after trimming). For `change_iin` three more fields appear: new IIN (checked with `src/validation/iin.ts` like `/register`: 12 digits, then a real birth date and check digit), participant full name (1–255) and phone (a full number, see "Phone input"). Switching back to `revoke` hides these fields and clears them. A wrong value gets a text under the field, the first wrong field gets the focus and nothing is sent.
    - `POST /api/change-requests` gets `{ awardId, type, reason }` with the trimmed reason; `change_iin` adds `payload { iin, fullName, phone }` (IIN without spaces and dashes, name trimmed, phone as `+7XXXXXXXXXX`). While it runs both buttons are disabled, the submit reads "Sending…" and a second submit is ignored.
    - After 201 the form closes, the card shows "the request is sent and waits for the administrator's decision", and the request is added at the top of "My requests" from the answer. The answer never has the new IIN, name or phone; these live only in the form component and are gone when it closes (never in a store or a log), so they are not shown anywhere after the request is sent.
    - Errors (the server text is never shown, the entered values stay): 409 `SAME_IIN` "the award already has this IIN" under the IIN; 409 `CHANGE_REQUEST_PENDING` ("this award already has a request under review"), 409 `PARTICIPANT_DATA_MISMATCH`, 403 `FORBIDDEN`, 403 `ORGANIZATION_NOT_VERIFIED`, 429 and other codes above the buttons; 422 `VALIDATION_ERROR` that names `reason` puts "check this field" under the reason, any other 422 shows the general text (the server names `payload.*` fields only as `payload`). 409 `AWARD_REVOKED` ("the award is already revoked, a request cannot be filed; the list is updated") and 404 `NOT_FOUND` close the form, show the text above the list and reload `GET /api/awards`, as after an edit.
  - "My requests" (FE-22) comes after "Issued awards" and loads `GET /api/change-requests` (newest first). Each request shows the type, the status as text and color (`pending` amber "under review", `approved` green "approved", `rejected` red "rejected"), the filing date, the award (event title, event date, document number in a monospace font), the reason, the administrator's comment when there is one, and the review date when reviewed. States as for issued awards: loading; empty ("no requests yet"); an error with "Retry"; 403 `ORGANIZATION_NOT_VERIFIED` and `FORBIDDEN` texts without a retry. Requests are cleared before every load. The state lives in `src/stores/changeRequestsStore.ts`. A not verified organization sees neither the button nor the section and sends no request.
  - Known limitation: an event cannot be edited or deleted (the API has only `POST /events` and `GET /events`).
  - Browser e2e test (`e2e/org-award.spec.ts`, Playwright, Chromium, `npm run test:e2e:web`): the seed organization logs in, creates an event, issues an award to a seed student and finds it in "Issued awards", also after a reload. Event title and document number are unique per run. It runs against the local backend and frontend and is not part of `npm test`.
  - Browser e2e test of the whole organization path (TR-11, `e2e/org-registration-journey.spec.ts`, same setup and command): a new organization sends a request on `/register/organization`, the seed admin verifies exactly that organization on `/admin` (its card is found by the name), then the organization signs in with its new email in a separate browser context, creates an event, issues an award to a seed student and finds it in "Issued awards" by the document number (with the event title, participant name and "valid" status), also after a reload. Name, BIN (the last 12 digits of the current time in milliseconds), email, event title and document number are unique per run.
- `/admin` (FR-2; FE-13, FE-19) is titled "Organizations". The route is guarded by `RequireRole` inside `RequireAuth`, like `/org`.
  - Under the title are four tabs: "Organizations", "Change requests", "AI flags", "Facts". Only the chosen tab is shown and only it loads its data (the others are not mounted). The choice lives in the address, `?tab=organizations|change-requests|ai-flags|facts`, so a reload keeps it; no parameter or an unknown value opens "Organizations". Switching replaces the history entry. Accessibility: `role="tablist"` / `tab` / `tabpanel`, `aria-selected`, only the active tab is in the Tab order; ArrowLeft/ArrowRight (wrapping), Home and End move between tabs and the focus follows. On narrow screens (360 px) the tab row scrolls horizontally; each tab is at least 44 px high. Texts: `admin.tabs` in `src/i18n/ru.ts` and `kk.ts`. The layout is in `src/ui/pages/AdminPage.tsx`; the containers of the tabs are unchanged.
  - The "Organizations" tab loads `GET /api/admin/organizations`. A summary shows the number of `pending` ("awaiting review"), `verified`, `rejected` and `suspended` organizations (2 × 2 on phones, one row of four from 640 px). Each organization is a card with its name, "added DD.MM.YYYY" (UTC day of `createdAt`) and the status as text and color: `pending` amber "awaiting review", `verified` green "verified", `rejected` red "rejected", `suspended` gray "suspended".
  - Actions by status (§9.2), each sends `PATCH /api/admin/organizations/:id` with `{ "status": ... }`: `pending` has "Verify" (`verified`) and "Reject" (`rejected`); `verified` has "Suspend" (`suspended`); `suspended` has "Reinstate" (`verified`); `rejected` has no buttons. There is no confirmation dialog. The table of actions lives in `AdminOrganizationsContainer.tsx` (`actionsFor`), the action → status map in the store (`actionStatus`).
  - Buttons are at least 44 px high and full width on phones. One request at a time: while it runs every action button on the page is disabled, the clicked one reads "in progress…", and a second click sends nothing.
  - After 200 the card takes the organization from the answer, the summary is recounted and a text for the action is shown: "organization «name» verified", "the request of organization «name» rejected", "the work of organization «name» suspended", "organization «name» verified again and can issue awards".
  - 409 `ORGANIZATION_STATUS_CONFLICT` shows "the organization status has already changed; the list is updated" and 404 `NOT_FOUND` shows "organization not found; the list is updated", and both reload the list; other errors are shown by `error.code` and keep the list. The server `message` is never shown.
  - States of the list: loading; empty ("no organizations yet"); an error text chosen by `error.code` with a "Retry" button (disabled while loading). Organizations are cleared before every load. The state lives in `src/stores/adminOrganizationsStore.ts`.
  - The "Change requests" tab (FE-23, UC-4 steps 3–4, A3) loads `GET /api/admin/change-requests`; the server order is kept (`pending` first, then newest first). Each card shows the type ("revocation of the award" / "change of the participant's IIN"; the new IIN is never shown), the status (same colors as on `/org`), the filing date, the reason, the organization name, the award (event title, type and place, document number, event date, level, award status) and the decision comment when there is one.
  - Only a `pending` request has "Approve" and "Reject". "Approve" sends `PATCH /api/admin/change-requests/:id` with `{ "decision": "approve" }` at once. "Reject" opens a "reason for rejection" field in the card (required, 1–1000 characters after trimming) with "Reject the request" and "Cancel"; an empty comment shows an error under the field and nothing is sent; otherwise `{ "decision": "reject", "comment": ... }` is sent. One request at a time: while it runs every button of the block is disabled, the clicked one reads "in progress…", and a second click sends nothing.
  - After 200 the card takes the request from the answer (status, comment; no buttons), the rejection field closes and "the request for document № … approved / rejected" is shown. 409 `CHANGE_REQUEST_STATUS_CONFLICT` ("this request has already been reviewed; the list is updated") and 404 `NOT_FOUND` ("request not found; the list is updated") reload the list; 409 `PARTICIPANT_DATA_MISMATCH` and `SAME_IIN` on approval keep the request `pending` and only show the text, so the Admin can reject it; other errors are shown by `error.code`. States of the list: loading, empty ("no requests"), an error with "Retry". The state lives in `src/stores/adminChangeRequestsStore.ts`. The API client is `src/api/changeRequests.ts`.
- While the session is being checked (`GET /api/auth/me` after the page opens), protected pages (`/me`, `/org`, `/admin`) show "loading" (`RequireAuth`) and decide about the redirect only after the check.
- Link to the user's own area, by role, the same page that sign-in opens (`homePathFor` in `src/routing/loginTarget.ts`): student "My profile" (`/me`), organization "Organization area" (`/org`), admin "Admin panel" (`/admin`); texts `nav.cabinet` in `src/i18n/ru.ts` and `kk.ts`. The header shows this one link to every signed-in user and none to a guest. On the home page hero a guest sees "Register", "Verify a diploma" and "Register an organization"; a signed-in user sees the link to the own area (in place of "Register") and "Verify a diploma", without the two registration buttons. While the session is still being checked the user is unknown, so the header and the hero show the guest variant and no error.
- `/login` has two tabs: "Student" (phone + password; the phone field works as in "Phone input") and "Organization / admin" (email + password). Any 401 shows one text, "wrong login or password".
- Phone input (FE-26). Every phone field (`/register`, the student tab of `/login`, "Issue an award" and the `change_iin` request on `/org`) is `PhoneField` (`src/ui/components/PhoneField.tsx`, `type="tel"`) with the rules of `src/validation/phone.ts`, which repeat the server's `normalizePhone`. The form state keeps the entered digits (the "source"), not the text on the screen, so the `+7 ` added for display is never read back as digits of the number. `87011234567`, `+77011234567`, `77011234567` and `7011234567`, typed key by key or pasted (spaces, dashes and brackets are ignored), are all shown as `+7 701 123 45 67` and sent as `+77011234567`; an incomplete number is formatted as far as it goes (`+7 701 12`). A leading `8`, `+7`, `007` and the leading `7` of 11 or more digits that start with `77` are the country prefix; a `7` typed first is read as the first digit of the number until an 11th digit shows it was the country code. Extra digits are never dropped: they stay visible after a space (`+7 701 123 45 67 9`) and the number is not accepted. A number with an explicit country code other than +7 (`+998…`, `+1…`, `00998…`) is shown as entered (`+998901234567`), never turned into a +7 number, and is not accepted. Selecting the whole field (Ctrl+A) and typing or pasting replaces the old number completely. Backspace on a space removes the digit before it; the `+7` prefix is not deleted on its own; the caret stays after the same digit while the text is formatted; the field can be cleared completely. The form accepts the phone only with exactly 10 digits after `+7` ("a Kazakhstan number is needed: +7 and 10 digits, e.g. +7 701 234 56 78" on `/register` and `/login`, "check the phone number" on `/org`, under the field on submit, with the focus on it and no request) and sends it as `+7XXXXXXXXXX`, the form the server stores; the server still checks the operator (422).
- Footer and `/privacy` (FE-26). Every page ends with a footer (`<footer>`, `src/ui/components/Footer.tsx`): a short description of the project, the link "Privacy" to `/privacy`, the language switch, "© 2026 EduPortfolio KZ" and "Course project. The data is synthetic." `/privacy` is public and is titled "How we use data". In plain words, in Russian and Kazakh, it says: this is a course project with synthetic data (do not enter a real IIN or phone); which data is used (student: IIN, full name, phone, password, the consent time and the interface language; for a minor the guardian's full name and relation; organization: name, BIN, type, contact, staff email and password; awards as entered by the organization); why (matching awards by IIN + name + phone, the SMS code, sign-in, guardian consent before a minor can share); how it is kept (IIN, phone and the guardian's name encrypted and searched by hash, the password only as a hash, IIN and phone never on a page, in a link or a log, awards never deleted and every change in the audit log, the AI check gets no IIN, phone or name and never changes a status); what a share link shows (the student's name, only the chosen awards with event, place, type, document number and status, the organization and the link expiry; never IIN or phone; 30 days by default, up to 365, the PDF link 365 days; the student can revoke it at any time; the public organization page shows name, type, contact and events, no BIN, email or student data); what the browser keeps (the `httpOnly` session cookie and the chosen language). The texts live in `privacy` of `src/i18n/ru.ts` and `src/i18n/kk.ts` and must be changed together with the behavior they describe.
- After a successful login the client loads `GET /api/auth/me` and opens a page by `role`: `student` → `/me`, `organization` → `/org`, `admin` → `/admin`. When `/login` was opened by the protected-route guard, it returns to that page (`state.from`) only if the path is on the same site, is not `/login` and the role may open it (`/me` is for students only, `/org` for organizations only, `/admin` for admins only); otherwise it opens the role's page. A user who is already signed in and opens `/login` is redirected the same way. If `/auth/me` fails after a successful login, the client calls `POST /api/auth/logout` to close the session, stays on `/login` and shows "could not load profile data, sign in again" (client code `PROFILE_LOAD_FAILED`).
- Error texts are chosen by `error.code` from the dictionary of the current language (`src/i18n/ru.ts`, `src/i18n/kk.ts`); the server `message` is never shown. Submit buttons are disabled while a request runs.
- Interface language (FR-20). Every page has the "ҚАЗ / РУС" switch in the header and the same switch in the footer (one store, so both always show the same language): a group labelled "interface language" with two buttons (`aria-pressed`, at least 44 px). On phones the logo and the switch share the first row and the navigation takes the second; from 640 px everything is one row. The default language is Russian. The choice is kept in the client store (`src/stores/languageStore.ts`) and in `localStorage` (`eduportfolio.language`); when storage is not available or holds another value, the interface is Russian and the switch still works until the page is reloaded. Switching sets `<html lang>` to `kk` or `ru`. All texts come from `src/i18n/ru.ts` and `src/i18n/kk.ts`; the type of `kk` is derived from `ru`, so a missing or extra key fails `npm run typecheck`. Components read texts with `useT()` (re-renders on a language change); helpers and event handlers outside React render use `getT()` (the current language, no subscription). A new text is added to both dictionaries. Dates are formatted with `ru-RU` or `kk-KZ` in UTC (both give DD.MM.YYYY). Student registration sends the current language as `locale`. User data is never translated: event titles, free-text subjects, names and organization names are shown as entered. Known limitation: a validation or server error already shown in a form stays in the previous language until the form is sent or checked again.
- Responsive layout (NFR-2), as built with Tailwind breakpoints `sm` (640 px) and `lg` (1024 px); there is no separate `md` (768 px) layout, so 768 px uses the `sm` layout. Page content is at most 1024 px wide with 16 px side padding. Home: the hero is one column with the picture under the text, and from 1024 px the picture stands to the right of the text; the "for whom" and "how it works" cards are one column, three from 640 px; "verified organizations" cards are one / two (640 px) / three (1024 px) columns, long names break; the FAQ is one column at every width. `/me`: the details of an award card are one column, two from 640 px. `/org`: issued award cards one / two (640 px) / three (1024 px) columns; "Events" and "Issue an award" side by side from 1024 px; two-field rows of the forms side by side from 640 px. `/admin`: organization cards are one column; on phones the status and the full-width action buttons go under the name, from 640 px they stand to the right of it; the summary is 2 × 2 on phones and four in a row from 640 px. Header: see "Interface language". Text inputs and selects (`FormField`, `SelectField`) are at least 44 px high, submit buttons about 48 px.
- "Log out" in the header is disabled while the request runs. If `POST /api/auth/logout` fails, the user stays on the current page, stays signed in and sees the error text under the header; the client opens `/` only after a successful logout.

## 11. API overview (REST)

The server serves every path below under the global prefix **`/api`** (for example `GET /api/health`, `POST /api/auth/login`); the table omits it.

Status: `done` = implemented and tested; `planned` = specified, not in the code yet.

| Method | Path | Description | Success | Main errors | Status |
|---|---|---|---|---|---|
| GET | `/health` | API and database status | 200 | 503 | done |
| POST | `/auth/register/student` | Start student registration, send SMS; under 18 the body also needs `guardianFullName`, `guardianRelation`, `guardianConsent: true`; returns `{ otpId }` | 202 | 422, 429 | done |
| POST | `/auth/verify-otp` | Confirm code, finish registration; returns `{ studentId, guardianConsentRequired }` and sets the session cookie | 201 | 400, 409, 410, 422, 423 | done |
| POST | `/auth/resend-otp` | Send a new code; returns a new `{ otpId }` | 202 | 422, 429 | done |
| POST | `/auth/login` | Log in: student `{ phone, password }`, staff `{ login, password }`; returns `{ userId, role }` and sets the session cookie | 200 | 401, 422, 429 | done |
| POST | `/auth/logout` | Clear the session cookie (works with or without a session) | 204 | — | done |
| GET | `/auth/me` | Current user: `{ userId, role, locale, studentId, organization, fullName }`; `fullName` is the student's full name (`students.full_name`), `null` for organization staff and admins; no IIN, phone or hashes | 200 | 401 | done |
| POST | `/organizations` | Submit organization request with its first staff account (public); returns `{ id, status: 'pending' }` | 201 | 409, 422, 429 | done |
| GET | `/organizations` | Verified organizations by name (public, FE-28); returns `PublicOrganizationsResponse` | 200 | 429 | done |
| GET | `/organizations/:id` | Public page data of a verified organization with its 50 newest events (public, FE-28); returns `PublicOrganization` | 200 | 404, 422, 429 | done |
| GET | `/admin/organizations` | All organizations (role `admin` only); returns `{ organizations: AdminOrganization[] }` | 200 | 401, 403 | done |
| PATCH | `/admin/organizations/:id` | Change organization status: verify, reject, suspend, reinstate (§9.2); returns `AdminOrganization` | 200 | 401, 403, 404, 409, 422 | done |
| POST | `/events` | Create event; returns `OrganizationEvent` | 201 | 401, 403, 422 | done |
| GET | `/events` | Own events; returns `{ events: OrganizationEvent[] }` | 200 | 401, 403 | done |
| POST | `/events/:id/awards` | Add award; returns `OrganizationAward` | 201 | 401, 403, 404, 409, 422 | done |
| GET | `/announcements` | Public list of upcoming announced competitions (no session); returns `{ announcements: EventAnnouncement[] }` | 200 | 429 | done |
| GET | `/awards` | Own awards; returns `{ awards: OrganizationAward[] }` | 200 | 401, 403 | done |
| PATCH | `/awards/:id` | Edit place, document number or event title of own award (UC-4 A1); returns `OrganizationAward` | 200 | 401, 403, 404, 409, 422 | done |
| POST | `/change-requests` | Request a global change of own award: `revoke` or `change_iin` (UC-4); returns `OrganizationChangeRequest` | 201 | 401, 403, 404, 409, 422 | done |
| GET | `/change-requests` | Change requests for own awards; returns `{ changeRequests: OrganizationChangeRequest[] }` | 200 | 401, 403 | done |
| GET | `/admin/change-requests` | All change requests (role `admin` only), `pending` first; returns `{ changeRequests: AdminChangeRequest[] }` | 200 | 401, 403 | done |
| PATCH | `/admin/change-requests/:id` | Approve or reject a `pending` request (UC-4 steps 3–4, A3); returns `AdminChangeRequest` | 200 | 401, 403, 404, 409, 422 | done |
| GET | `/admin/ai-flags` | All AI flags (role `admin` only), `open` first; returns `{ flags: AdminAiFlag[] }` | 200 | 401, 403 | done |
| PATCH | `/admin/ai-flags/:id` | Confirm or dismiss an `open` flag (UC-5 step 4); the award is not changed; returns `AdminAiFlag` | 200 | 401, 403, 404, 409, 422 | done |
| GET | `/facts` | All active facts in rotation order and the index of the fact of the week (public, BE-34); returns `PublicFactsResponse` | 200 | 429 | done |
| GET | `/facts/current` | Fact of the current ISO week for the home page (public, BE-34); returns `PublicFact`, or 204 with no body when there is no active fact | 200, 204 | 429 | done |
| GET | `/admin/facts` | All facts (role `admin` only), newest first; returns `{ facts: AdminFact[] }` | 200 | 401, 403 | done |
| POST | `/admin/facts` | Add a fact (BE-34); returns `AdminFact` | 201 | 401, 403, 422 | done |
| PATCH | `/admin/facts/:id` | Change fields of a fact, including `active` (on/off); returns `AdminFact` | 200 | 401, 403, 404, 422 | done |
| DELETE | `/admin/facts/:id` | Delete a fact for good (role `admin` only); audit entry with every field first | 204 | 401, 403, 404, 422 | done |
| GET | `/me/awards` | Student's own awards (role `student` only); returns `{ awards: StudentAward[] }`, see below | 200 | 401, 403 | done |
| GET | `/me/awards/:id/certificate.pdf` | Confirmation PDF of one own award with a QR share link (role `student`, BE-33); `?lang=ru` (default) or `kk` | 200 | 401, 403, 404, 409, 422, 429 | done |
| POST | `/me/share-links` | Create link (role `student`); returns `ShareLinkCreatedResponse` with the token inside `url`, once | 201 | 401, 403, 422 | done |
| GET | `/me/share-links` | Own links without tokens; returns `{ links: StudentShareLink[] }` | 200 | 401, 403 | done |
| DELETE | `/me/share-links/:id` | Revoke link (the row stays, `revoked_at` is set) | 204 | 401, 403, 404, 422 | done |
| GET | `/v/:token` | Public verification data (no session, strict rate limit); returns `VerificationResponse` | 200 | 404, 410, 422, 429 | done |

**Student awards (FR-12).** `GET /me/awards` uses `SessionGuard` + `RolesGuard` with `@Roles('student')`: no session gives 401 `UNAUTHORIZED`, an organization or admin gets 403 `FORBIDDEN`. The answer is `{ awards: [...] }` with every award of the signed-in student, `active`, `corrected` and `revoked`. Each item has `id`, `type` (`diploma` / `certificate`), `place` (or `null`), `documentNumber`, `status`, `revokeReason`, `event { title, subject, date (YYYY-MM-DD), level }` and `organization { id, name, status }` (`id` is the target of the link to the public organization page, FE-28). `revokeReason` is the reason of the latest approved `revoke` change request; it is `null` for awards that are not revoked or have no such request. Order: event date, newest first; awards of the same date by creation time, newest first. The answer never contains IIN, phone, full name, the student id, hashes or encrypted fields.

**Award confirmation PDF (BE-33; UC-3, FR-16).** `GET /me/awards/:id/certificate.pdf` is on the same controller as `GET /me/awards` (`SessionGuard` + `RolesGuard`, `@Roles('student')`: 401 `UNAUTHORIZED` without a session, 403 `FORBIDDEN` for an organization or admin) and has the strict rate limit (`RATE_LIMIT_STRICT`, 10 requests per minute per IP), because every call makes a share link and renders a PDF.
- `:id` must be a UUID and `lang` (query) `ru` or `kk`, default `ru`; otherwise 422 `VALIDATION_ERROR`.
- Checks in this order: the award must belong to the signed-in student, otherwise 404 `NOT_FOUND` (the same answer for an unknown and for another student's award); a `revoked` award gives 409 `AWARD_REVOKED`. Then the server creates an ordinary share link to this one award for 365 days through the same code as `POST /me/share-links`: the guardian rule applies (403 `GUARDIAN_CONSENT_REQUIRED`, no link and no audit entry, FR-11), only the token hash is stored, the audit entry is `share_link` / `create`, and the link is listed in `GET /me/share-links` and can be revoked there. If the award is revoked between the check and the link, the answer is 422 `AWARDS_NOT_SHAREABLE`.
- The PDF is built in memory and sent at once; nothing about it is stored. Headers: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="EduPortfolio-<document number>.pdf"` (only `A-Z a-z 0-9 _ -` from the document number, other characters become `-`; `EduPortfolio-award.pdf` when nothing is left), `Cache-Control: no-store` (the PDF carries a fresh token).
- Content: one A4 landscape page in the project colors (`#14212B`, `#1B5E9E`, `#F5F6F3`) with the DejaVu Sans font (Cyrillic and Kazakh letters; `backend/assets/fonts/`, license next to it): the title "EduPortfolio KZ · Award confirmation", the student's full name in large type, type and place, event title, subject, level, event date, organization, document number, status ("valid", or "corrected" for `corrected`), the PDF issue date (day in Asia/Almaty), a QR code of the link and the link as text (clickable), and the line "This is a confirmation from the registry; the original was issued by the organization". Texts are in `backend/src/awards/certificate/certificate-texts.ts` (ru and kk); user data is not translated. The PDF never contains IIN, phone, the student id or award ids.

| Status | Code | When |
|---|---|---|
| 403 | `GUARDIAN_CONSENT_REQUIRED` | A student under 18 whose `guardian_consent_at` is empty (FR-11) |
| 404 | `NOT_FOUND` | Unknown award or another student's award |
| 409 | `AWARD_REVOKED` | The award is `revoked` |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID, `lang` is not `ru` or `kk` |
| 422 | `AWARDS_NOT_SHAREABLE` | The award was revoked while the PDF was being made |
| 429 | `TOO_MANY_REQUESTS` | More than `RATE_LIMIT_STRICT` requests per minute from one IP |

**Share links and public verification (UC-3, FR-13 – FR-17; BE-12).** `/me/share-links` uses `SessionGuard` + `RolesGuard` with `@Roles('student')`: no session gives 401 `UNAUTHORIZED`, an organization or admin gets 403 `FORBIDDEN`. `GET /v/:token` needs no session and has the strict rate limit (`RATE_LIMIT_STRICT`, 10 requests per minute per IP, NFR-7, UC-3 A4).
- `POST /me/share-links` body: `awardIds` (1–100 UUIDs, repeats are dropped) and `expiresInDays` (whole number 1–365, default 30). Every award must belong to the signed-in student and must not be `revoked`; otherwise 422 `AWARDS_NOT_SHAREABLE`, the same answer for an unknown, foreign or revoked award. Before that, and before anything is written, the server checks guardian consent (FR-11, BE-24): when `students.guardian_consent_at` is empty, it decrypts the IIN in memory only and counts the age with `isMinor` on its own clock; a student under 18 gets 403 `GUARDIAN_CONSENT_REQUIRED` and no link or audit entry is made. A student with consent is not checked further, so the IIN is not decrypted. The server makes a random token of 32 bytes (256 bits, 43 base64url characters) and stores only its SHA-256 hash (`share_links.token_hash`), plus one `share_link_awards` row per award. In the same transaction it writes an audit entry `entity = 'share_link'`, `action = 'create'`, `actor_id` = the student's user, `after { awardIds, expiresAt }`. The token and its hash are never in the audit log or the server log. 201 body: `ShareLinkCreatedResponse` = `{ id, url, expiresAt }`, where `url` = `APP_BASE_URL` + `/v/` + token. This is the only answer with the token: it cannot be shown again, and a new link is made instead (UC-3 A5).
- `GET /me/share-links` returns `{ links: StudentShareLink[] }`, newest first. `StudentShareLink` = `{ id, status, awardIds, createdAt, expiresAt, revokedAt }` (ISO 8601 times). `status` is `revoked` when `revokedAt` is set, `expired` when `expiresAt` has passed, otherwise `active` (§9.4). No token, hash or url.
- `DELETE /me/share-links/:id` revokes the link: `revoked_at` is set (`UPDATE ... WHERE revoked_at IS NULL`) and an audit entry `share_link` / `revoke` is written with `before { revokedAt: null }`, `after { revokedAt }`. The row is never deleted. An already revoked or expired link gives 204 too, without a change or an audit entry. An unknown link or another student's link gives 404 `NOT_FOUND`; an `:id` that is not a UUID gives 422.
- `GET /v/:token`: the token is hashed with SHA-256 and looked up by `token_hash`. An unknown token gives 404 `NOT_FOUND` with no hints (UC-3 A2). A revoked link or one whose `expires_at` has passed gives 410 `SHARE_LINK_GONE`, the same code for both, from the next request on (FR-15, UC-3 A1). A token longer than 128 characters gives 422. 200 body `VerificationResponse` = `{ studentName, expiresAt, awards: VerificationAward[] }`. `VerificationAward` = `{ type, place, documentNumber, status, event { title, subject, date (YYYY-MM-DD), level }, organization { name, status } }`, newest event first. An award revoked after the link was made is still listed, with `status: 'revoked'` (UC-3 A3). Only awards that still belong to the link's student are listed. The answer never contains IIN, phone, the student id, award ids, hashes or the token (FR-17).
- Types: `backend/src/share-links/share-links.types.ts`. `APP_BASE_URL` (in `backend/.env`) must be an http(s) URL; when it is empty the server uses `http://localhost:5173` in development and refuses to start in production.

| Status | Code | When |
|---|---|---|
| 403 | `GUARDIAN_CONSENT_REQUIRED` | `POST /me/share-links` by a student under 18 whose `guardian_consent_at` is empty (FR-11) |
| 404 | `NOT_FOUND` | Unknown token; unknown link or another student's link in `DELETE /me/share-links/:id` |
| 410 | `SHARE_LINK_GONE` | The link is revoked or expired |
| 422 | `AWARDS_NOT_SHAREABLE` | An award in `awardIds` is unknown, belongs to someone else or is `revoked` |
| 422 | `VALIDATION_ERROR` | Empty or too long `awardIds`, an id that is not a UUID, `expiresInDays` outside 1–365, a token longer than 128 characters |
| 429 | `TOO_MANY_REQUESTS` | More than `RATE_LIMIT_STRICT` requests per minute from one IP to `GET /v/:token` |

**Share links in the client (FE-10, FE-11).** API client `src/api/shareLinks.ts`, store `src/stores/shareLinksStore.ts` (the list of own links only).
- `/me` has a block "share awards" under the award list. It is shown only when the awards are loaded and there is at least one (UC-3 precondition); on 403 or a load error it is not shown and `GET /me/share-links` is not sent. The form lists every own award as a checkbox ("type · place — event, date"); a `revoked` award is disabled with the note "revoked, cannot be shared". Term in days: whole number 1–365, default 30. With no award chosen or a wrong term the form shows the error under the group or field, focuses it and sends nothing. "Create link" is disabled while the request runs and a second submit is ignored. 422 `AWARDS_NOT_SHAREABLE` is shown as text asking to reload the page and choose again; 403 `GUARDIAN_CONSENT_REQUIRED` (from `POST /me/share-links`, BE-24) as "sharing awards needs the consent of a parent or guardian"; the server `message` is never shown.
- After 201 the block shows the url (read-only field), "Copy" (`navigator.clipboard`; on failure: "select the link and copy it by hand"), "valid until" and a QR code built in the browser with the `qrcode` package (`toDataURL`, 240 px PNG data URL; if it fails, a text says so and the link stays). Under the QR code is the link "Download QR" (`<a download>`, at least 44 px high) whose `href` is that same data URL; the file name is always `eduportfolio-qr.png`, with no token and no student data. The link is shown only while the QR code is built: not while it is being built and not when building failed (FE-29). The text "the link is shown once" is always visible. The url lives only in the component state, never in a store or storage; "Done" hides it for good (UC-3 A5). The list is loaded again after a create and after a revoke.
- "My links": loading, error with "retry", empty text, or one card per link: "link from DD.MM.YYYY", status (active / expired / revoked), "valid until" (or "revoked DD.MM.YYYY"), number of awards. "Revoke" (`DELETE`, no confirmation) is shown only for an `active` link and is disabled while a revoke runs; a 404 shows the error and loads the list again.
- `/v/:token` (public, no session) calls `GET /api/v/:token` and shows the student name, "the link is valid until", and per award: type and place, organization, event title, subject, date, level, document number and status. A `revoked` award has a red border, a red "revoked" mark and a note that the organization revoked it (UC-3 A3). Errors: 404 and 422 → neutral "link not found" (UC-3 A2), 410 → "the link is no longer valid" (A1), 429 → "too many requests, try later" (A4), anything else → the general error text. The page shows no IIN, phone or id, and no token on the screen.
- Printing `/v/:token` (FE-29). After a successful load (not while loading and not on any error) the page has a "Print" button (at least 44 px high) that calls `window.print()` once. The printed sheet hides the header, the footer (with both language switchers) and the button, and keeps the title, the student name, "the link is valid until" and every award. Award cards do not break across pages (`break-inside: avoid`). For black-and-white print the status mark loses its colored background and is printed as black text in a frame (valid / corrected / revoked), and the page background is white. At the bottom of the sheet, shown only in print, is "Checked in EduPortfolio KZ", the address of the page (`window.location.href`, so the token is on the paper on purpose: the reader can check the sheet again) and the print date (DD.MM.YYYY, local time, refreshed on `beforeprint` so Ctrl+P gets it too). Styles: Tailwind `print:` variants and one `@media print` rule in `src/index.css`.

**Public announcements (BE-32).** `GET /announcements` needs no session and has the default rate limit (`RATE_LIMIT_DEFAULT`, 60 requests per minute per IP, NFR-7). It lists the events for which all three hold, checked in one database query on every request: `showInAnnouncements` is `true`; the event date is strictly after today's calendar date in Kazakhstan (`Asia/Almaty`, taken from the server clock), so an event of today is no longer listed; the organization is `verified` now, so an event of an organization that is later suspended or rejected disappears from the next answer. The registration deadline does not affect the choice. Order: event date, nearest first; events of the same date by creation time, then id. There is no limit and no pagination. 200 body: `{ announcements: EventAnnouncement[] }`, `EventAnnouncement` = `{ id, title, date, level, subject, description, registrationUrl, registrationDeadline, organization { name } }` with dates as `YYYY-MM-DD` and `null` for absent optional values. No organization id, status, creation time or award data. Types: `backend/src/organization-awards/organization-awards.types.ts`.

**Organization registration (FR-1; BE-21).** `POST /organizations` is public (no session) and has the strict rate limit (`RATE_LIMIT_STRICT`, 10 requests per minute per IP, NFR-7): every request creates an account and costs an argon2 hash.
- Body: `name` (trimmed, 1–255), `bin` (exactly 12 digits, `^\d{12}$`, no check digit; the same rule as the database CHECK `organizations_bin_format`), `type` (`school` / `university` / `organizer` / `other`), `contact` (trimmed, 1–255), `email` (trimmed, lower-cased, valid email, at most 255), `password` (8–128). `contact` is the business contact of the organization (person, position, website, address), not a phone number: it is stored in plain text, so a value with more than 9 digits is refused (422). Unknown fields are dropped.
- In one transaction the server creates the organization with status `pending` and a user with `role = organization`, `organization_id` of the new organization, `login` = the lower-cased email and an argon2 password hash. A conflict in either insert rolls both back. Two audit entries are written in the same transaction, both with `actor_id` = the new user: `entity = 'organization'`, `action = 'create'`, `after { name, bin, type, status: 'pending' }`, and `entity = 'user'`, `action = 'create'`, `after { role: 'organization', organizationId }`. The audit log never contains the password, its hash, the email or the contact.
- 201 body: `OrganizationRegisteredResponse` = `{ id, status: 'pending' }` (organization id). No session cookie is set: the staff member signs in with `POST /auth/login` (`{ login: email, password }`). Until an admin verifies the organization, `/auth/me` shows `status: 'pending'` and `/events`, `/awards` answer 403 `ORGANIZATION_NOT_VERIFIED`.

| Status | Code | When |
|---|---|---|
| 409 | `ORGANIZATION_BIN_EXISTS` | An organization with this BIN already exists; the message does not repeat the BIN |
| 409 | `LOGIN_EXISTS` | The email is already used by a staff or admin account (compared lower-cased); the message does not repeat the email |
| 422 | `VALIDATION_ERROR` | Wrong BIN format, unknown type, invalid email, password shorter than 8 or empty, empty name or contact, contact with a phone number |
| 429 | `TOO_MANY_REQUESTS` | More than `RATE_LIMIT_STRICT` requests per minute from one IP |

**Public organizations (FE-28).** `GET /organizations` and `GET /organizations/:id` need no session and have the default rate limit (`RATE_LIMIT_DEFAULT`, 60 requests per minute per IP, NFR-7). Only `verified` organizations are shown: a `pending`, `rejected` or `suspended` organization is not listed and its page answers 404, the same as an unknown id.
- `GET /organizations` returns `PublicOrganizationsResponse` = `{ organizations: PublicOrganizationListItem[] }`, `PublicOrganizationListItem` = `{ id, name, type }`, sorted by name (database collation), then by id. No query parameters and no pagination. Used by the home page block "Verified organizations" (FE-27).
- `GET /organizations/:id`: `:id` must be a UUID, otherwise 422 `VALIDATION_ERROR`. 200 body `PublicOrganization` = `{ id, name, type, contact, createdAt (ISO 8601), events: PublicOrganizationEvent[] }`, `PublicOrganizationEvent` = `{ title, subject, date (YYYY-MM-DD), level }`. Events: at most 50, event date newest first, then the newest record. `type` is one of `school` / `university` / `organizer` / `other`; a stored value outside this list is shown as `other`.
- The answers never contain the BIN, the status, staff accounts or their emails, event ids, awards or any student data. `contact` is the business contact entered at registration (FR-1) and is shown as it is.
- Code: `OrganizationsController` → `OrganizationsService` (`getPublic`, `listPublic`) → `OrganizationsRepository` (`findVerifiedById`, `findVerified`, explicit `select`). Types: `backend/src/organizations/organizations.types.ts`.

| Status | Code | When |
|---|---|---|
| 404 | `NOT_FOUND` | Unknown organization, or one that is not `verified` |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID |
| 429 | `TOO_MANY_REQUESTS` | More than `RATE_LIMIT_DEFAULT` requests per minute from one IP |

**Public organization page in the client (FE-28).** `/organizations/:id` (public, no session) calls `GET /api/organizations/:id` through `getPublicOrganization` in `src/api/organizations.ts`. It shows a round avatar with the initials (the first letters of the first two words of the name that have a letter or digit, `initialsOf` in `src/ui/format.ts`; hidden from screen readers), the name as the page heading, the type (the names of the registration form) and the contact, then "Events": per event the title, subject, level and date (DD.MM.YYYY), or "no events yet". States: loading (heading "Organization"); 404 and 422 → "organization not found" without a retry; any other error → the text of `error.code` with a "Retry" button that sends the request again; the server `message` is never shown. Layout from 360 px: avatar and details wrap, long names and contacts break; event details are one column, three from 640 px. Texts: `publicOrganization` and `pages.publicOrganization` in `src/i18n/ru.ts` and `kk.ts`. The event description and registration link of BE-32 are not shown yet.

**Admin organizations (FR-2; BE-09, BE-22).** `/admin/organizations` uses `SessionGuard` + `RolesGuard` with `@Roles('admin')`: no session gives 401 `UNAUTHORIZED`, a student or organization gets 403 `FORBIDDEN`. Both routes have the default rate limit (`RATE_LIMIT_DEFAULT`, 60 requests per minute per IP and per endpoint, NFR-7).
- `AdminOrganization` is `{ id, name, status, createdAt (ISO 8601) }`; BIN, type and contact are not returned. `GET /admin/organizations` lists every organization: `pending` first (statuses in the order `pending`, `verified`, `rejected`, `suspended`), inside one status newest first. No query parameters and no pagination.
- `PATCH /admin/organizations/:id` body `{ "status": "<new status>" }`. `:id` must be a UUID and `status` one of `pending` / `verified` / `rejected` / `suspended` (otherwise 422). Allowed transitions (§9.2): `pending` → `verified` (verify), `pending` → `rejected` (reject), `verified` → `suspended` (suspend), `suspended` → `verified` (reinstate). Any other transition, including one to the same status or any change of a `rejected` organization, gives 409. The status is changed with a conditional update (`WHERE status = <status read before>`), so of two parallel requests one gets 409. In the same transaction an audit entry is written: `entity = 'organization'`, `action = 'status_change'`, `actor_id` = the admin, `before { status: <old> }`, `after { status: <new> }`; it has no BIN, contact or email.
- A `rejected` or `suspended` organization can still sign in and sees its status in `GET /auth/me`, but `/events` and `/awards` answer 403 `ORGANIZATION_NOT_VERIFIED`, because the status is checked on every request (an open session is affected at once). After reinstatement it works again.
- The seed (`npx prisma db seed`) creates the demo organization "Demo Pending School" (BIN `260140000002`) with status `pending` and no staff account. A second run leaves an existing row as it is, so an organization already verified on a demo stays `verified`.

| Status | Code | When |
|---|---|---|
| 404 | `NOT_FOUND` | Unknown organization id |
| 409 | `ORGANIZATION_STATUS_CONFLICT` | Transition not in §9.2 (including the same status), or the status was changed by a parallel request |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID, or `status` is missing or unknown |

**Admin AI flags (UC-5 step 4, FR-23; BE-28, FE-24).** `/admin/ai-flags` uses `SessionGuard` + `RolesGuard` with `@Roles('admin')`: no session gives 401 `UNAUTHORIZED`, a student or organization gets 403 `FORBIDDEN`. Both routes have the default rate limit (`RATE_LIMIT_DEFAULT`, 60 requests per minute per IP and per endpoint, NFR-7).
- `AdminAiFlag` = `{ id, score (0–1, number), reasons, model (or null), status, createdAt (ISO 8601), award { documentNumber, type, place, status, event { title, date (YYYY-MM-DD), level }, organization { name } } }`. `reasons` is a list of `{ source: 'rule', code }` (`FUTURE_EVENT_DATE`, `DUPLICATE_DOCUMENT_NUMBER`, `MANY_AWARDS_FOR_EVENT`) and `{ source: 'llm', code: 'LLM_ASSESSMENT', details: string[] }` (model text, never translated). The server checks every stored item with Zod and drops an item of unknown shape. The answer never contains IIN, phone, full name, the student id or the award id. The award is read with an explicit `select` that has no student fields.
- `GET /admin/ai-flags` lists every flag: `open` first (statuses in the order `open`, `confirmed`, `dismissed`), inside one status newest first. No query parameters and no pagination.
- `PATCH /admin/ai-flags/:id` body `{ "status": "confirmed" | "dismissed" }`. `:id` must be a UUID, and `open` or any other value gives 422. Only an `open` flag can change; a flag that is already `confirmed` or `dismissed` gives 409 `AI_FLAG_STATUS_CONFLICT`. The change is a conditional update (`WHERE status = 'open'`), so of two parallel requests one gets 409. It sets `reviewed_by` = the admin, and in the same transaction writes an audit entry `entity = 'ai_flag'`, `action = 'status_change'`, `actor_id` = the admin, `before { status: 'open' }`, `after { status }`. 200 body: `AdminAiFlag`.
- The award status is **not** changed by either decision (FR-23). Revoking or correcting the award after a confirmed flag is a separate human action (UC-5 step 5: a change request of the organization, see "Change requests" below).
- Types: `backend/src/admin/admin-ai-flags.types.ts`.

| Status | Code | When |
|---|---|---|
| 404 | `NOT_FOUND` | Unknown flag id |
| 409 | `AI_FLAG_STATUS_CONFLICT` | The flag is not `open` (already reviewed), or a parallel request reviewed it first |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID, or `status` is missing, `open` or unknown |

**AI flags in the client (FE-24).** API client `src/api/adminAiFlags.ts`, store `src/stores/adminAiFlagsStore.ts`, block `AdminAiFlagsContainer` in the "AI flags" tab of `/admin` (`?tab=ai-flags`). The block has the heading "AI flags" and a note that the award status does not change, then shows loading, an error with "retry", an empty text, or one card per flag. Each card shows the event title, the flag date, the score (two decimals), the flag status (open / confirmed / dismissed), the reasons as kk/ru text by code (model `details` as plain text under "the model finds the award implausible"), the model name or "rule checks only", and the award: type and place, document number, award status, organization, event date and level. "Confirm" and "Dismiss" are shown only on an `open` flag. While one decision runs, every action button is disabled and a second click is ignored. After 200 the card is updated and a notice names the document number. On 409 `AI_FLAG_STATUS_CONFLICT` or 404 the error text is shown and the list is loaded again. The server `message` is never shown.

**Fact of the week (BE-34).** An educational fact in Russian and Kazakh with a source, shown on the home page. Facts hold no personal data.
- Table `facts`: `text_ru`, `text_kk` (1–500 characters each), `source_name` (1–100), `source_url` (https only), `theme` (`history`, `science`, `world`, `kazakhstan`, `school`, `university`, `books`), `active` (default `true`), `created_at`. The database repeats the checks (CHECK on lengths after trimming and `source_url LIKE 'https://%'`). The admin can turn a fact off (it stays in the table) or delete it for good (only the audit entry keeps a copy). Facts are not awards: hard rule 4 (never delete) is about awards.
- **Which fact is shown.** All `active` facts are sorted by `created_at`, then `id`; the index is the ISO 8601 week number of the current date (UTC, 1–53) mod the number of active facts. The fact is the same from Monday 00:00 UTC to Sunday 23:59 UTC, and the next week shows the next fact in the list. Adding, turning on or off a fact changes the count, so it can change the fact of the current week at once. The current date comes from an injectable clock (`FACTS_CLOCK`), so tests fix it.
- `GET /facts/current` is public (no session) with the default rate limit (`RATE_LIMIT_DEFAULT`, 60 requests per minute per IP and per endpoint, NFR-7). 200 body: `PublicFact` = `{ textRu, textKk, sourceName, sourceUrl, theme }`, without `id`, `active` or dates. **No active fact: 204 No Content with an empty body** (chosen over `200 null`: the client's `request()` already maps 204 to `undefined`, and "nothing to show" is not an error).
- `GET /facts` is public with the same default rate limit. 200 body: `PublicFactsResponse` = `{ facts: PublicFact[], currentIndex }`: every active fact in the same rotation order (`created_at`, then `id`) and `currentIndex` = ISO week mod count, so `facts[currentIndex]` is the fact `GET /facts/current` returns. Items carry no `id` or dates (the client keys them by position). No active fact: `200 { facts: [], currentIndex: 0 }`. No pagination: the whole active list is sent.
- `/admin/facts` uses `SessionGuard` + `RolesGuard` with `@Roles('admin')`: no session gives 401 `UNAUTHORIZED`, a student or organization gets 403 `FORBIDDEN`. Default rate limit. `AdminFact` = `PublicFact` + `{ id, active, createdAt (ISO 8601) }`.
  - `GET /admin/facts` lists every fact, active or not, newest first. No pagination.
  - `POST /admin/facts` body `{ textRu, textKk, sourceName, sourceUrl, theme, active? }`; texts are trimmed; `active` defaults to `true`. 201 body: `AdminFact`. Audit entry `entity = 'fact'`, `action = 'create'`, `after` = the saved fields, in the same transaction.
  - `PATCH /admin/facts/:id` body: any of the same fields, at least one. 200 body: `AdminFact`. Only fields whose value changes are written; the audit entry `action = 'update'` has `before` and `after` with those fields only. A body that changes nothing writes nothing and returns the fact.
  - `DELETE /admin/facts/:id`: 204 with no body. In one transaction: the audit entry `entity = 'fact'`, `action = 'delete'`, `before` = every field of the fact (`id`, `textRu`, `textKk`, `sourceName`, `sourceUrl`, `theme`, `active`, `createdAt`), `after` empty; then the row is deleted. Unknown id (or a fact another request deleted meanwhile): 404 `NOT_FOUND` and no audit entry.
- `sourceUrl` must be an absolute URL with the `https:` scheme (up to 2048 characters); `http:`, `ftp:`, `javascript:` and anything that is not a URL give 422.
- Types: `backend/src/facts/facts.types.ts`. Seed: `npx prisma db seed` adds 7 facts (one per line of the BE-34 list), found again by `text_ru`, so a second run adds nothing.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | `/admin/facts` without a session |
| 403 | `FORBIDDEN` | `/admin/facts` by a student or organization |
| 404 | `NOT_FOUND` | `PATCH` or `DELETE` with an unknown fact id |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID; a field is missing (POST), empty, too long or of an unknown theme; `sourceUrl` is not https; an empty PATCH body |

**Fact of the week in the client (BE-34).** API client `src/api/facts.ts`.
- Home page: block `FactOfWeek` (`src/ui/containers/FactOfWeek.tsx`) at the end of `/`. Heading "Did you know?" (kk/ru), the text in the current interface language, "Source: <name>" as a link that opens in a new tab (`target="_blank"`, `rel="noopener noreferrer"`), and a theme card: a gradient from `primary` to `primary-dark` with a `lucide-react` icon by theme (history `ScrollText`, science `FlaskConical`, world `Globe`, kazakhstan `MapPin`, school `School`, university `GraduationCap`, books `BookOpen`) and the theme name. No photos. The block loads `GET /facts` and starts with the fact at `currentIndex`. With two or more facts it shows "←" and "→" buttons (`aria-label` "Previous fact"/"Next fact", kk/ru) and a counter "2 of 7" (`aria-live="polite"`); the buttons go round in a circle, and the ← and → keys do the same while focus is inside the block. All facts are rendered in one grid cell, only the current one visible (the others `invisible`, `aria-hidden`, `inert`), so the block is as tall as the longest fact and does not jump; the switch fades (`transition-opacity`, off with `prefers-reduced-motion`). One fact: no arrows and no counter. While loading, with an empty list and on any error the block is not shown at all.
- `/admin`: block "Facts" (`AdminFactsContainer`, store `src/stores/adminFactsStore.ts`) in the "Facts" tab (`?tab=facts`). It shows loading, an error with "retry", an empty text, or a compact list: one line per fact with the theme badge, the first 80 characters of the Russian text (with "…" if longer), the status (shown/off) and the buttons "Details", "Edit", "Turn off"/"Turn on", "Delete"; the buttons wrap on narrow screens (360 px). "Details" (`aria-expanded`) or a click on the line outside a button opens the full Russian and Kazakh texts, the source link and the date added. "Delete" turns the line's buttons into "Delete? Yes / Cancel" (focus on "Cancel", Escape cancels; no `window.confirm`); "Yes" sends `DELETE` once and the line disappears. "Edit" replaces the line with the edit form. "Add fact" opens a form: both texts, source name, source link, theme, and "show on the home page" (only when adding). The form checks the same rules as the server before sending (required fields, https link). While one request runs, every action button is disabled and a second click is ignored. After success a notice is shown; on 404 the list is loaded again. The server `message` is never shown.

**Organization events and awards (UC-2, FR-2 – FR-4, FR-21).** `/events`, `/events/:id/awards` and `/awards` use `SessionGuard` + `RolesGuard` with `@Roles('organization')`: no session gives 401, a student or admin gets 403 `FORBIDDEN`. Every request, reads included, also checks that the user's organization is `verified`; otherwise 403 `ORGANIZATION_NOT_VERIFIED`.
- `POST /events` body: `title` (1–255), `date` (`YYYY-MM-DD`), `level` (`school` / `district` / `regional` / `national` / `international`), `subject` (1–100), and the optional announcement fields (BE-32): `description` (1–2000 after trimming), `registrationUrl` (up to 2048; an absolute `https://` URL, prefix case-insensitive, that the URL parser accepts, with a non-empty host and no whitespace; the database has the same CHECK `events_registration_url_https`), `registrationDeadline` (`YYYY-MM-DD`) and `showInAnnouncements` (boolean, default `false`; the string `"false"` gives 422). A body with only the first four fields is valid as before. `OrganizationEvent` is `{ id, title, date, level, subject, description, registrationUrl, registrationDeadline, showInAnnouncements }`; events created without the announcement fields, including those created before BE-32, have `null`, `null`, `null`, `false`. `GET /events` lists the organization's events, newest date first. The `event` / `create` audit entry has `after { title, date, level, subject, hasDescription, hasRegistrationUrl, registrationDeadline, showInAnnouncements }`: the description and the link are free text that could hold contact data, and the audit log is append-only, so only whether they were filled in is recorded (NFR-5). A new event made by `PATCH /awards/:id` with a new `eventTitle` is never announced (`null` / `false`); the original event is not changed.
- `POST /events/:id/awards` body: `iin` (format and checksum as in UC-1), `fullName` (1–255), `phone` (Kazakhstan mobile), `type` (`diploma` / `certificate`), `place` (positive integer, `null` or absent), `documentNumber` (1–100). The system looks the student up by IIN hash. With no record it creates an `unclaimed` one (IIN and phone encrypted, plus HMAC hashes) that the student claims at registration (UC-1). With a record whose normalized full name or phone differs, it answers 409. The award is saved as `active`, and audit entries (`event`, `student`, `award`, without IIN, phone or name) plus one `ai_jobs` row are written in the same transaction. `:id` must be a UUID (otherwise 422); an unknown event or another organization's event gives 404 `NOT_FOUND`.
- `OrganizationAward` is `{ id, type, place, documentNumber, status, participantName, event { id, title, date }, createdAt }`. `participantName` is the full name the organization entered. It never contains IIN, phone, the student id or hashes. `GET /awards` lists all of the organization's awards, newest first.
- UC-2 A5: the API and the `/org` page show no warning for a future event date yet. The award is saved and queued as usual, and the AI worker flags it with `FUTURE_EVENT_DATE` (§6.6).
- `PATCH /awards/:id` (UC-4 A1, FR-5, FR-21; BE-25) body: any of `place` (positive integer or `null`), `documentNumber` (1–100), `eventTitle` (1–255); at least one is required. Any other field (`iin`, `phone`, `fullName`, `type`, `status`, ...) gives 422, and so does an empty body or a `:id` that is not a UUID. An unknown award gives 404 `NOT_FOUND`, another organization's award 403 `FORBIDDEN` (UC-4 A2), a `revoked` award 409 `AWARD_REVOKED` (UC-4 A4), a document number of another award of the organization 409 `AWARD_EXISTS`. A new `eventTitle` creates a new event of the organization with that title and the old event's date, level and subject, and moves only this award to it; the old event and its other awards are not changed. On success the award becomes `corrected` (from `active` or `corrected`), and in the same transaction the system writes an audit entry `entity = 'award'`, `action = 'update'`, `actor_id` = the staff user, with `before` / `after` of the changed fields only (`place`, `documentNumber`, `eventId` + `eventTitle`, and `status` when it changes), never IIN, phone or name; plus `event` / `create` for a new event and one new `ai_jobs` row. If every sent value equals the current one, the award is returned unchanged with no audit entry and no AI job. The award row is locked (`SELECT ... FOR UPDATE`) for the whole transaction and updated only `WHERE status IN ('active', 'corrected')`, so parallel edits of one award run one after another and an edit never overwrites a revoke; two parallel edits of different awards to the same new number give one 200 and one 409 `AWARD_EXISTS` (UNIQUE index). 200 body: `OrganizationAward`. Awards are never deleted (FR-19).

| Status | Code | When |
|---|---|---|
| 403 | `ORGANIZATION_NOT_VERIFIED` | The organization's status is not `verified` (FR-2) |
| 403 | `FORBIDDEN` | `PATCH /awards/:id` for another organization's award (UC-4 A2) |
| 404 | `NOT_FOUND` | Unknown event, or an event of another organization; unknown award in `PATCH /awards/:id` |
| 409 | `AWARD_EXISTS` | The document number already exists in this organization (UC-2 A2), also when an edit sets it |
| 409 | `AWARD_REVOKED` | `PATCH /awards/:id` for a `revoked` award (UC-4 A4) |
| 409 | `PARTICIPANT_DATA_MISMATCH` | The IIN is known, but the full name or phone differs (UC-2 A4); one text for both cases |
| 422 | `VALIDATION_ERROR` | Invalid IIN, phone, date or a missing field (UC-2 A3); for `PATCH /awards/:id` an empty body, an unknown field or a wrong value |

**Change requests (UC-4, FR-6, §9.5; BE-26).** `/change-requests` uses `SessionGuard` + `RolesGuard` with `@Roles('organization')` and, like `/awards`, answers 403 `ORGANIZATION_NOT_VERIFIED` unless the organization is `verified`. `/admin/change-requests` uses `@Roles('admin')`. No session gives 401 `UNAUTHORIZED`, another role 403 `FORBIDDEN`. All four routes have the default rate limit (`RATE_LIMIT_DEFAULT`, NFR-7). Types: `backend/src/change-requests/change-requests.types.ts`.
- `POST /change-requests` body: `awardId` (UUID), `type` and `reason` (trimmed, 1–1000). `type: 'revoke'` takes nothing else. `type: 'change_iin'` needs `payload { iin, fullName, phone }` with the same rules as `POST /events/:id/awards` (IIN format and check digit, Kazakhstan mobile, name 1–255). Any other field, `type: 'merge_duplicates'` (not implemented) or an empty reason give 422. The award row is locked (`SELECT ... FOR UPDATE`). Then, in this order: unknown award 404 `NOT_FOUND`; another organization's award 403 `FORBIDDEN` (A2); a `revoked` award 409 `AWARD_REVOKED` (A4); a `pending` request for this award already exists 409 `CHANGE_REQUEST_PENDING` (also when a partial UNIQUE index catches a parallel request). For `change_iin`: the award's student already has this IIN (HMAC compared) 409 `SAME_IIN`; the IIN is known with another normalized name or phone 409 `PARTICIPANT_DATA_MISMATCH` (UC-2 A4). The request is saved as `pending`. The `change_iin` payload is stored only as `payload_encrypted` (JSON with AES-256-GCM, NFR-5); the `payload` JSON column stays empty. In the same transaction: audit `change_request` / `create`, `actor_id` = the staff user, `after { awardId, type, status: 'pending' }`. 201 body: `OrganizationChangeRequest` = `{ id, type, status, reason, reviewComment, createdAt, reviewedAt, award { id, documentNumber, status, event { title, date } } }`.
- `GET /change-requests` lists the requests for every award of the organization (filed by any of its staff), newest first.
- `GET /admin/change-requests` lists every request: `pending` first (then `approved`, `rejected`), inside one status newest first; no query parameters and no pagination. `AdminChangeRequest` = `{ id, type, status, reason, reviewComment, createdAt, reviewedAt, organization { name }, award { documentNumber, type, place, status, event { title, date, level } } }`.
- `PATCH /admin/change-requests/:id` body `{ decision: 'approve' | 'reject', comment? }`; `comment` is trimmed, 1–1000, and required for `reject` (A3); a missing comment, an unknown field or a `:id` that is not a UUID give 422. The request row is locked; an unknown id gives 404 `NOT_FOUND`, a request that is not `pending` 409 `CHANGE_REQUEST_STATUS_CONFLICT`. In one transaction:
  - `reject`: the award is not touched.
  - `approve` + `revoke`: the award (locked) goes from `active` / `corrected` to `revoked`; audit `award` / `status_change`, `before { status }`, `after { status: 'revoked', changeRequestId }`.
  - `approve` + `change_iin`: the payload is decrypted in memory, `SAME_IIN` and `PARTICIPANT_DATA_MISMATCH` are checked again (the request stays `pending` on 409). The student is found by IIN hash or created as `unclaimed` (IIN and phone encrypted, audit `student` / `create`), exactly as when an award is issued. The award moves to that student and becomes `corrected`; audit `award` / `update`, `before { studentId, status }`, `after { studentId, status: 'corrected', changeRequestId }`. The old student record is kept.
  - Then the request gets `approved` or `rejected`, `reviewed_by` = the admin, `reviewed_at` = now, `review_comment`, and `payload_encrypted` is cleared (conditional update `WHERE status = 'pending'`, so of two parallel decisions one gets 409). Audit `change_request` / `status_change`, `before { status: 'pending' }`, `after { status, reviewComment }`. 200 body: `AdminChangeRequest`.
- An approved `revoke` gives the student's `GET /me/awards` its `revokeReason` (the request's `reason`). No AI job is queued (§9.1). Awards are never deleted (FR-19).
- No answer, audit entry or log line contains IIN, phone, the participant's full name or the student id; for `change_iin` neither the organization nor the Admin gets the new IIN back, only the fact of the change. The Admin view has no award id.

| Status | Code | When |
|---|---|---|
| 403 | `FORBIDDEN` | `POST /change-requests` for another organization's award (UC-4 A2) |
| 403 | `ORGANIZATION_NOT_VERIFIED` | `/change-requests` by an organization that is not `verified` |
| 404 | `NOT_FOUND` | Unknown award in `POST /change-requests`; unknown request in `PATCH /admin/change-requests/:id` |
| 409 | `AWARD_REVOKED` | The award is `revoked` (UC-4 A4) |
| 409 | `CHANGE_REQUEST_PENDING` | The award already has a `pending` request |
| 409 | `CHANGE_REQUEST_STATUS_CONFLICT` | The request is not `pending`, or a parallel decision was first |
| 409 | `SAME_IIN` | `change_iin` to the IIN the award already has |
| 409 | `PARTICIPANT_DATA_MISMATCH` | `change_iin` to a known IIN with another name or phone (on submit and on approval) |
| 422 | `VALIDATION_ERROR` | Wrong body (missing or blank reason, `merge_duplicates`, bad IIN or phone, unknown field), `reject` without a comment, an id that is not a UUID |

Every error uses one body format: `{ "error": { "code": "...", "message": "..." } }`.

A global exception filter (`AllExceptionsFilter`) builds this body for every error. Request data is validated with Zod through `ZodValidationPipe`.

| Status | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed request, e.g. broken JSON |
| 401 | `UNAUTHORIZED` | Not signed in |
| 403 | `FORBIDDEN` | No access to the record |
| 404 | `NOT_FOUND` | Unknown route or record |
| 409 | `CONFLICT` | Duplicate record |
| 422 | `VALIDATION_ERROR` | Body, query or params fail the Zod schema; the message lists `field: problem` and never echoes input values |
| 429 | `TOO_MANY_REQUESTS` | Rate limit hit |
| 500 | `INTERNAL_ERROR` | Unexpected error; fixed message `Internal server error`, no details are sent to the client |

A feature may send its own, more specific code (for example `AWARD_EXISTS`) by passing `{ code, message }` to an `HttpException`. Other statuses use the standard name, for example `LOCKED` for 423.

**Format extension: `attemptsLeft`.** The `error` object may carry one optional field, `attemptsLeft` (integer), sent only by `POST /auth/verify-otp` on a wrong code: `{ "error": { "code": "OTP_INVALID", "message": "...", "attemptsLeft": 3 } }`. Clients must ignore it when absent. The filter copies it from an `HttpException` body `{ code, message, attemptsLeft }`.

Registration codes (UC-1):

| Status | Code | When |
|---|---|---|
| 400 | `OTP_INVALID` | Wrong SMS code; `attemptsLeft` says how many tries remain |
| 409 | `STUDENT_DATA_MISMATCH` | The IIN matches an organizer's record, but the name or phone does not (UC-1 A5a) |
| 422 | `VALIDATION_ERROR` | Register body fails the schema, including a student under 18 without `guardianFullName`, `guardianRelation` or `guardianConsent: true` (UC-1 A6); no SMS is sent |
| 410 | `OTP_EXPIRED` | Code expired, already used, replaced by a new one, or unknown `otpId` |
| 423 | `OTP_LOCKED` | 5 wrong attempts; a new code for this phone is refused for 15 minutes (429) |
| 429 | `TOO_MANY_REQUESTS` | Less than 60 s since the last code, 3 codes in the last hour, or the phone is locked |

An IIN or phone that already has an account gets the same 202 as a new one, with a random `otpId` and no SMS (UC-1 A2); `resend-otp` answers the same way for an unknown or used `otpId`. In development `SMS_PROVIDER=mock` sends nothing and writes only `otpId` and the code to the server console, never the phone; the app refuses to start with the mock when `NODE_ENV=production`, unless `SMS_MOCK_ALLOWED_IN_PRODUCTION=true` is set (exactly `true`). That flag exists only for the course demo on Render: the app starts, logs a warning, and codes still go to the server log with `otpId` only, never the phone or IIN.

**Sessions (FR-25).** A successful login or `verify-otp` sets the cookie `session`: a JWT (HS256, claims `sub` = user id and `role`, nothing personal) valid for **8 hours**, `httpOnly`, `SameSite=Strict`, `Path=/`, `Secure` when `NODE_ENV=production`. There is no refresh token; after 8 hours the user logs in again. Tokens signed with any algorithm other than HS256 are rejected. The secret is `JWT_SECRET` in `backend/.env` (at least 32 characters); the app refuses to start without it. Protected routes use `SessionGuard` (401 `UNAUTHORIZED` without a valid cookie) and, for role checks, `RolesGuard` with `@Roles('student' | 'organization' | 'admin')` (403 `FORBIDDEN`). Staff of an organization in any status can log in; `/auth/me` shows the status, and FR-2 limits are enforced by the event and award endpoints. Login and `verify-otp` have the strict rate limit, registration and resend the SMS limit (NFR-7).

Login codes:

| Status | Code | When |
|---|---|---|
| 401 | `INVALID_CREDENTIALS` | Unknown phone or email, or wrong password. One body for every case, and the password is always checked with argon2 (against a dummy hash when there is no user), so neither the answer nor its timing tells whether the account exists |
| 401 | `UNAUTHORIZED` | `/auth/me` or another protected route without a valid session cookie |
| 422 | `VALIDATION_ERROR` | Body has neither a valid phone nor a valid email, or the password is empty |

## 12. Traceability

| Use case | Requirements | Diagrams |
|---|---|---|
| UC-1 | FR-7 – FR-11, FR-25, NFR-5, NFR-7 | Use case, Activity (swimlanes), State machine (OTP, Student record), Sequence 2 |
| UC-2 | FR-2 – FR-4, FR-21, NFR-12 | Use case, Class, State machine (Award) |
| UC-3 | FR-13 – FR-17, NFR-7 | Use case, State machine (Share link), Sequence 1 |
| UC-4 | FR-5, FR-6, FR-18, FR-19 | Use case, State machine (Award, Change request) |
| UC-5 | FR-21 – FR-24 | Use case, CRC (`AiReviewWorker`) |

## 13. Risks

| Risk | Mitigation |
|---|---|
| Registration with someone else's IIN | Phone match + SMS code |
| Fake organizations | Manual verification by Admin, later a list of accredited bodies |
| Leak of personal data | Encryption, hashing, minimal exposure, access logs |
| Wrong data entered by an organization | Audit log, correction flow, `revoked` status |
| SMS provider outage or cost | Provider interface, rate limits, mock provider in development |
| AI worker leaks personal data to an external model | Sanitized payload without IIN, phone and name |
| AI worker gives false flags or misses fraud | Advisory only, Admin decides, rule checks run independently of the LLM |
