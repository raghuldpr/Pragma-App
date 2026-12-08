import type { AuthUser, Env } from '../types.ts';
import {
  deleteUserTask,
  getUserTaskById,
  insertTask,
  listUserTasks,
  updateUserTask,
  updateUserTaskStatus,
} from '../database/queries.ts';
import { jsonError, jsonOk, readJsonBody } from '../utils/http.ts';
import {
  computeDashboardStats,
  filterAndSortTasks,
  normalizeCategory,
  normalizePriority,
  parseDateYYYYMMDD,
  sanitizeText,
  validateStatus,
  validateTaskDescription,
  validateTaskTitle,
} from '../utils/wasmCore.ts';

interface TaskInputBody {
  title?: string;
  description?: string;
  category?: string;
  priority?: number | string;
  status?: string;
  due_date?: string | null;
}

function parseTaskId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) return null;
  const n = Number(rawId);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function handleListTasks(
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  const url = new URL(request.url);
  const filter = url.searchParams.get('filter') || 'all';
  const sort = url.searchParams.get('sort') || 'priority';
  const category = url.searchParams.get('category') || 'all';
  const query = (url.searchParams.get('q') || '').trim().toLowerCase();

  const rows = await listUserTasks(env.DB, user.id);

  // Filter & sort via C/WebAssembly core
  let tasks = await filterAndSortTasks(rows, filter, sort, category);

  if (query.length > 0) {
    tasks = tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.description.toLowerCase().includes(query) ||
        t.category.toLowerCase().includes(query)
    );
  }

  return jsonOk({
    count: tasks.length,
    tasks,
  });
}

export async function handleGetTask(
  env: Env,
  user: AuthUser,
  rawId: string
): Promise<Response> {
  const taskId = parseTaskId(rawId);
  if (!taskId) return jsonError('Invalid task ID', 400);

  const task = await getUserTaskById(env.DB, user.id, taskId);
  if (!task) return jsonError('Task not found', 404);

  const [enriched] = await filterAndSortTasks([task], 'all', 'id', 'all');
  return jsonOk({ task: enriched ?? task });
}

export async function handleCreateTask(
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  const body = await readJsonBody<TaskInputBody>(request);
  if (!body) return jsonError('Invalid request body', 400);

  const title = await sanitizeText(String(body.title ?? ''), 255);
  const description = await sanitizeText(String(body.description ?? ''), 1000);

  if (!(await validateTaskTitle(title))) {
    return jsonError('Task title is required (max 255 characters)', 400);
  }
  if (!(await validateTaskDescription(description))) {
    return jsonError('Task description is too long (max 1000 characters)', 400);
  }

  const priority = await normalizePriority(Number(body.priority ?? 2));
  const category = await normalizeCategory(String(body.category ?? 'other'));

  let dueDate: string | null = null;
  if (body.due_date && String(body.due_date).trim() !== '') {
    const rawDue = String(body.due_date).trim();
    const parsed = await parseDateYYYYMMDD(rawDue);
    if (parsed < 0) {
      return jsonError('Invalid due date format (expected YYYY-MM-DD)', 400);
    }
    dueDate = rawDue;
  }

  const created = await insertTask(
    env.DB,
    user.id,
    title,
    description,
    category,
    priority,
    dueDate
  );
  if (!created) return jsonError('Failed to create task', 500);

  const [enriched] = await filterAndSortTasks([created], 'all', 'id', 'all');
  return jsonOk({ task: enriched ?? created, task_id: created.id }, 201);
}

export async function handleUpdateTask(
  request: Request,
  env: Env,
  user: AuthUser,
  rawId: string
): Promise<Response> {
  const taskId = parseTaskId(rawId);
  if (!taskId) return jsonError('Invalid task ID', 400);

  const existing = await getUserTaskById(env.DB, user.id, taskId);
  if (!existing) return jsonError('Task not found', 404);

  const body = await readJsonBody<TaskInputBody>(request);
  if (!body) return jsonError('Invalid request body', 400);

  const title =
    body.title !== undefined
      ? await sanitizeText(String(body.title), 255)
      : existing.title;
  const description =
    body.description !== undefined
      ? await sanitizeText(String(body.description), 1000)
      : existing.description;

  if (!(await validateTaskTitle(title))) {
    return jsonError('Task title is required (max 255 characters)', 400);
  }
  if (!(await validateTaskDescription(description))) {
    return jsonError('Task description is too long (max 1000 characters)', 400);
  }

  const priority =
    body.priority !== undefined
      ? await normalizePriority(Number(body.priority))
      : existing.priority;
  const category =
    body.category !== undefined
      ? await normalizeCategory(String(body.category))
      : existing.category;

  let status = existing.status;
  if (body.status !== undefined) {
    const validated = await validateStatus(String(body.status));
    if (!validated) return jsonError('Invalid status (must be pending or done)', 400);
    status = validated;
  }

  let dueDate = existing.due_date;
  if (body.due_date !== undefined) {
    if (body.due_date === null || String(body.due_date).trim() === '') {
      dueDate = null;
    } else {
      const rawDue = String(body.due_date).trim();
      const parsed = await parseDateYYYYMMDD(rawDue);
      if (parsed < 0) {
        return jsonError('Invalid due date format (expected YYYY-MM-DD)', 400);
      }
      dueDate = rawDue;
    }
  }

  const updated = await updateUserTask(env.DB, user.id, taskId, {
    title,
    description,
    category,
    priority,
    status,
    due_date: dueDate,
  });

  if (!updated) return jsonError('Task not found', 404);
  const [enriched] = await filterAndSortTasks([updated], 'all', 'id', 'all');
  return jsonOk({ message: 'Task updated', task: enriched ?? updated });
}

export async function handlePatchTaskStatus(
  request: Request,
  env: Env,
  user: AuthUser,
  rawId: string
): Promise<Response> {
  const taskId = parseTaskId(rawId);
  if (!taskId) return jsonError('Invalid task ID', 400);

  const body = await readJsonBody<{ status?: string }>(request);
  if (!body || body.status === undefined) {
    return jsonError('Status is required', 400);
  }

  const status = await validateStatus(String(body.status));
  if (!status) {
    return jsonError('Invalid status (must be pending or done)', 400);
  }

  const updated = await updateUserTaskStatus(env.DB, user.id, taskId, status);
  if (!updated) return jsonError('Task not found', 404);

  const [enriched] = await filterAndSortTasks([updated], 'all', 'id', 'all');
  return jsonOk({ message: 'Task status updated', task: enriched ?? updated });
}

export async function handleDeleteTask(
  env: Env,
  user: AuthUser,
  rawId: string
): Promise<Response> {
  const taskId = parseTaskId(rawId);
  if (!taskId) return jsonError('Invalid task ID', 400);

  const deleted = await deleteUserTask(env.DB, user.id, taskId);
  if (!deleted) return jsonError('Task not found', 404);

  return jsonOk({ message: 'Task deleted' });
}

export async function handleTaskStats(env: Env, user: AuthUser): Promise<Response> {
  const rows = await listUserTasks(env.DB, user.id);
  const stats = await computeDashboardStats(rows);
  return jsonOk({ stats });
}
