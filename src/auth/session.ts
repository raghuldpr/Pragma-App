import type { AuthUser, Env } from '../types.ts';
import { parseCookies, SESSION_COOKIE_NAME } from '../utils/http.ts';
import { generateSessionToken, sha256Hex } from './crypto.ts';

function toSqliteUtcDatetime(date: Date): string {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

export function extractSessionToken(request: Request): string | null {
  const cookies = parseCookies(request.headers.get('Cookie'));
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  return null;
}

export async function createSession(
  db: D1Database,
  userId: number,
  ttlHours: number,
  secretPepper = ''
): Promise<{ rawToken: string; expiresAt: string; maxAgeSeconds: number }> {
  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken + secretPepper);
  const maxAgeSeconds = Math.max(3600, ttlHours * 3600);
  const expiresAt = toSqliteUtcDatetime(new Date(Date.now() + maxAgeSeconds * 1000));

  await db
    .prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)')
    .bind(userId, tokenHash, expiresAt)
    .run();

  return { rawToken, expiresAt, maxAgeSeconds };
}

export async function getAuthenticatedUser(
  request: Request,
  env: Env
): Promise<AuthUser | null> {
  const rawToken = extractSessionToken(request);
  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = await sha256Hex(rawToken + (env.SESSION_SECRET ?? ''));
  const row = await env.DB.prepare(
    `SELECT u.id, u.full_name, u.email
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.expires_at > datetime('now')
       AND u.is_active = 1
     LIMIT 1`
  )
    .bind(tokenHash)
    .first<AuthUser>();

  return row ?? null;
}

export async function deleteSessionByToken(
  db: D1Database,
  rawToken: string,
  secretPepper = ''
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken + secretPepper);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function cleanupExpiredSessions(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
}

export async function checkRateLimit(
  db: D1Database,
  key: string,
  maxAttempts = 20,
  windowSeconds = 300
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await db
    .prepare('SELECT attempts, window_start FROM auth_rate_limits WHERE key = ?')
    .bind(key)
    .first<{ attempts: number; window_start: number }>();

  if (!existing || nowSec - existing.window_start >= windowSeconds) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (key, attempts, window_start)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET attempts = 1, window_start = excluded.window_start`
      )
      .bind(key, nowSec)
      .run();
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.attempts >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, windowSeconds - (nowSec - existing.window_start));
    return { allowed: false, retryAfterSeconds };
  }

  await db
    .prepare('UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE key = ?')
    .bind(key)
    .run();

  return { allowed: true, retryAfterSeconds: 0 };
}
