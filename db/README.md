# Database

PostgreSQL 16: a local container in development, Supabase in production.

| File | What it is |
|---|---|
| `migrations/*.sql` | Schema changes, applied once each in filename order |
| `migrate.js` | Migration runner (`migrate(pool)` for the server, or a CLI) |
| `seed.sql` | Sample rows for **local development only** |
| `queries.sql` | The tested SQL for each API endpoint |

## Schema

```
feedback                                   contact_messages
──────────────────────────────────────     ──────────────────────────────────────
id               integer PK (identity)     id          integer PK (identity)
full_name        text   1-100 chars        first_name  text   1-100 chars
course_name      text   1-150 chars        last_name   text   1-100 chars
instructor_name  text   1-100 chars        email       text   ≤254, contains @
rating           smallint 1-5              phone       text   ≤30, nullable
feedback         text   10-1000 chars      subject     general|support|feedback|
edit_token_hash  text   sha-256 hex                    partnership|bug|feature|other
created_at       timestamptz               message     text   1-5000 chars
updated_at       timestamptz (trigger)     newsletter  boolean
                                           created_at  timestamptz

schema_migrations (name PK, applied_at), written by migrate.js
```

There are no foreign keys: the two tables are independent.

- **Edit tokens.** `POST /api/feedback` makes a random token, returns it once, and stores only
  `sha256(token)` as hex. A CHECK only accepts a 64-character hex digest, so a raw token
  cannot be stored by mistake. The server hashes the token in Node before any SQL:
  `crypto.createHash('sha256').update(token).digest('hex')`. Plain SHA-256 is enough here
  (no bcrypt) because the token is 32 random bytes, not a password a person chose.
- **`updated_at`** is set by a trigger on every UPDATE.
- **Indexes**
  - `(created_at, id)` for the newest and oldest sorts.
  - `(rating, created_at)` for the rating filter.
  - A `pg_trgm` GIN index over `full_name || ' ' || course_name || ' ' || instructor_name || ' ' || feedback`.
    It lets the contract's "search anywhere" (`ILIKE '%term%'`) use an index instead of
    reading every row, and it matches partial words. A `tsvector` index only matches whole
    words, so it was not used. The list query has to use this exact expression for the
    index to apply. `EXPLAIN` shows a `Bitmap Index Scan on feedback_search_trgm_idx`.
- `id` is `integer` rather than `bigint` so node-postgres returns it as a JS number.
  `count(*)` is cast to `::int` and the average rating to `::float8` for the same reason.

## Running it locally

```powershell
docker compose up -d
$env:DATABASE_URL = "postgres://sfp_dev:sfp_dev_password@localhost:5432/student_feedback_portal"
node db/migrate.js          # apply migrations (safe to repeat)
node db/migrate.js --seed   # + load seed.sql (refused when NODE_ENV=production)
```

The credentials in `docker-compose.yml` are dev-only defaults. To change them, set
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` or `POSTGRES_PORT` in the
environment. The port is published on 127.0.0.1 only. Run `docker compose down -v` to wipe the data.

The seed adds 5 feedback rows marked `(dev seed)`, all with the edit token `dev-seed-token`,
and 1 contact message. Running it again replaces those rows and leaves everything else.

From the server, run the migrations at startup with the same pool the app uses:

```js
const { migrate } = require('../db/migrate');
await migrate(pool); // returns the list of files it applied
```

Each migration runs in a transaction. A failed migration rolls back and throws
`migration <file> failed: ...`. A `pg_advisory_lock` stops two instances that start
together from running migrations at the same time.

To add a migration, create `db/migrations/002_<what>.sql`. Never edit a migration that
has already been applied anywhere.

## Queries

`queries.sql` holds one named block per endpoint (`-- name: feedback_list_items` and so
on). Each block uses `$n` parameters and returns camelCase column names that match the
API. Notes:

- **List:** `search` and `rating` are passed as `NULL` when not given. The query escapes
  `%`, `_` and `\` in the search text, so the user's text is matched literally. `sort`
  is a parameter (`newest` | `oldest` | `rating-high` | `rating-low`), so no SQL is
  built from strings. Run `feedback_list_count` and `feedback_list_items` with the same
  filters to get `{items, total}`.
- **Update or delete:** use `*_with_token` with the token's hash, or `*_admin` after the
  admin JWT has been checked. If no row comes back, `feedback_exists` tells a wrong
  token (403) apart from an unknown id (404).

## Production (Supabase)

1. In the Supabase dashboard, open **Connect** and copy the **Session pooler** connection
   string. It looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   Use the session pooler on port 5432 because:
   - Render only has IPv4, and the direct `db.<ref>.supabase.co` host is IPv6.
   - The transaction pooler on port 6543 breaks the runner's advisory lock and prepared statements.
2. Set that string as `DATABASE_URL` in Render's environment variables, never in a
   committed file. Supabase requires TLS. Supabase's CA certificate (dashboard → Database
   → SSL) can be added with `?sslmode=verify-full&sslrootcert=<path-to-ca.crt>`. The pg
   pool's `ssl` option works too.
3. The server calls `migrate(pool)` at boot. `pg_trgm` is available on Supabase, so the
   migration needs no manual steps.
4. **Never run `--seed` against Supabase.** The runner refuses when `NODE_ENV=production`.
