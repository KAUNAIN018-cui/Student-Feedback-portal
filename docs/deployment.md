# Deployment: Supabase (PostgreSQL) + Render (app)

The app runs as one Render web service: Express serves the API under `/api` and the static frontend from `public/`. The database is a Supabase PostgreSQL project.

> Status: these steps have **not yet been run against a live deployment**. This note is removed once they have been verified.

## 1. Create the database (Supabase)

1. Sign in at <https://supabase.com> → **New project**. Pick a name (e.g. `student-feedback-portal`), a strong database password (store it in your password manager), and the region closest to your Render region.
2. When the project is ready, open **Connect** (top bar) → **Connection string** → **URI**.
3. Choose the **Session pooler** string (port `5432`, host `aws-0-<region>.pooler.supabase.com`). Render does not support IPv6, and Supabase's direct connection is IPv6-only, so use the pooler.
4. Replace `[YOUR-PASSWORD]` with the database password. This full string is your `DATABASE_URL`. It is a secret: never commit it.

You do not need to create tables by hand: the Render build runs `npm run migrate`.

## 2. Prepare the secrets

Run these locally (after `npm install`):

```powershell
# JWT_SECRET: 64 random bytes
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

```powershell
# ADMIN_PASSWORD_HASH for the admin account
node -e "console.log(require('bcryptjs').hashSync(process.argv[1], 10))" "your-admin-password"
```

## 3. Deploy the app (Render)

1. Push the repository to GitHub.
2. In <https://dashboard.render.com> → **New** → **Blueprint**, connect the GitHub repository. Render reads `render.yaml` and proposes one web service, `student-feedback-portal`.
3. Render asks for the variables marked `sync: false`:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Supabase session pooler URI from step 1 |
   | `JWT_SECRET` | random string from step 2 |
   | `ADMIN_EMAIL` | the admin's login email |
   | `ADMIN_PASSWORD_HASH` | hash from step 2 |
   | `CORS_ORIGIN` | the service's own URL, e.g. `https://student-feedback-portal.onrender.com` (you can set it after the first deploy, then redeploy) |

   `PORT` is set by Render automatically.
4. **Apply**. The build runs `npm ci && npm run migrate`, then starts `npm start`. Render marks the service live once `GET /api/health` answers.

## 3b. Or deploy on Vercel

`vercel.json` serves `public/` from Vercel's CDN (with the same security headers Helmet sends) and routes `/api/*` to `api/index.js`, which runs the same Express app as a serverless function.

1. Run the migrations once against the production database: put the Supabase session pooler URI in `.env` as `DATABASE_URL`, then `npm run migrate`. The function does not migrate on its own.
2. In <https://vercel.com/new>, import the GitHub repository. Leave the framework preset as **Other**; `vercel.json` sets the rest.
3. In **Settings → Environment Variables** (Production), add the same five variables as in the Render table, plus `NODE_ENV=production`. `CORS_ORIGIN` is the Vercel URL, e.g. `https://student-feedback-portal.vercel.app`.
4. Redeploy so the function picks up the variables. Every push to `main` redeploys.

Rate limits are kept in memory per function instance, so on Vercel they are looser than on a single Render server.

## 4. Verify

```powershell
curl.exe https://<your-service>.onrender.com/api/health
```

Then open the site, submit a feedback, edit and delete it, send a contact message, and log in at `/admin.html` to see the message.

## Notes

- **Free plan**: the service sleeps after ~15 minutes idle; the first request after that takes up to a minute. Supabase free projects pause after a week without activity; resume them from the dashboard.
- **Redeploys** happen on every push to `main` (Render auto-deploy). Migrations run on each build and must be safe to re-run.
- **Rotating the admin password**: generate a new hash, update `ADMIN_PASSWORD_HASH` in Render, and redeploy.
