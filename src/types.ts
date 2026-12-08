export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_NAME?: string;
  SESSION_TTL_HOURS?: string;
  SESSION_SECRET?: string;
}

export interface UserRow {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  is_active: number;
  last_login: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
}

export interface TaskRow {
  id: number;
  user_id: number;
  title: string;
  description: string;
  category: 'work' | 'personal' | 'health' | 'finance' | 'learning' | 'other';
  priority: 1 | 2 | 3;
  status: 'pending' | 'done';
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnrichedTask extends TaskRow {
  is_overdue: boolean;
  is_due_today: boolean;
}

export interface DashboardStats {
  total: number;
  done: number;
  pending: number;
  urgent: number;
  overdue: number;
  due_today: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  completion_pct: number;
}
