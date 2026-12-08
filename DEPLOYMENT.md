# PRAGMA — Cloudflare Deployment Guide

This guide explains how to deploy PRAGMA to Cloudflare Workers and Cloudflare D1 within Cloudflare's **Free Tier** limits.

---

## 1. Prerequisites

- A [Cloudflare account](https://dash.cloudflare.com/sign-up) (free plan)
- Node.js 20+ installed locally
- Wrangler authenticated with your Cloudflare account:
  ```bash
  npx wrangler login
  ```

---

## 2. Create the Cloudflare D1 Database

Run:
```bash
npx wrangler d1 create pragma-db
```

Wrangler will output a `database_id` UUID, for example:
```jsonc
{
  "binding": "DB",
  "database_name": "pragma-db",
  "database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
}
```

Open `wrangler.jsonc` and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with your actual `database_id`.

---

## 3. Apply Remote Database Migrations

Apply `migrations/0001_init.sql` to your production D1 database:
```bash
npm run db:migrate:remote
```

Verify the tables were created:
```bash
npx wrangler d1 execute pragma-db --remote --command "SELECT name FROM sqlite_master WHERE type='table';"
```

---

## 4. (Optional) Configure Session Secret Pepper

For additional session token hardening in production, set a random secret in Cloudflare (never commit this to Git):
```bash
npx wrangler secret put SESSION_SECRET
```

---

## 5. Deploy the Worker & Static Assets

```bash
npm run deploy
```

Wrangler bundles `src/worker.ts`, `wasm/pragma_core.wasm`, and the `public/` static assets directory, publishing the application to:
- **Production URL**: `https://pragma.innovatexcrew.workers.dev`
- **Worker Name**: `pragma`
- **D1 Database**: `pragma-db` (`39cab171-1dcb-4f21-be1d-12acbf981857`)

---

## 6. Verify Production Endpoints

1. Check health:
   ```bash
   curl https://pragma-task-manager.<your-subdomain>.workers.dev/api/health
   ```
   Expected response:
   ```json
   {"success":true,"status":"healthy","app":"PRAGMA","database":"connected","wasm":"ready"}
   ```
2. Open the Workers URL in your browser, register an account, sign in, and create/update/complete/delete a task.

---

## 7. Connecting GitHub for Automatic Deployments (Cloudflare Dashboard)

1. Push this project to a new GitHub repository (do **not** commit `.dev.vars`, `.wrangler/`, or `node_modules/`).
2. In the **Cloudflare Dashboard**, go to **Workers & Pages** → **Create** → **Import a repository**.
3. Select your PRAGMA repository and set:
   - **Build command**: `npm ci` (since `wasm/pragma_core.wasm` is prebuilt, or `npm ci && npm run build:wasm` if Clang is available)
   - **Deploy command**: `npx wrangler deploy`
4. Ensure your `DB` D1 binding (`pragma-db`) is linked in the Worker's **Settings → Bindings**.

---

## 8. Troubleshooting

- **`Error: D1_ERROR: no such table: users`**: You forgot to run `npm run db:migrate:remote`.
- **`database_id` invalid**: Ensure `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.jsonc` is replaced with the UUID from `wrangler d1 create pragma-db`.
- **401 Unauthorized on `/api/tasks`**: Ensure cookies are enabled and you are accessing the app over HTTPS in production (or `http://localhost:8787` locally).
