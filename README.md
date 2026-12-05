# Student Feedback Portal

**Anonymous course feedback that students can actually trust: post it in seconds, edit or remove only your own, and let the admin read what matters.**

| Home | Browse feedback |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Feedback list with search, rating filter and sort](docs/screenshots/feedback-list.png) |
| **Admin dashboard** | **Contact** |
| ![Admin dashboard with contact messages and feedback moderation](docs/screenshots/admin.png) | ![Contact form](docs/screenshots/contact.png) |

<img src="docs/screenshots/mobile.png" alt="Mobile view" width="280">

## Problem

Course feedback is usually collected on paper or in long forms that students skip, and the results disappear into a spreadsheet nobody else sees. Students want a quick, anonymous way to rate a course and read what others said. They also want to be sure nobody else can change their feedback.

## Objectives

- Let a student submit feedback on a course and instructor in under a minute, with no account.
- Let everyone browse, search, filter and sort feedback.
- Let the author, and only the author, edit or delete their own feedback.
- Give one administrator a protected view of contact messages and the power to moderate feedback.
- Ship it as a real deployed web application with tests and CI.

## Features

- Submit feedback: name, course, instructor, rating from 1 to 5, and text of 10–1000 characters, validated in the browser and on the server.
- Browse feedback with search, rating filter, sorting (newest, oldest, highest, lowest rating) and pagination.
- Live statistics: total feedback count and average rating.
- Edit and delete your own feedback with no account. The server returns a one-time edit token, which your browser keeps.
- Favorites, kept in your browser (localStorage).
- Contact form with subject categories and a newsletter opt-in.
- Admin dashboard (`/admin.html`, JWT login): read contact messages, search and delete any feedback. The API also lets the admin edit any feedback.
- Hardened API: Helmet security headers with a strict Content Security Policy, CORS allow-list, 10 kB body limit, rate limits (20 writes and 10 login attempts per IP per 15 minutes), bcrypt-hashed admin password, edit tokens stored only as SHA-256 hashes.
- Responsive layout for mobile and desktop.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (Fetch API) |
| Backend | Node.js, Express |
| Database | PostgreSQL (Supabase in production, local Postgres in development) |
| Auth | JWT for the admin; per-item edit tokens for anonymous authors |
| Testing | Playwright (end-to-end, desktop and mobile), API tests with the built-in `node:test` runner, ESLint |
| CI/CD | GitHub Actions; Render (app) + Supabase (database) |

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>HTML/CSS/JS<br/>localStorage: edit tokens, favorites"]
    subgraph Render["Render web service"]
        E["Express app"]
        S["Static files<br/>public/"]
        A["REST API<br/>/api/*"]
        E --> S
        E --> A
    end
    D[("PostgreSQL<br/>Supabase")]
    B -- "GET pages" --> S
    B -- "JSON over HTTPS<br/>X-Edit-Token / Bearer JWT" --> A
    A -- "parameterised SQL" --> D
```

One Express process serves both the frontend and the API, so the browser talks to a single origin.

## Folder structure

```
.
├── public/              Frontend: HTML pages, css/, js/
├── server/              Express app: routes/, validation, auth, errors, test/
├── db/                  migrate.js, migrations/, seed.sql, queries.sql
├── e2e/                 Playwright end-to-end tests
├── docs/                Deployment guide
├── .github/workflows/   CI pipeline
├── docker-compose.yml   Local PostgreSQL
├── render.yaml          Render deployment blueprint
└── .env.example         Environment variable template
```

## Getting started

### Prerequisites

- Node.js 22.9 or newer
- PostgreSQL 14+ (local install, or `docker compose up -d` using the included `docker-compose.yml`)

### Run locally

```powershell
git clone https://github.com/<your-username>/student-feedback-portal.git
```

```powershell
cd student-feedback-portal
```

```powershell
npm install
```

```powershell
Copy-Item .env.example .env
```

Fill in `.env` (see below), then:

```powershell
npm run migrate
```

```powershell
npm start
```

Open <http://localhost:3000>.

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string, e.g. `postgres://postgres:postgres@localhost:5432/feedback_portal` |
| `JWT_SECRET` | yes | Long random string used to sign admin tokens |
| `ADMIN_EMAIL` | yes | Admin login email |
| `ADMIN_PASSWORD_HASH` | yes | Hash of the admin password (bcrypt hash; see [docs/deployment.md](docs/deployment.md#2-prepare-the-secrets)) |
| `CORS_ORIGIN` | yes | Allowed browser origin, e.g. `http://localhost:3000` |
| `PORT` | no | HTTP port (default `3000`) |

Never commit `.env`; only `.env.example` belongs in git.

## API

Base path: `/api`. Requests and responses are JSON. Errors look like `{"error": {"message": "...", "fields": {...}}}` with a matching HTTP status.

A feedback item:

```json
{
  "id": "…",
  "fullName": "Ayesha Khan",
  "courseName": "Web Technologies",
  "instructorName": "Dr. Ahmed",
  "rating": 5,
  "feedback": "Clear lectures and useful labs.",
  "createdAt": "2026-12-05T10:00:00.000Z",
  "updatedAt": "2026-12-05T10:00:00.000Z"
}
```

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | – | Liveness check |
| GET | `/api/feedback` | – | List feedback. Query: `search`, `rating` (1–5), `sort` (`newest`, `oldest`, `rating-high`, `rating-low`), `page`, `limit`. Returns `{items, total}` |
| GET | `/api/feedback/stats` | – | `{total, averageRating}` |
| POST | `/api/feedback` | – | Create feedback. Returns `201 {item, editToken}`; the token is shown only once |
| PUT | `/api/feedback/:id` | `X-Edit-Token` or admin | Update feedback |
| DELETE | `/api/feedback/:id` | `X-Edit-Token` or admin | Delete feedback |
| POST | `/api/contact` | – | `{firstName, lastName, email, phone?, subject, message, newsletter}`; `subject` is one of `general`, `support`, `feedback`, `partnership`, `bug`, `feature`, `other`. Returns `201` |
| GET | `/api/contact` | admin | List contact messages |
| POST | `/api/auth/login` | – | `{email, password}` → `{token}` |

Admin requests send `Authorization: Bearer <token>`.

## Testing

```powershell
npm run lint
```

```powershell
npm test
```

```powershell
npx playwright install chromium
```

```powershell
npm run test:e2e
```

The end-to-end suite (`e2e/`) runs each test on a desktop and a mobile (Pixel 5) viewport. It covers submitting and listing feedback, validation, search, filter and sort, editing and deleting your own feedback, being refused on someone else's (in the UI and the API), favorites, HTML escaping, the contact form, and the admin login and contact list. Admin tests need `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` to match the server's admin.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, migrations, API tests and the end-to-end suite against a PostgreSQL service on every push and pull request.

Results of the last local run (5 December 2026, Node 24, PostgreSQL 16.16):

| Check | Result |
|---|---|
| `npm run lint` | passed, no errors |
| `npm test` (API) | 93 / 93 passed |
| `npm run test:e2e` (Chrome, desktop + Pixel 5) | 41 passed, 1 skipped (the mobile-menu test is skipped on desktop by design) |
| `npm audit` | 0 vulnerabilities |

The e2e run starts the app through `e2e/start-server.js`, which turns rate limiting off (the suite makes more writes than one IP may). To use an installed Chrome instead of downloading Playwright's Chromium, set `E2E_CHANNEL=chrome`.

## Deployment

The app deploys to **Vercel** (`vercel.json`: static pages on the CDN, the Express API as a serverless function in `api/index.js`) or to **Render** (one web service, `render.yaml`), with a **Supabase** PostgreSQL database. Step-by-step guide for both: [docs/deployment.md](docs/deployment.md).

## Future work

- Admin dashboard for feedback moderation and statistics charts.
- CAPTCHA on public forms.
- Student accounts (e.g. university SSO) for verified feedback.
- Email notifications for new contact messages.
- Export feedback to CSV.

## License

[MIT](LICENSE)
