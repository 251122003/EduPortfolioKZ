# Load test (NFR-1)

Run on 2026-12-08 for TR-10. This test ran **on a local machine, not on Render**. It shows how the code and the queries perform. It does not show how the production service performs.

## Conditions

| Item | Value |
|---|---|
| Machine | Laptop, AMD Ryzen 5 4500U (6 cores, 6 threads), 7.4 GB RAM, Windows 11 |
| Runtime | Node.js v24.12.0, backend started with `npm run start:dev` (NestJS watch mode, not the production build) |
| Database | PostgreSQL 18 on the same machine (`localhost`), development database with seed data |
| Load tool | autocannon v9.0.0 through `npx` (not added to `package.json`), on the same machine as the server |
| Network | Loopback only: no real network latency, no TLS |
| Rate limits | Raised only for this server process: `RATE_LIMIT_DEFAULT=1000000` and `RATE_LIMIT_STRICT=1000000`, set in the shell (`backend/.env` was not changed). With the normal limits (60/min for `/api/health`, 10/min for `/v/:token`) all 50 connections share one IP, so almost every request would get 429 and the test would measure the limiter rather than the speed. |
| Test data | One share link with one award, created locally through the API: a seed student registered (`POST /api/auth/register/student` and `verify-otp` with the mock SMS code), then `POST /api/me/share-links`. The token is not written here. |

Before each run, a short warm-up of 3 seconds ran first. Before the verification run, 20 single requests to `/api/v/<token>` all returned 200, so the raised limit was active.

## Commands

```sh
npx autocannon -c 50 -d 20 http://localhost:3000/api/health
npx autocannon -c 50 -d 20 http://localhost:3000/api/v/<token>
```

`-c 50`: 50 concurrent connections. `-d 20`: 20 seconds. If npm cannot download the package, add `--registry=https://registry.npmmirror.com`.

## Results

Latency is in milliseconds.

| Endpoint | p50 | p97.5 | p99 | Average | Max | Requests/s (average) | Total requests | Errors | Timeouts | Non-2xx |
|---|---|---|---|---|---|---|---|---|---|---|
| `GET /api/health` | 39 | 76 | 86 | 41.8 | 127 | 1184 | 23 681 | 0 | 0 | 0 |
| `GET /api/v/<token>` | 91 | 140 | 191 | 95.2 | 269 | 522 | 10 440 | 0 | 0 | 0 |

autocannon reports p97.5 and p99 but not p95. Since p95 ≤ p97.5, a p97.5 below the target is enough to show that p95 is below it too.

## Comparison with NFR-1

| Target (specifications.md, NFR-1) | Measured locally | Met locally |
|---|---|---|
| `GET /api/health` under 200 ms | p99 86 ms, max 127 ms | Yes |
| Verification under 1.5 s at p95 with 50 concurrent users | p97.5 140 ms, p99 191 ms | Yes |

## What was not measured

- **Render (free plan).** We did not test production. The free plan has a shared CPU and little memory. The service sleeps when idle, and the first request after that waits for a cold start that can take tens of seconds. Real users also add network latency and TLS. The local numbers do not show whether NFR-1 holds on Render.
- **Student profile** (`GET /api/me/awards`) and **award creation** (`POST /api/events/:id/awards`). Both are part of NFR-1 but were not tested.
- **Real traffic.** We did not test a mix of users and IP addresses, many different share links, or a larger database. The test used one link with one award.
- **Normal rate limits.** With the limits on, one IP gets 429 after 10 requests per minute on `/v/:token`. That behaviour is covered by `rate-limit.e2e-spec.ts`.
- **Production build.** We did not test `node dist/main.js` or the Docker image.
