# Handin — Student, Group & Assignment Management

[![CI](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml/badge.svg)](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml)

![Handin screenshot](docs/screenshot.png)

A role-based web app for Joineazy: students form groups and confirm their OneDrive submissions, and professors post assignments and track each group's progress.

## Live demo

| | |
|---|---|
| **Live app** | [https://joineazy-bay.vercel.app](https://joineazy-bay.vercel.app) |
| **API health** | [https://handin-api.onrender.com/api/health](https://handin-api.onrender.com/api/health) |
| **Demo video** | [Watch Handin-DEMO.mp4](https://drive.google.com/file/d/1pXkFecXlTj7Q0HSzYEMWOyAHhUvvIxyQ/view?usp=drive_link) |
| **Repository** | [https://github.com/Harshvardhan303/Joineazy](https://github.com/Harshvardhan303/Joineazy) |

**Demo credentials**

| Role | Email | Password | Student ID |
|---|---|---|---|
| Professor (admin) | `prof.demo@example.edu` | *see submission PDF* | — |
| Student 1 (`Team Alpha` creator) | `demo.s1.chk99@example.edu` | *see submission PDF* | `CHK-101` |
| Student 2 (`Team Alpha` member) | `demo.s2.chk99@example.edu` | *see submission PDF* | `CHK-102` |

Demo accounts are for evaluation only and will be rotated or removed after review.

> **Cold start note:** The backend runs on Render's free tier and sleeps after inactivity, so the first request may take **~50s** to wake up. Hit `/api/health` before starting a demo.

## Overview

**Students**
- Register and sign in (JWT).
- Create a group, then add teammates by **email or student ID**. The group creator can remove members, and any member can leave.
- See every assignment aimed at their group, with a **Pending / Past due / Confirmed** badge and a link to its OneDrive folder.
- Confirm a submission in **two steps** ("Yes, I have submitted" → "Confirm submission"). The server checks both steps, not just the UI.
- Follow the group's progress on a tick-strip progress bar ("3 of 5 confirmed").

**Professors (admin)**
- Create, edit, delete and view assignments (title, description, due date, OneDrive link).
- Assign work to **all students** or **specific groups**.
- **Tracking:** per assignment, see which groups have confirmed, who confirmed and when, and each group's members.
- **Students:** see every student with their group, their group's completion, and how many confirmations they made. The list is searchable.
- **Overview:** summary counts, an overall completion ring, and bar charts of completion by assignment and by group.

Files are never uploaded to Handin. Students upload to OneDrive; Handin stores only the link and the confirmation.

## Tech stack
React 18 + Vite + Tailwind CSS · Node.js 22 + Express 5 · PostgreSQL 16 · JWT (HS256) · zod · Docker + nginx

```
backend/   Express API (src/routes/*, src/db.js schema, test/e2e.test.mjs)
frontend/  React SPA (src/Student.jsx, src/Admin.jsx, src/ui.jsx)
```

## Setup and run

### Option A: Docker (full stack)
```bash
cp .env.example .env      # set DB_PASSWORD, JWT_SECRET (32+ chars), ADMIN_EMAIL, ADMIN_PASSWORD
docker compose up --build
# open http://localhost:8080 and sign in as ADMIN_EMAIL for the professor view
```

### Option B: local dev, no Docker or Postgres install needed
```bash
cd backend
cp .env.example .env      # defaults point at the built-in dev database
npm install
npm run db:dev            # terminal 1: real Postgres (PGlite/WASM) on :5432, data in backend/.devdb
npm run dev               # terminal 2: API on :4000
cd ../frontend
npm install
npm run dev               # terminal 3: http://localhost:5173 (proxies /api to :4000)
```
If you have your own Postgres, set `DATABASE_URL` to it and `DB_POOL_MAX=10`. You don't need `db:dev` then.

The schema is created on API start. The professor account is seeded from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, because professors can't self-register.

### Tests
```bash
cd backend && npm test
```
The test starts an in-memory Postgres (or connects to `TEST_DATABASE_URL` in CI) and the real API, then runs 62 end-to-end checks. They cover auth, live DB role checks (deleted users, demoted admins), common-password rejection, per-email login lockouts, 2-hop proxy IP rate-limit isolation, group rules, account-enumeration resistance, OneDrive link validation, assignment targeting, the two-step confirmation (forged, cross-user and replayed tokens), analytics after re-targeting, concurrent requests, and deletion behaviour.

## Architecture

```mermaid
flowchart LR
  B["Browser"] -- "HTTPS" --> V["Vercel (React SPA + /api rewrite)"]
  V -- "HTTPS /api + Bearer JWT" --> R["Render (Express API)"]
  R -- "TLS parameterised SQL (pg pool)" --> N[("Neon (PostgreSQL)")]
```

- **Frontend:** a single-page app. `api.js` attaches the JWT and handles expired sessions. `Student.jsx` and `Admin.jsx` are the two role views, and `ui.jsx` holds the shared components (progress strip, bar chart, ring, panels).
- **Backend:** routers by resource (`auth`, `groups`, `assignments`, `admin`). Each route validates input with zod, checks the role with `requireRole`, and checks ownership in SQL before touching data.
- **Database:** one `assignment_audience` view decides which groups owe which assignment. Every count and permission check reads from it, so the student list, the confirmation check and the analytics always agree.
- **Docker:** nginx serves the built SPA and proxies `/api`, so the browser sees one origin. Postgres isn't published outside the compose network.

## Database schema

```mermaid
erDiagram
  users ||--o{ groups : creates
  groups ||--|{ group_members : has
  users ||--o| group_members : "belongs to (max 1)"
  users ||--o{ assignments : posts
  assignments ||--o{ assignment_targets : "audience = selected"
  groups ||--o{ assignment_targets : receives
  assignments ||--o{ submissions : has
  groups ||--o{ submissions : confirms
  users ||--o{ submissions : confirmed_by

  users {
    uuid id PK
    text name
    text email UK
    text student_id UK
    text password_hash
    text role "student|admin"
  }
  groups {
    uuid id PK
    text name
    uuid created_by FK "set null on delete"
  }
  group_members {
    uuid group_id PK,FK
    uuid user_id PK,FK,UK
    uuid added_by FK
  }
  assignments {
    uuid id PK
    text title
    text description
    timestamptz due_date
    text onedrive_link
    text audience "all|selected"
    uuid created_by FK
  }
  assignment_targets {
    uuid assignment_id PK,FK
    uuid group_id PK,FK
  }
  submissions {
    uuid assignment_id PK,FK
    uuid group_id PK,FK
    uuid confirmed_by FK
    timestamptz confirmed_at
  }
```

- `group_members.user_id` is **unique**, so each student is in at most one group and a confirmation always maps to exactly one group.
- `submissions` has the primary key **(assignment_id, group_id)**, so each group confirms once. `confirmed_by` and `confirmed_at` give the student-level view.
- **View `assignment_audience(assignment_id, group_id)`:** every group for `audience='all'`, otherwise the rows in `assignment_targets`. If a professor later removes a group from an assignment, that group's confirmation is kept but no longer counted.
- Deleting a user sets `created_by` / `confirmed_by` to NULL rather than cascading, so a group's history survives.

## API

All responses are JSON. Errors look like `{ "error": "message" }`. Authenticated routes need `Authorization: Bearer <jwt>`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Liveness check |
| POST | `/api/auth/register` | public | Student sign-up `{name,email,studentId?,password}` → `{token,user}` |
| POST | `/api/auth/login` | public | `{email,password}` → `{token,user}` (JWT, 2h) |
| GET | `/api/auth/me` | any | Current user |
| GET | `/api/groups/mine` | student | My group and members (names and IDs only) |
| POST | `/api/groups` | student | Create group `{name}` (one per student) |
| POST | `/api/groups/:id/members` | student (member) | Add teammate `{identifier}` (email or student ID) |
| DELETE | `/api/groups/:id/members/:userId` | student | Creator removes a member, or a member leaves |
| GET | `/api/assignments` | any | Student: own assignments + confirmation status. Admin: all + targeted/confirmed counts |
| POST | `/api/assignments` | admin | Create `{title,description,dueDate,onedriveLink,audience,groupIds}` |
| PUT | `/api/assignments/:id` | admin | Update (replaces targets) |
| DELETE | `/api/assignments/:id` | admin | Delete assignment and its confirmations |
| POST | `/api/assignments/:id/confirm/start` | student | Step 1 → `{token}` valid for 2 minutes |
| POST | `/api/assignments/:id/confirm` | student | Step 2 `{token}` → records the group's confirmation |
| GET | `/api/admin/analytics` | admin | Totals, completion per assignment and per group |
| GET | `/api/admin/assignments/:id/status` | admin | Group-wise status with members for one assignment |
| GET | `/api/admin/students` | admin | Student-wise progress |
| GET | `/api/admin/groups` | admin | Groups (for targeting) |

## Security model
- **Authentication:** Passwords are hashed with `bcryptjs` (cost 12), require 10+ characters, and are checked case-insensitively against a bundled top-1000 common-password list on registration. Session JWTs are HS256-pinned, 2h-expiry, issuer-checked (`handin`), and require a 32+ character `JWT_SECRET`. On every authenticated request, `requireAuth` loads the user's live `id` and `role` from PostgreSQL — deleted accounts are immediately rejected with `401` and demoted admins lose access without waiting for token expiry.
- **Roles & authorisation:** `requireRole` enforces role boundaries server-side on every route, and professors are seeded strictly from env vars (never self-registered). SQL ownership checks ensure students only read or confirm assignments targeted to their own group and only modify their own group (preventing IDOR).
- **Two-step confirmation token:** Step 1 (`POST /api/assignments/:id/confirm/start`) returns a 2-minute HS256 token bound to `(user, assignment, group)` with a separate issuer (`handin-confirm`) so it cannot be reused as a session token. Step 2 (`POST /api/assignments/:id/confirm`) requires that exact token; neither step alone records a submission.
- **Anti-enumeration:** Login runs a timing-equalizer bcrypt hash for unknown emails and always returns one generic error (`Email or password is incorrect`). The per-email lockout returns a generic `429` regardless of whether an email exists. Adding a teammate returns the same `404` whether the student does not exist or is already in a group.
- **Rate limits:** 300 requests / 15 min per IP across `/api`, 25 requests / 15 min per IP on `/api/auth/login` and `/api/auth/register`, 5 failed login attempts / 15 min keyed by lowercased email (`429`), and 30 requests / 15 min on adding group members.
- **Input & race safety:** Zod validation on every request body and UUID parameter, parameterised SQL only, 10 KB JSON body cap, and an HTTPS host allowlist for OneDrive/SharePoint links (look-alike domains rejected). Database unique constraints guard concurrent writes, cleanly mapped to `409`/`404`.
- **Headers:** `helmet` on the API plus strict CSP (`default-src 'self'; connect-src 'self'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Opener-Policy: same-origin` in both `frontend/vercel.json` and `frontend/nginx.conf`.
- **Data minimisation:** Handin never receives or stores student files — only external OneDrive links and submission timestamps. Teammates see names and student IDs only (never peer emails). Fonts are self-hosted with zero third-party scripts, analytics, or trackers.
- **TLS & encryption at rest:** All traffic is encrypted in transit via HTTPS/TLS (browser ↔ Vercel ↔ Render ↔ Neon with `DB_SSL=true`). Neon encrypts data at rest.
- **Why true end-to-end (E2E) encryption does not apply:** Handin is a workflow and analytics tracker, not a private messaging vault. The server must inspect assignment targets, validate OneDrive URLs, enforce group membership, and aggregate completion counts across students and groups. Server-blind E2E encryption would break server-side RBAC, validation, and analytics while offering no extra protection for assignment files (which stay on OneDrive and never pass through Handin).

## Known limitations
- **Free-tier cold start:** Render's free web service spins down after inactivity, so the first request after idle may take **~50s** to wake up (pre-warm by opening `/api/health` before a demo).
- **JWT storage tradeoff:** The 2-hour JWT is stored in `sessionStorage` so it clears when the tab closes and avoids cross-site CSRF without extra cookie-domain complexity across hosts. This relies on the strict CSP and zero third-party scripts to prevent XSS; a future hardening step would move the session to an `HttpOnly; Secure; SameSite=Strict` cookie paired with a CSRF token so JavaScript cannot read the token at all.
- **Per-email login lockout tradeoff:** The 5-failure / 15-minute per-email lockout stops distributed password guessing across rotating IPs, but allows an attacker who knows a user's email to temporarily lock that account for 15 minutes. This was chosen deliberately as the safer default against credential stuffing.
- **In-memory rate limiting:** `express-rate-limit` counters live in process memory (sufficient for a single Render instance, but reset on restarts and would need a shared Redis store before scaling horizontally).

## Key design decisions
- **One group per student** keeps "who confirms for whom" unambiguous. The database enforces it.
- **A confirmation is per group and final**, because a group hands in once. Any member can confirm, and the professor sees who did.
- **The audience view is the single source of truth.** Targeting rules live in one place in SQL instead of being repeated across queries.
- **No chart library:** the bar charts and ring are small Tailwind/SVG components, which keeps the bundle small (about 52 KB gzipped JS) and needs no third-party scripts.
- **Zero-install local dev:** PGlite runs real Postgres in WASM, so the app and its tests run with just Node installed.

## Deployment

**1. Database on Neon**
1. Create a free PostgreSQL project on [Neon](https://neon.tech) and copy the pooled connection string (`DATABASE_URL`).

**2. Backend on [Render](https://render.com)** (`render.yaml` blueprint is included)
1. In Render, choose **New → Blueprint** and select this repo. This creates the `handin-api` web service with `healthCheckPath: /api/health` and all env vars marked `sync: false`.
2. Fill in `DATABASE_URL` (Neon connection string), `DB_SSL=true`, `JWT_SECRET` (generate via `openssl rand -hex 48`), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGIN` (your Vercel URL).
3. Verify `https://<RENDER_API_HOST>/api/health` → `{"ok":true}`.

**3. Frontend on [Vercel](https://vercel.com)**
1. Replace `<RENDER_API_HOST>` in `frontend/vercel.json` with your Render hostname (e.g. `handin-api.onrender.com`) and push. The `/api/(.*)` rewrite proxies API calls same-origin under the strict CSP (`connect-src 'self'`), so no `VITE_API_URL` is required.
2. In Vercel, **Add New Project** → import this repo → set **Root Directory** to `frontend` (Vite is auto-detected: build `npm run build`, output `dist`) and deploy.
3. Set `CORS_ORIGIN` on Render to your exact Vercel URL (`https://<your-app>.vercel.app`).

> The free Render backend sleeps after inactivity and may take **~50s** to wake on the first request.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [LICENSE](LICENSE) (MIT).
