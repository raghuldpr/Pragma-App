import type { Env } from './types.ts';
import { getAuthenticatedUser } from './auth/session.ts';
import { handleLogin, handleLogout, handleMe, handleRegister } from './routes/auth.ts';
import {
  handleCreateTask,
  handleDeleteTask,
  handleGetTask,
  handleListTasks,
  handlePatchTaskStatus,
  handleTaskStats,
  handleUpdateTask,
} from './routes/tasks.ts';
import { applySecurityHeaders, jsonError, jsonOk } from './utils/http.ts';
import { isWasmReady } from './utils/wasmCore.ts';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    try {
      if (pathname.startsWith('/api/')) {
        // Health check
        if (pathname === '/api/health' && method === 'GET') {
          const dbCheck = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
          const wasmOk = await isWasmReady();
          return jsonOk({
            status: 'healthy',
            app: env.APP_NAME || 'PRAGMA',
            database: dbCheck?.ok === 1 ? 'connected' : 'error',
            wasm: wasmOk ? 'ready' : 'error',
            timestamp: new Date().toISOString(),
          });
        }

        // Public Auth routes
        if (pathname === '/api/auth/register' && method === 'POST') {
          return handleRegister(request, env);
        }
        if (pathname === '/api/auth/login' && method === 'POST') {
          return handleLogin(request, env);
        }
        if (pathname === '/api/auth/logout' && method === 'POST') {
          return handleLogout(request, env);
        }
        if (pathname === '/api/auth/me' && method === 'GET') {
          return handleMe(request, env);
        }

        // Protected Task routes
        if (pathname === '/api/tasks/stats' && method === 'GET') {
          const user = await getAuthenticatedUser(request, env);
          if (!user) return jsonError('Unauthorized', 401);
          return handleTaskStats(env, user);
        }

        if (pathname === '/api/tasks') {
          const user = await getAuthenticatedUser(request, env);
          if (!user) return jsonError('Unauthorized', 401);
          if (method === 'GET') return handleListTasks(request, env, user);
          if (method === 'POST') return handleCreateTask(request, env, user);
          return jsonError('Method not allowed', 405);
        }

        const statusMatch = pathname.match(/^\/api\/tasks\/(\d+)\/status$/);
        if (statusMatch) {
          const user = await getAuthenticatedUser(request, env);
          if (!user) return jsonError('Unauthorized', 401);
          if (method === 'PATCH') {
            return handlePatchTaskStatus(request, env, user, statusMatch[1]);
          }
          return jsonError('Method not allowed', 405);
        }

        const taskIdMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
        if (taskIdMatch) {
          const user = await getAuthenticatedUser(request, env);
          if (!user) return jsonError('Unauthorized', 401);
          if (method === 'GET') return handleGetTask(env, user, taskIdMatch[1]);
          if (method === 'PUT') return handleUpdateTask(request, env, user, taskIdMatch[1]);
          if (method === 'DELETE') return handleDeleteTask(env, user, taskIdMatch[1]);
          return jsonError('Method not allowed', 405);
        }

        return jsonError('Endpoint not found', 404);
      }

      // Static frontend assets served by Cloudflare Workers Assets
      const assetRes = await env.ASSETS.fetch(request);
      const headers = new Headers(assetRes.headers);
      applySecurityHeaders(headers);
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    } catch (err) {
      console.error('Unhandled Worker error:', err);
      return jsonError('Internal server error', 500);
    }
  },
};
