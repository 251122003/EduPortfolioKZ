# AI usage log

How we used AI tools in EduPortfolio KZ, how we checked what they produced, and what we changed or rejected. Grades are individual, so each of us can explain every example below.

## Tools and how we worked

| Tool | Used for |
|---|---|
| Claude (chat) | Planning tasks against `docs/specifications.md`, reviewing plans before any code, explaining errors (git, npm, Render logs), writing prompts for Claude Code, the project plan in Google Sheets |
| Claude Code in VS Code | Writing code, tests and docs, always in **Plan mode** first |
| Claude Design | Screen prototypes (`docs/prototypes/`, FE-02) |

Our workflow for every task:

1. One branch per task (`feat/...`, `fix/...`, `docs/...`).
2. Claude Code writes a **plan**. We read it against the spec (use case, FR/NFR, API table) before allowing any edit. Edits are approved one by one ("manually approve edits").
3. Every prompt ends with "no git commands except `status` and `diff`". We commit, push and merge ourselves.
4. Checks before a pull request: `lint`, `typecheck`, unit tests with coverage, backend e2e tests, `npm run build`. Then we read `git status` and `git diff` ourselves (no `.env`, no generated files).
5. After merging: manual deploy on Render and a manual run of the feature on the live site.

AI never received real personal data: every IIN, name and phone in prompts and tests is synthetic.

## Examples: what we checked, changed or rejected

| # | What the AI produced | How we found the problem | What we did |
|---|---|---|---|
| 1 | Suggested a `SameSite=Lax` session cookie "for convenience" (BE-08). | Compared with NFR-5, which requires `SameSite=Strict`. | Kept **Strict**. Frontend and API share one origin, so Strict works (PR #10). |
| 2 | First login plan verified the JWT without pinning the algorithm. | Plan review: an unpinned algorithm allows algorithm-confusion attacks. | JWT is verified with **HS256 only**, with a test for a token signed another way (PR #10). |
| 3 | Registration plan used one "full name" field. | Organizers enter last name, first name and patronymic; matching (FR-9) needs the same parts. | Form split into last / first / middle name; matching normalizes case, spaces and Ё/Е (PR #9, #12). |
| 4 | The consent checkbox existed only in the form; the server did not store it. | Spec UC-1 and NFR-6 need consent that can be proven later. | BE-20: the server stores `consent_accepted_at` from its own clock, and requests without `consent: true` get 422 (PR #19). |
| 5 | Claude Code ran `git stash` without being asked. | We read every command before approving it. | Since then every prompt says "no git commands except status and diff". |
| 6 | Lecture 10 seminar: an AI-written test passed but did not check the behaviour it named (weak assertion). | Deliberately broke the code; the test stayed green. | Rewrote the assertion; we now break code on purpose to see a test fail. |
| 7 | Generated secret keys were pasted into a chat once while debugging. | We noticed the keys were now outside our machines. | Rotated `JWT_SECRET`, `IIN_HMAC_KEY` and `IIN_ENCRYPTION_KEY` before deploy. Rule: secrets never go into chats or screenshots. |
| 8 | AI-suggested test IINs were impossible: one had century digit 9, another decoded to birth year 1804. | Our own IIN validator (FR-7) rejected the first on Render; we checked the date part of the second by hand. | Test IINs are now built with the real check-digit function (`iinCheckDigit`) and a realistic birth date. |
| 9 | The AI plan for the last week marked organization registration and admin approval as "not in final scope" to save time. | Zhanel checked the plan against the spec: FR-1 and FR-2 are **Must**. | Re-planned on 7 Dec: BE-21/FE-18 organization request, BE-22/FE-19 reject/suspend/reinstate. Cut only "Should" items (UC-4 change requests, UC-5 AI review). |
| 10 | AI-written pull requests added new shared `*.types.ts` files without adding them to the `Dockerfile`. | Render build failed with `Cannot find module ... organizations.types` (deploy log). | Fix in PR #41, and a rule: every new shared types file needs a `COPY` line. The next plan (BE-12) included it. |
| 11 | After we resolved a merge conflict in the GitHub web editor, a stray line with the branch name stayed in `specifications.md` and broke the FR table. | A later Claude Code check of the spec reported it; we confirmed it in the file. | Removed in PR #46. Lesson: check the file after resolving conflicts, not only the conflict markers. |
| 12 | BE-12 plan made the server refuse to start in production without `APP_BASE_URL`. | Plan review: Render would crash on the next deploy if the variable was missing. | Checked Render environment before merging; local default stays `http://localhost:5173`. |
| 13 | BE-24 (minors without guardian consent cannot share): Claude Code proposed decrypting the IIN only when consent is missing, and rejected adding a `birth_date` column. | We checked it against NFR-6 (collect only listed fields). | Accepted: no new personal data column; the IIN is decrypted in memory and never logged (PR #45). |
| 14 | Asked for a requirement coverage table. | Told the AI to check the **code**, not our plan. | It marked FR-18, FR-21, NFR-4 and others as partial and found new limitations (seed prints its password, no security headers). All are in `docs/limitations.md`. |
| 15 | Claude Code reported "manual browser check not done" for FE-10/FE-11. | Its own summary. | We ran the full UC-3 chain on Render ourselves: organization issues award → student registers → link + QR → opened in incognito → revoked → "link no longer valid". |
| 16 | Kazakh interface texts written by AI. | AI cannot guarantee natural Kazakh. | Reviewed by a native speaker (Zhanel). |

## What we did not hand to AI

- Choosing the scope and what to cut before the deadline.
- Secrets, `.env` files and Render settings.
- Commits, merges and deploys.
- The final check of each feature on the live site.

## Zhanel: own examples

<!-- Zhanel: add 3–5 rows from your own tasks (BE-15 rate limits, BE-20 consent, BE-21–23, FE-12, FE-13, FE-18–20, TR-08 Playwright): what the AI wrote, how you checked it, what you changed. -->

| # | What the AI produced | How we found the problem | What we did |
|---|---|---|---|
| 17 | | | |
