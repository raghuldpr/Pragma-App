# PRAGMA — A Secure and Lightweight Web-Based Task Management System

**Live Production URL**: https://pragma.innovatexcrew.workers.dev

**PRAGMA** is a full-stack task management system modernized from its original C + Apache CGI + MySQL + XAMPP + Ngrok architecture to run natively on **Cloudflare Workers**, **C compiled to WebAssembly (Wasm)**, and **Cloudflare D1**, while preserving the original PRAGMA editorial visual identity.

---

## Features

- **Authentication & Security**
  - User registration and login with full name, email, and password validation (performed in C/Wasm)
  - Duplicate account prevention (case-insensitive unique email constraint)
  - PBKDF2-SHA256 password hashing (100,000 iterations, 16-byte random salt via Web Crypto API)
  - Cryptographically secure 32-byte session tokens stored as SHA-256 hashes in D1
  - `HttpOnly`, `SameSite=Lax` (and `Secure` on HTTPS) session cookies with automatic expiration
  - D1-backed authentication rate limiting and strict user-specific data isolation
- **Task Management**
  - Create, view, edit, and delete tasks (with confirmation modal)
  - Mark tasks completed or reopen completed tasks
  - High (`3`), Medium (`2`), and Low (`1`) priorities with color-coded left borders
  - Categories (`work`, `personal`, `health`, `finance`, `learning`, `other`)
  - Due dates with automatic overdue and due-today classification (computed in C/Wasm)
  - Filter by status (`All`, `Pending`, `Done`, `Urgent`, `Overdue`, `Today`), filter by category, search by keyword, and sort (`Priority`, `Due Date`, `Newest`)
- **Live Dashboard**
  - Real-time statistics computed by C/Wasm: Total, Completed, Pending, Urgent, Overdue, Due Today, and Completion Percentage progress bar
  - Responsive desktop sidebar and mobile navigation drawer

---

## Technology Stack

| Layer | Original PRAGMA | Modernized PRAGMA |
|---|---|---|
| Local Environment | XAMPP | Wrangler (`wrangler dev --local`) |
| Web Server | Apache HTTP Server | Cloudflare Workers + Workers Static Assets |
| Business Logic | Native CGI (`auth.exe`, `tasks.exe`) | Portable C (`c-core/*.c`) compiled to WebAssembly (`wasm/pragma_core.wasm`) |
| Database | Local MySQL 8.0 + `libmysql.dll` | Cloudflare D1 (`pragma-db`) with parameterized SQL |
| Password Hashing | XOR cipher | PBKDF2-SHA256 with per-user random salt |
| Public Tunnel | Ngrok | Cloudflare global edge deployment |
| Frontend | HTML5, CSS3, Vanilla JS | Preserved HTML5, CSS3, Vanilla JS (`Cormorant Garamond` + `DM Mono`) |

---

## System Architecture

```text
Browser (public/index.html, public/dashboard.html)
   │  HttpOnly Cookie (pragma_session) + JSON API
   ▼
Cloudflare Worker (src/worker.ts)
   ├── Static Assets (env.ASSETS -> public/)
   ├── Auth & Crypto (Web Crypto PBKDF2-SHA256, SHA-256 token hashing)
   ├── D1 Database (env.DB -> pragma-db)
   └── C Core WebAssembly (wasm/pragma_core.wasm)
         ├── Input validation & sanitization (validation.c, tasks.c)
         ├── Due-date & urgency classification (tasks.c)
         ├── Dashboard statistics (statistics.c)
         └── Task filtering & sorting (sorting.c)
```

---

## Database Schema

Defined in [`migrations/0001_init.sql`](migrations/0001_init.sql):

- **`users`**: `id`, `full_name`, `email` (UNIQUE COLLATE NOCASE), `password_hash`, `password_salt`, `is_active`, `last_login`, `created_at`, `updated_at`
- **`sessions`**: `id`, `user_id` (FK -> `users.id` ON DELETE CASCADE), `token_hash` (UNIQUE), `expires_at`, `created_at`
- **`tasks`**: `id`, `user_id` (FK -> `users.id` ON DELETE CASCADE), `title`, `description`, `category`, `priority` (1-3), `status` (`pending` | `done`), `due_date`, `created_at`, `updated_at`
- **`auth_rate_limits`**: `key`, `attempts`, `window_start`

---

## Local Setup & Startup

### Prerequisites
- [Node.js 20+ LTS](https://nodejs.org/)
- Optional (only if modifying `c-core/*.c`): Clang / WASI-SDK with `wasm32` target (a precompiled `wasm/pragma_core.wasm` is already included)

### Windows (Quick Start)
1. Run `setup.bat` to install dependencies, copy `.dev.vars`, and apply local D1 migrations.
2. Run `start.bat` to start the local server at `http://localhost:8787`.
3. Run `stop.bat` to stop the local server on port `8787`.

### macOS / Linux / Manual
```bash
npm install
npm run db:migrate:local
npm run start
```
Then open `http://localhost:8787`.

---

## Testing

```bash
npm test
```

This runs the full verification pipeline:
1. `npm run test:c` — Compiles `c-core/*.c` natively with `gcc -Wall -Wextra -Werror` and runs `tests/test_c_core.c`
2. `npm run build:wasm` — Compiles `c-core/*.c` to `wasm/pragma_core.wasm`
3. `npm run test:wasm` — Loads `wasm/pragma_core.wasm` in Node.js and verifies zero imports + all exported C functions
4. `npm run typecheck` — Runs `tsc --noEmit`
5. `npm run test:api` — Starts `wrangler dev --local`, verifies `/api/health`, auth, cookies, task CRUD, C/Wasm stats, filtering, and cross-user isolation

---

## Cloudflare Deployment

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for step-by-step instructions to create `pragma-db`, apply remote migrations, and deploy to Cloudflare Workers on the free tier.

---

## Attribution & License

- **Original PRAGMA Application**: [raghuldpr/Pragma-A-Productivity-Website](https://github.com/raghuldpr/Pragma-A-Productivity-Website) (MIT License, Raghul D)
- **C REST API Reference**: [TrisH0x2A/restapi-c-sqlite](https://github.com/TrisH0x2A/restapi-c-sqlite) (MIT License, dexter)
- See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`LICENSE`](LICENSE).
