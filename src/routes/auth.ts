import type { Env } from '../types.ts';
import { hashPassword, verifyPassword } from '../auth/crypto.ts';
import {
  checkRateLimit,
  cleanupExpiredSessions,
  createSession,
  deleteSessionByToken,
  extractSessionToken,
  getAuthenticatedUser,
} from '../auth/session.ts';
import { createUser, findUserByEmail, updateLastLogin } from '../database/queries.ts';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  jsonError,
  jsonOk,
  readJsonBody,
} from '../utils/http.ts';
import {
  sanitizeText,
  validateEmail,
  validateFullName,
  validatePassword,
} from '../utils/wasmCore.ts';

interface RegisterBody {
  full_name?: string;
  email?: string;
  gmail?: string;
  password?: string;
}

interface LoginBody {
  email?: string;
  gmail?: string;
  password?: string;
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'local';
}

export async function handleRegister(request: Request, env: Env): Promise<Response> {
  const rl = await checkRateLimit(env.DB, `register:${clientIp(request)}`, 20, 300);
  if (!rl.allowed) {
    return jsonError('Too many registration attempts. Please try again later.', 429);
  }

  const body = await readJsonBody<RegisterBody>(request);
  if (!body) return jsonError('Invalid request body', 400);

  const rawName = String(body.full_name ?? '');
  const rawEmail = String(body.email ?? body.gmail ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  const fullName = await sanitizeText(rawName, 120);

  if (!(await validateFullName(fullName))) {
    return jsonError('Full name must be between 2 and 120 characters', 400);
  }
  if (!(await validateEmail(rawEmail))) {
    return jsonError('Please enter a valid email address', 400);
  }
  if (!(await validatePassword(password))) {
    return jsonError('Password must be at least 8 characters', 400);
  }

  const existing = await findUserByEmail(env.DB, rawEmail);
  if (existing) {
    return jsonError('An account with this email already exists', 409);
  }

  const { hash, salt } = await hashPassword(password);
  const userId = await createUser(env.DB, fullName, rawEmail, hash, salt);

  return jsonOk(
    {
      message: 'Account created! Please sign in.',
      user: { id: userId, full_name: fullName, email: rawEmail },
    },
    201
  );
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  const rl = await checkRateLimit(env.DB, `login:${clientIp(request)}`, 30, 300);
  if (!rl.allowed) {
    return jsonError('Too many login attempts. Please wait a few minutes.', 429);
  }

  const body = await readJsonBody<LoginBody>(request);
  if (!body) return jsonError('Invalid request body', 400);

  const email = String(body.email ?? body.gmail ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (!(await validateEmail(email)) || !password) {
    return jsonError('Email and password are required', 400);
  }

  const user = await findUserByEmail(env.DB, email);
  if (!user || user.is_active !== 1) {
    return jsonError('Invalid email or password', 401);
  }

  const valid = await verifyPassword(password, user.password_hash, user.password_salt);
  if (!valid) {
    return jsonError('Invalid email or password', 401);
  }

  await cleanupExpiredSessions(env.DB);
  const ttlHours = Number(env.SESSION_TTL_HOURS || '24') || 24;
  const session = await createSession(env.DB, user.id, ttlHours, env.SESSION_SECRET ?? '');
  await updateLastLogin(env.DB, user.id);

  const cookie = buildSessionCookie(session.rawToken, session.maxAgeSeconds, request.url);

  return jsonOk(
    {
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
      },
      expires_at: session.expiresAt,
    },
    200,
    cookie
  );
}

export async function handleLogout(request: Request, env: Env): Promise<Response> {
  const token = extractSessionToken(request);
  if (token) {
    await deleteSessionByToken(env.DB, token, env.SESSION_SECRET ?? '');
  }
  const clearCookie = buildClearSessionCookie(request.url);
  return jsonOk({ message: 'Logged out' }, 200, clearCookie);
}

export async function handleMe(request: Request, env: Env): Promise<Response> {
  const user = await getAuthenticatedUser(request, env);
  if (!user) {
    return jsonError('Unauthorized', 401);
  }
  return jsonOk({ user });
}
