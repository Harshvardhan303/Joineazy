# Handin — Student, Group & Assignment Management

[![CI](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml/badge.svg)](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml)

A role-based web app for Joineazy: students form groups and confirm their OneDrive submissions, and professors post assignments and track each group's progress.

## Live demo

| | |
|---|---|
| **Live app** | `https://joineazy-bay.vercel.app` |
| **API health** | `https://handin-api.onrender.com/api/health` |
| **Demo video** | `<demo-video-url>` |

**Demo credentials** *(throwaway demo accounts — update after seeding/registering on the live deployment)*

| Role | Email | Password |
|---|---|---|
| Professor (admin) | `prof.demo@example.edu` | `<demo-prof-password>` |
| Student 1 | `student1.demo@example.edu` | `<demo-student1-password>` |
| Student 2 | `student2.demo@example.edu` | `<demo-student2-password>` |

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
The test starts an in-memory Postgres and the real API, then runs 48 end-to-end checks. They cover auth and role guards, group rules, account-enumeration resistance, OneDrive link validation, assignment targeting, the two-step confirmation (forged, cross-user and replayed tokens), analytics after re-targeting, concurrent requests, and deletion behaviour.

## Architecture

```mermaid
flowchart LR
  B["Browser: React + Tailwind SPA"] -- "HTTPS /api + Bearer JWT" --> X["Express API: helmet, CORS, rate limit, zod, JWT + role guards"]
  X -- "parameterised SQL (pg pool)" --> D[("PostgreSQL")]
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

## Security
- **Passwords:** bcrypt (cost 12), at least 10 characters. Login runs a dummy hash for unknown emails, so response timing doesn't reveal which accounts exist, and it returns one generic error.
- **JWT:** HS256 pinned, 2h expiry, issuer checked. The server refuses to start if the secret is shorter than 32 characters. The token is kept in `sessionStorage`, and any 401 signs the user out.
- **Roles and ownership are checked on the server for every route.** Students only see and confirm assignments aimed at their group, and can only change their own group. That prevents IDOR (reaching other users' records by changing an ID).
- **Two-step confirmation:** step 1 returns a 2-minute token tied to the user, group and assignment, signed with a separate issuer so it can't be used as a session. Step 2 needs that token.
- **Privacy:** teammates see names and student IDs, never emails. "Add member" gives the same error whether the person doesn't exist or is already in a group, so it can't be used to discover accounts.
- **Input:** zod validation on every body and UUID parameter, parameterised SQL only, 10 KB body limit. OneDrive links must be https on OneDrive/SharePoint hosts (look-alike hosts are rejected).
- **Transport and headers:** helmet, strict CSP (`connect-src 'self'`), `nosniff`, `no-referrer`, and `frame-ancestors 'none'` in both `nginx.conf` and `vercel.json`, rate limits (25 login/register requests and 300 total per 15 min per IP, 30 add-member requests), CORS allowlist, no stack traces in responses. Fonts are self-hosted, and there are no third-party scripts or trackers.
- **Race conditions:** the database's unique constraints are the real guards, and the API turns their violations into clean 409/404 responses.

## Key design decisions
- **One group per student** keeps "who confirms for whom" unambiguous. The database enforces it.
- **A confirmation is per group and final**, because a group hands in once. Any member can confirm, and the professor sees who did.
- **The audience view is the single source of truth.** Targeting rules live in one place in SQL instead of being repeated across queries.
- **No chart library:** the bar charts and ring are small Tailwind/SVG components, which keeps the bundle small (about 52 KB gzipped JS) and needs no third-party scripts.
- **Zero-install local dev:** PGlite runs real Postgres in WASM, so the app and its tests run with just Node installed.

## Deployment

**1. Database on Neon**
1. Create a free PostgreSQL project on [Neon](https://neon.tech) and copy the pooled connection string (`DATABASE_URL`).

**2. Backend on Render** (`render.yaml` blueprint is included)
1. In Render, choose **New → Blueprint** and select this repo. This creates the `handin-api` web service with `healthCheckPath: /api/health` and all env vars marked `sync: false`.
2. Fill in `DATABASE_URL` (Neon connection string), `DB_SSL=true`, `JWT_SECRET` (generate via `openssl rand -hex 48`), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGIN` (your Vercel URL).
3. Verify `https://<RENDER_API_HOST>/api/health` → `{"ok":true}`.

**3. Frontend on Vercel**
1. Replace `<RENDER_API_HOST>` in `frontend/vercel.json` with your Render hostname (e.g. `handin-api.onrender.com`) and push. The `/api/(.*)` rewrite proxies API calls same-origin under the strict CSP (`connect-src 'self'`), so no `VITE_API_URL` is required.
2. In Vercel, **Add New Project** → import this repo → set **Root Directory** to `frontend` (Vite is auto-detected: build `npm run build`, output `dist`) and deploy.
3. Set `CORS_ORIGIN` on Render to your exact Vercel URL (`https://<your-app>.vercel.app`).

> The free Render backend sleeps after inactivity and may take **~50s** to wake on the first request.
