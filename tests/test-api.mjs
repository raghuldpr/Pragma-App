import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(300);
  }
  throw new Error('Wrangler dev server did not start within timeout');
}

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  assert(setCookie, 'Expected Set-Cookie header');
  assert(setCookie.includes('HttpOnly'), 'Session cookie must be HttpOnly');
  assert(setCookie.includes('SameSite=Lax'), 'Session cookie must include SameSite=Lax');
  return setCookie.split(';')[0];
}

const wranglerBin = path.join(rootDir, 'node_modules', '.bin', 'wrangler');
const proc = spawn(wranglerBin, ['dev', '--local', '--port', String(PORT)], {
  cwd: rootDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let logs = '';
proc.stdout.on('data', (d) => { logs += d.toString(); });
proc.stderr.on('data', (d) => { logs += d.toString(); });

try {
  await waitForServer();

  // 1. Health & Static Assets
  const healthRes = await fetch(`${BASE}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.success, true);
  assert.equal(health.database, 'connected');
  assert.equal(health.wasm, 'ready');

  const indexRes = await fetch(`${BASE}/`);
  assert.equal(indexRes.status, 200);
  const indexHtml = await indexRes.text();
  assert(indexHtml.includes('PRAGMA'), 'Index page must include PRAGMA branding');

  // 2. Unauthorized access rejection
  const unauthRes = await fetch(`${BASE}/api/tasks`);
  assert.equal(unauthRes.status, 401);

  // 3. Registration & validation
  const suffix = Date.now();
  const userAEmail = `alice.${suffix}@gmail.com`;
  const userBEmail = `bob.${suffix}@gmail.com`;

  const badReg = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: 'A', email: 'bad', password: '123' }),
  });
  assert.equal(badReg.status, 400);

  const regA = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: 'Alice Pragma', email: userAEmail, password: 'Password123!' }),
  });
  assert.equal(regA.status, 201);

  // Duplicate registration prevention
  const dupRegA = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: 'Alice Pragma', email: userAEmail, password: 'Password123!' }),
  });
  assert.equal(dupRegA.status, 409);

  // 4. Login rejection & success
  const badLogin = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userAEmail, password: 'WrongPassword' }),
  });
  assert.equal(badLogin.status, 401);

  const loginA = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userAEmail, password: 'Password123!' }),
  });
  assert.equal(loginA.status, 200);
  const cookieA = extractCookie(loginA);

  const meA = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookieA } });
  assert.equal(meA.status, 200);
  const meAJson = await meA.json();
  assert.equal(meAJson.user.email, userAEmail);

  // 5. Task creation, overdue & today classification
  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);

  const createOverdue = await fetch(`${BASE}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      title: 'Overdue high task',
      description: 'Submit C capstone report',
      category: 'work',
      priority: 3,
      due_date: yesterday,
    }),
  });
  assert.equal(createOverdue.status, 201);
  const task1 = (await createOverdue.json()).task;
  assert.equal(task1.is_overdue, true);

  const createToday = await fetch(`${BASE}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      title: 'Today medium task',
      category: 'learning',
      priority: 2,
      due_date: todayStr,
    }),
  });
  assert.equal(createToday.status, 201);
  const task2 = (await createToday.json()).task;
  assert.equal(task2.is_due_today, true);

  // 6. Filtering & searching
  const listOverdue = await fetch(`${BASE}/api/tasks?filter=overdue`, {
    headers: { Cookie: cookieA },
  });
  const overdueJson = await listOverdue.json();
  assert.equal(overdueJson.count, 1);
  assert.equal(overdueJson.tasks[0].id, task1.id);

  const searchRes = await fetch(`${BASE}/api/tasks?q=capstone`, {
    headers: { Cookie: cookieA },
  });
  const searchJson = await searchRes.json();
  assert.equal(searchJson.count, 1);

  // 7. Edit & status toggle (complete -> reopen)
  const editRes = await fetch(`${BASE}/api/tasks/${task2.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ title: 'Updated today task', priority: 1 }),
  });
  assert.equal(editRes.status, 200);
  assert.equal((await editRes.json()).task.title, 'Updated today task');

  const doneRes = await fetch(`${BASE}/api/tasks/${task2.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ status: 'done' }),
  });
  assert.equal(doneRes.status, 200);
  assert.equal((await doneRes.json()).task.status, 'done');

  // 8. Dashboard stats from C/Wasm
  const statsRes = await fetch(`${BASE}/api/tasks/stats`, {
    headers: { Cookie: cookieA },
  });
  assert.equal(statsRes.status, 200);
  const { stats } = await statsRes.json();
  assert.equal(stats.total, 2);
  assert.equal(stats.done, 1);
  assert.equal(stats.pending, 1);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.urgent, 1);
  assert.equal(stats.completion_pct, 50);

  // Reopen task2
  const reopenRes = await fetch(`${BASE}/api/tasks/${task2.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ status: 'pending' }),
  });
  assert.equal(reopenRes.status, 200);
  assert.equal((await reopenRes.json()).task.status, 'pending');

  // 9. Cross-user isolation
  await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: 'Bob Isolated', email: userBEmail, password: 'Password123!' }),
  });
  const loginB = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userBEmail, password: 'Password123!' }),
  });
  const cookieB = extractCookie(loginB);

  const listB = await fetch(`${BASE}/api/tasks`, { headers: { Cookie: cookieB } });
  assert.equal((await listB.json()).count, 0);

  const hijackGet = await fetch(`${BASE}/api/tasks/${task1.id}`, { headers: { Cookie: cookieB } });
  assert.equal(hijackGet.status, 404);

  const hijackDel = await fetch(`${BASE}/api/tasks/${task1.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieB },
  });
  assert.equal(hijackDel.status, 404);

  // 10. Delete & Logout
  const delA = await fetch(`${BASE}/api/tasks/${task1.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieA },
  });
  assert.equal(delA.status, 200);

  const logoutA = await fetch(`${BASE}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookieA },
  });
  assert.equal(logoutA.status, 200);

  const meAfterLogout = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookieA } });
  assert.equal(meAfterLogout.status, 401);

  console.log('All PRAGMA end-to-end API, D1, Wasm, and isolation tests passed!');
} catch (err) {
  console.error('API test failed:', err);
  console.error('Wrangler logs:\n', logs);
  process.exitCode = 1;
} finally {
  proc.kill('SIGTERM');
}
