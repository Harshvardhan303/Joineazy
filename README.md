# Handin — Student, Group & Assignment Management

[![CI](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml/badge.svg)](https://github.com/Harshvardhan303/Joineazy/actions/workflows/ci.yml)

![Handin Professor Dashboard](docs/screenshot.png)

A role-based full-stack web application for **Joineazy**: students enroll in courses, form course-scoped groups, and confirm OneDrive submissions for both **individual** and **group** assignments (with **leader-only acknowledgment** reflected across all group members), while professors manage courses, post individual or group assignments, filter submissions by status, and track analytics.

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
| Student 1 (`Team Alpha` leader) | `demo.s1.chk99@example.edu` | *see submission PDF* | `CHK-101` |
| Student 2 (`Team Alpha` member) | `demo.s2.chk99@example.edu` | *see submission PDF* | `CHK-102` |

Demo accounts are for evaluation only and will be rotated or removed after review.

> **Cold start note:** The backend runs on Render's free tier and sleeps after inactivity, so the first request may take **~50s** to wake up. Hit `/api/health` before starting a demo.

## Overview

**Students (`/student` → `/courses/:id`)**
- Smooth sign-in and registration with real-time inline validation, password checklist, spinner feedback, and automatic JWT role redirection to `/student`.
- Responsive **course-card grid** displaying all enrolled courses with completion progress bars, overdue badges, and group status — plus 1-click self-enrollment or join-by-code.
- Click any course card to open its **Course Assignment Page**: filter by All / Individual / Group / Pending / Confirmed, open OneDrive submission folders, and manage a course-scoped group (create as leader, add enrolled teammates by email or student ID, remove/leave).
- **Individual assignments:** any enrolled student confirms via two-step verification (*"Yes, I have submitted"* → *"Confirm submission"*).
- **Group assignments (leader-only):** only the **group leader** can acknowledge submission (enforced both in UI and server-side with `403` for non-leaders); once acknowledged, the confirmed status, checkmark badge, and progress bar update across all group members.

**Professors (`/professor` → `/courses/:id`)**
- Responsive **courses-taught dashboard** showing student count, group count, assignment count, and submission rate on each course card, plus create/edit/delete course management.
- Click any course to manage **Individual** or **Group** assignments (targeting all groups or specific groups in that course), enroll students, and monitor **Submissions & Filters** (`All` / `Submitted` / `Pending` / `Past due` with live counts).
- **Analytics & All Students tabs:** summary counters, animated completion ring, horizontal bar charts by course, assignment, and group, and a searchable student-wise directory combining individual + group progress.

Files are never uploaded to Handin. Students upload to OneDrive; Handin stores only the validated link and the acknowledgment.

## UI/UX design choices & rationale
- **Course-first navigation hierarchy:** Grouping assignments under clickable course cards (`/student` and `/professor` → `/courses/:id`) mirrors how students and professors mentally organize coursework and prevents a flat list from becoming noisy across multiple subjects.
- **Visual clarity for Individual vs. Group rules:** Distinct `Individual` (moss) and `Group` (spruce) badges paired with an explicit `Leader` tag make it immediately obvious who can acknowledge a task. Non-leader teammates see a calm inline explanation rather than a broken or confusing disabled button.
- **Dual progress visualization & feedback:** Every course and assignment combines a smooth animated `ProgressBar` (percentage fill) with Handin's signature rose `Strip` (one tick per task), animated SVG checkmarks (`CheckIcon` + `popIn`), and floating `Toast` confirmations — giving clear status feedback while honoring `prefers-reduced-motion: reduce`.
- **Intentional editorial palette & typography:** Spruce (`#12312B`), celadon (`#DCE8DE`), paper (`#F6F9F3`), rose (`#D93F76`), and citron (`#E7D54A`) provide strong WCAG contrast without visual fatigue; self-hosted `Bricolage Grotesque` + `IBM Plex Sans` load with zero external font trackers.
- **Responsive grids & skeleton loaders:** Course cards adapt cleanly across mobile (`1` col), tablet (`2` cols), and desktop (`3` cols), and shimmer skeleton cards prevent layout jumps during network loads.

## UI flow screenshots

| Auth (inline validation & role redirect) | Student course dashboard |
|---|---|
| ![Login flow](docs/screenshot-login.png) | ![Student dashboard](docs/screenshot-student-dashboard.png) |

| Course assignment page (Individual & Group leader-only) | Professor submissions & status filters |
|---|---|
| ![Course assignments](docs/screenshot-course-assignments.png) | ![Professor tracking](docs/screenshot-professor-tracking.png) |

## Tech stack
React 18 + Vite + Tailwind CSS · Node.js 22 + Express 5 · PostgreSQL 16 · JWT (HS256) · zod · Docker + nginx

```
backend/   Express API (src/routes/{auth,courses,groups,assignments,admin}.js, src/db.js, test/e2e.test.mjs)
frontend/  React SPA (src/{App,Auth,Student,Admin,ui}.jsx, src/api.js)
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

The schema migrates automatically on API start (idempotent upgrades supported). The professor account is seeded from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, because professors cannot self-register.

### Tests
```bash
cd backend && npm test
```
Runs **85 end-to-end checks** against in-memory Postgres locally (or real PostgreSQL 16 via `TEST_DATABASE_URL` in CI). Covers auth & role redirects, live DB role verification (deleted users, demoted admins), common-password rejection, per-email login lockouts, 2-hop proxy IP rate-limit isolation, courses & enrollments (including unenroll + group cleanup), course-scoped groups, individual vs. leader-only group two-step confirmations, status filtering (`all`/`submitted`/`pending`/`overdue`), analytics, race conditions, and deletion behavior.

## Architecture

```mermaid
flowchart LR
  B["Browser"] -- "HTTPS" --> V["Vercel (React SPA + /api rewrite)"]
  V -- "HTTPS /api + Bearer JWT" --> R["Render (Express API)"]
  R -- "TLS parameterised SQL (pg pool)" --> N[("Neon (PostgreSQL)")]
```

### Frontend component architecture

```mermaid
flowchart TD
  App["App.jsx (History Router + Session Guard)"]
  App -- "/login" --> Auth["Auth.jsx (Inline Validation + Strength Checklist)"]
  App -- "/student" --> StudentDash["Student.jsx (Course Grid + Join/Catalog)"]
  StudentDash -- "/courses/:id" --> StudentCourse["StudentCourse (GroupPanel + Individual/Leader-Only Assignments + Confirm)"]
  App -- "/professor" --> AdminDash["Admin.jsx (CoursesTab · AnalyticsTab · AllStudentsTab)"]
  AdminDash -- "/courses/:id" --> ProfCourse["ProfessorCourse (Assignment CRUD · Submissions & Status Filters · Enrolled Students)"]
  App -- "unknown path" --> NotFound["NotFound (404)"]
  StudentCourse --> UI["ui.jsx (ProgressBar · Strip · CheckIcon · Badge · Bars · Ring · Toast · SkeletonCards)"]
  ProfCourse --> UI
```

## Database schema

```mermaid
erDiagram
  users ||--o{ courses : teaches
  courses ||--o{ course_enrollments : has
  users ||--o{ course_enrollments : enrolls_in
  courses ||--o{ groups : scopes
  users ||--o{ groups : leads
  groups ||--|{ group_members : has
  users ||--o{ group_members : "belongs to (max 1 per course)"
  courses ||--o{ assignments : contains
  users ||--o{ assignments : posts
  assignments ||--o{ assignment_targets : "group + selected"
  groups ||--o{ assignment_targets : receives
  assignments ||--o{ submissions : has
  groups ||--o{ submissions : "group submission"
  users ||--o{ submissions : "individual submission / confirmed_by"

  users {
    uuid id PK
    text name
    text email UK
    text student_id UK
    text password_hash
    text role "student|admin"
  }
  courses {
    uuid id PK
    text code UK
    text title
    text description
    text term
    text join_code UK
    uuid professor_id FK
  }
  course_enrollments {
    uuid course_id PK,FK
    uuid student_id PK,FK
    timestamptz enrolled_at
  }
  groups {
    uuid id PK
    uuid course_id FK
    text name
    uuid leader_id FK "set null on delete"
    uuid created_by FK "set null on delete"
  }
  group_members {
    uuid group_id PK,FK
    uuid course_id FK "unique(course_id, user_id)"
    uuid user_id PK,FK
    uuid added_by FK
  }
  assignments {
    uuid id PK
    uuid course_id FK
    text title
    text description
    timestamptz due_date
    text onedrive_link
    text submission_type "individual|group"
    text audience "all|selected"
    uuid created_by FK
  }
  assignment_targets {
    uuid assignment_id PK,FK
    uuid group_id PK,FK
  }
  submissions {
    uuid id PK
    uuid assignment_id FK
    uuid group_id FK "partial unique (assignment_id, group_id)"
    uuid student_id FK "partial unique (assignment_id, student_id)"
    uuid confirmed_by FK
    text status "submitted|acknowledged"
    timestamptz confirmed_at
  }
```

- `group_members` has a unique index on **(course_id, user_id)** so a student belongs to at most one group per course, while freely joining different teams across multiple courses.
- `submissions` enforces `submissions_owner_xor` (either `group_id` or `student_id` is set, never both) with partial unique indexes so each individual student or group confirms at most once per assignment.
- **SQL views `assignment_audience` & `individual_audience`:** single source of truth for targeting across student views, confirmation guards, and analytics.
- Deleting a user sets `leader_id` / `created_by` / `confirmed_by` to NULL rather than cascading, preserving group and submission history.

## API

All responses are JSON. Errors look like `{ "error": "message" }`. Authenticated routes require `Authorization: Bearer <jwt>`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Liveness check |
| POST | `/api/auth/register` | public | Student sign-up → `{token, user, redirectTo: "/student"}` |
| POST | `/api/auth/login` | public | Login → `{token, user, redirectTo}` (JWT, 2h) |
| GET | `/api/auth/me` | any | Current user + `redirectTo` |
| GET | `/api/courses` | any | Student: enrolled courses + progress. Admin: courses taught + analytics |
| GET | `/api/courses/catalog` | student | Available courses with enrollment status |
| POST / PUT / DELETE | `/api/courses[/:id]` | admin | Manage courses |
| POST | `/api/courses/join` | student | Enroll via `{joinCode}` |
| POST / DELETE | `/api/courses/:id/enroll[/:studentId]` | admin | Enroll or unenroll a student (updating course group membership) |
| GET | `/api/courses/:id` | any | Course details, group/members, and course assignments |
| GET | `/api/groups/mine?courseId=` | student | My group(s) and members (names and IDs only) |
| POST | `/api/groups` | student | Create course group `{courseId, name}` (creator becomes leader) |
| POST | `/api/groups/:id/members` | student (member) | Add enrolled teammate `{identifier}` (email or student ID) |
| DELETE | `/api/groups/:id/members/:userId` | student | Leader removes a member, or a member leaves |
| GET | `/api/assignments?courseId=` | any | Assignments + confirmation/leader status (student) or counts (admin) |
| POST / PUT / DELETE | `/api/assignments[/:id]` | admin | Manage individual or group assignments |
| POST | `/api/assignments/:id/confirm/start` | student | Step 1 → `{token}` (2 min; enforces leader-only on group tasks) |
| POST | `/api/assignments/:id/confirm` | student | Step 2 `{token}` → records individual or group acknowledgment |
| GET | `/api/admin/analytics?courseId=` | admin | Totals + per-course, per-assignment, and per-group completion |
| GET | `/api/admin/assignments/:id/status?status=` | admin | Group-wise or student-wise status filtered by `all|submitted|pending|overdue` |
| GET | `/api/admin/students?courseId=` | admin | Student-wise combined individual + group progress |
| GET | `/api/admin/groups?courseId=` | admin | Course groups (for targeting) |

## Security model
- **Authentication:** Passwords use `bcryptjs` (cost 12), 10+ character minimum, and case-insensitive rejection against a bundled top-1000 common-password list. Session JWTs are HS256-pinned, 2h-expiry, issuer-checked (`handin`), and require a 32+ char `JWT_SECRET`. `requireAuth` queries PostgreSQL on every request for live `id` and `role` (deleted accounts get `401`; demoted admins immediately lose access).
- **Roles & authorisation:** `requireRole` enforces role guards on every route; professors are seeded strictly from env vars. Students can only access courses they are enrolled in, modify their own course group, and — for `group` assignments — only the **group leader** can acknowledge submission (`403` for non-leaders).
- **Two-step confirmation token:** Step 1 issues a 2-minute HS256 token bound to `(user, assignment, type, group?)` with distinct issuer `handin-confirm`. Step 2 verifies claims and live leader status before recording.
- **Anti-enumeration:** Timing-equalizer bcrypt hash + single generic login error; generic `429` on per-email lockout; generic `404` when adding teammates whether missing, unenrolled, or already grouped.
- **Rate limits:** 300/15m per IP globally, 25/15m per IP on login/register (`trust proxy = 2` hops for Vercel → Render), 5 failures/15m per lowercased email on login (`429`), and 30/15m on adding group members.
- **Input & race safety:** Zod validation on every body/UUID/query parameter, parameterized SQL only, 10 KB JSON cap, HTTPS OneDrive/SharePoint URL allowlist, and DB unique indexes guarding concurrent writes (`409`/`404`).
- **Headers:** `helmet` on API + strict CSP (`default-src 'self'; connect-src 'self'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Opener-Policy: same-origin` in both `frontend/vercel.json` and `frontend/nginx.conf`.
- **Data minimisation & TLS:** No file uploads, no peer email exposure, self-hosted fonts, zero third-party scripts/trackers, end-to-end HTTPS/TLS (`DB_SSL=true` to Neon), and encryption at rest on Neon.
- **Why true end-to-end (E2E) encryption does not apply:** Handin must inspect assignment targets, enforce course/group RBAC, validate OneDrive URLs, and compute server-side analytics; student files stay on OneDrive and never pass through Handin.

## Known limitations
- **Free-tier cold start:** Render's free web service sleeps after inactivity (~50s wake time on first request; pre-warm `/api/health` before a demo).
- **JWT storage tradeoff:** Stored in `sessionStorage` (clears on tab close, avoids cross-origin cookie/CSRF complexity) paired with strict CSP and zero third-party scripts; an `HttpOnly; Secure; SameSite=Strict` cookie + CSRF token would further isolate tokens from JS.
- **Per-email login lockout tradeoff:** 5-failure / 15-min lockout stops distributed credential stuffing across rotating IPs, at the tradeoff that knowing an email can trigger a 15-minute cooldown.
- **In-memory rate limiting:** Process-memory counters work for a single Render instance; scaling horizontally would use a shared Redis store.

## Deployment

**1. Database on [Neon](https://neon.tech)**
1. Create a free PostgreSQL project on Neon and copy the pooled connection string (`DATABASE_URL`).

**2. Backend on [Render](https://render.com)** (`render.yaml` blueprint is included)
1. In Render, choose **New → Blueprint** and select this repo (`handin-api`, `healthCheckPath: /api/health`, all env vars `sync: false`).
2. Fill in `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET` (`openssl rand -hex 48`), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGIN`.
3. Verify `https://<RENDER_API_HOST>/api/health` → `{"ok":true}`.

**3. Frontend on [Vercel](https://vercel.com)**
1. Set your Render host in `frontend/vercel.json` (`/api/(.*)` rewrite keeps API traffic same-origin under `connect-src 'self'`).
2. Import this repo with **Root Directory** `frontend` (Vite auto-detected) and deploy.
3. Set `CORS_ORIGIN` on Render to your exact Vercel URL.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [LICENSE](LICENSE) (MIT).
