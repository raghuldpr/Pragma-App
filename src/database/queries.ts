import type { TaskRow, UserRow } from '../types.ts';

export async function findUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  const row = await db
    .prepare(
      `SELECT id, full_name, email, password_hash, password_salt, is_active, last_login, created_at, updated_at
       FROM users
       WHERE email = ?
       LIMIT 1`
    )
    .bind(email)
    .first<UserRow>();
  return row ?? null;
}

export async function createUser(
  db: D1Database,
  fullName: string,
  email: string,
  passwordHash: string,
  passwordSalt: string
): Promise<number> {
  const res = await db
    .prepare(
      `INSERT INTO users (full_name, email, password_hash, password_salt)
       VALUES (?, ?, ?, ?)`
    )
    .bind(fullName, email, passwordHash, passwordSalt)
    .run();
  return Number(res.meta.last_row_id);
}

export async function updateLastLogin(db: D1Database, userId: number): Promise<void> {
  await db
    .prepare("UPDATE users SET last_login = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .bind(userId)
    .run();
}

export async function listUserTasks(db: D1Database, userId: number): Promise<TaskRow[]> {
  const res = await db
    .prepare(
      `SELECT id, user_id, title, description, category, priority, status, due_date, created_at, updated_at
       FROM tasks
       WHERE user_id = ?
       ORDER BY id DESC`
    )
    .bind(userId)
    .all<TaskRow>();
  return res.results ?? [];
}

export async function getUserTaskById(
  db: D1Database,
  userId: number,
  taskId: number
): Promise<TaskRow | null> {
  const row = await db
    .prepare(
      `SELECT id, user_id, title, description, category, priority, status, due_date, created_at, updated_at
       FROM tasks
       WHERE id = ? AND user_id = ?
       LIMIT 1`
    )
    .bind(taskId, userId)
    .first<TaskRow>();
  return row ?? null;
}

export async function insertTask(
  db: D1Database,
  userId: number,
  title: string,
  description: string,
  category: string,
  priority: number,
  dueDate: string | null
): Promise<TaskRow | null> {
  const res = await db
    .prepare(
      `INSERT INTO tasks (user_id, title, description, category, priority, due_date)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(userId, title, description, category, priority, dueDate)
    .run();
  const id = Number(res.meta.last_row_id);
  return getUserTaskById(db, userId, id);
}

export async function updateUserTask(
  db: D1Database,
  userId: number,
  taskId: number,
  fields: {
    title: string;
    description: string;
    category: string;
    priority: number;
    status: string;
    due_date: string | null;
  }
): Promise<TaskRow | null> {
  const res = await db
    .prepare(
      `UPDATE tasks
       SET title = ?, description = ?, category = ?, priority = ?, status = ?, due_date = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    )
    .bind(
      fields.title,
      fields.description,
      fields.category,
      fields.priority,
      fields.status,
      fields.due_date,
      taskId,
      userId
    )
    .run();
  if ((res.meta.changes ?? 0) === 0) return null;
  return getUserTaskById(db, userId, taskId);
}

export async function updateUserTaskStatus(
  db: D1Database,
  userId: number,
  taskId: number,
  status: 'pending' | 'done'
): Promise<TaskRow | null> {
  const res = await db
    .prepare(
      `UPDATE tasks
       SET status = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    )
    .bind(status, taskId, userId)
    .run();
  if ((res.meta.changes ?? 0) === 0) return null;
  return getUserTaskById(db, userId, taskId);
}

export async function deleteUserTask(
  db: D1Database,
  userId: number,
  taskId: number
): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, userId)
    .run();
  return (res.meta.changes ?? 0) > 0;
}
