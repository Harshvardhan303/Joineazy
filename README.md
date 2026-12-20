# Handin

Role-based web app where students form groups and confirm OneDrive submissions, and professors post assignments and track progress.

## Overview
- **Students:** register, create a group, add members by email or student ID, see assignments, open OneDrive links, confirm in two steps, track progress with a tick strip.
- **Professors:** create/edit/delete assignments, assign to all or chosen groups, see group-wise and student-wise confirmations, view completion analytics.
- Files are never uploaded here. Students upload to OneDrive; Handin stores only the link and the confirmation.

## Setup
**Docker (everything):**
```bash
cp .env.example .env   # fill in the four values
docker compose up --build
# app: http://localhost:8080  (sign in as ADMIN_EMAIL to use the professor view)
```
**Local dev:** start Postgres, then
```bash
cd backend && cp .env.example .env && npm install && npm run dev      # :4000
cd frontend && npm install && npm run dev                              # :5173, proxies /api
```

## Architecture
```
Browser (React + Tailwind) --/api--> Express (helmet, rate limit, zod, JWT) --SQL (parameterised)--> PostgreSQL
```
nginx serves the built SPA and proxies `/api` to the API, so the browser sees one origin. Postgres is not exposed outside the Docker network. Schema is created automatically on API start.

## Database
```mermaid
erDiagram
  users ||--o{ groups : creates
  groups ||--|{ group_members : has
  users ||--o| group_members : "belongs to one"
  users ||--o{ assignments : posts
  assignments ||--o{ assignment_targets : "audience=selected"
  groups ||--o{ assignment_targets : receives
  assignments ||--o{ submissions : has
  groups ||--o{ submissions : confirms
  users ||--o{ submissions : confirmed_by
```
`submissions` is keyed by (assignment, group): one confirmation per group, with who confirmed and when, which gives both group-wise and student-wise tracking.

## API
| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | /api/auth/register | public | Student sign-up |
| POST | /api/auth/login | public | Returns JWT (2h) |
| GET | /api/auth/me | any | Current user |
| GET | /api/groups/mine | student | My group and members |
| POST | /api/groups | student | Create group |
| POST | /api/groups/:id/members | student (member) | Add by email or student ID |
| GET | /api/assignments | any | Student: mine + status. Admin: all + counts |
| POST / PUT / DELETE | /api/assignments[/:id] | admin | Manage assignments |
| POST | /api/assignments/:id/confirm/start | student | Step 1, returns 2-minute token |
| POST | /api/assignments/:id/confirm | student | Step 2, needs the token |
| GET | /api/admin/analytics | admin | Totals, per-assignment and per-group completion |
| GET | /api/admin/assignments/:id/status | admin | Group and member confirmation view |
| GET | /api/admin/groups | admin | Groups for targeting |

## Security and privacy
- Passwords: bcrypt (cost 12), 10+ character minimum; login runs a dummy hash for unknown emails to avoid timing leaks; one generic error message.
- JWT: HS256 pinned, 2h expiry, issuer checked, secret must be 32+ chars or the server refuses to start. Kept in `sessionStorage` (cleared on tab close) plus a strict CSP to limit XSS.
- Roles enforced on the server for every route; professors can't self-register (seeded from env).
- Two-step confirmation is enforced server-side: a 2-minute token bound to user, group and assignment, with a separate issuer so it can't be used as a session.
- Authorisation checks prevent IDOR: students only see assignments targeted at their own group and can only add people to their own group.
- Privacy by design: teammates see names and student IDs only, never emails. "Add member" returns the same error whether a person doesn't exist or is already grouped, so it can't be used to discover accounts.
- Input: zod validation on every body and UUID param, parameterised SQL only, 10 KB body limit, OneDrive links restricted to https OneDrive/SharePoint hosts, links open with `noopener noreferrer`.
- Transport/headers: helmet, CSP and nosniff in nginx, rate limits (25 auth requests and 300 total per 15 min per IP), CORS allowlist, no stack traces in responses.
- Self-hosted fonts and no third-party scripts, analytics or trackers, so no user data leaves the stack. Docker containers run as non-root, secrets come from env only.

## Design decisions
- One group per student, so a confirmation always maps to exactly one group.
- Confirmation is per group (matches "group submits once") and is final.
- Palette: spruce, celadon, rose madder and citron, with a tick-strip progress motif used everywhere.

## Deployment
Frontend on Vercel/Netlify (root `frontend`, build `npm run build`, output `dist`, env `VITE_API_URL=https://<api-host>/api`). Backend on Render or Railway (root `backend`, start `npm start`) with Neon or Supabase Postgres (`DB_SSL=true`). Set the API's `CORS_ORIGIN` to the frontend URL and add that API origin to `connect-src` if you use the nginx image.
