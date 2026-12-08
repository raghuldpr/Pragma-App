import wasmModule from '../../wasm/pragma_core.wasm';
import type { DashboardStats, EnrichedTask, TaskRow } from '../types.ts';

interface PragmaWasmExports {
  memory: WebAssembly.Memory;
  pragma_alloc(size: number): number;
  pragma_free(ptr: number): void;
  pragma_arena_reset(): void;
  pragma_strlen(ptr: number): number;
  pragma_sanitize_text(ptr: number, maxLen: number): number;
  pragma_validate_full_name(ptr: number): number;
  pragma_validate_email(ptr: number): number;
  pragma_is_gmail(ptr: number): number;
  pragma_validate_password(ptr: number): number;
  pragma_validate_task_title(ptr: number): number;
  pragma_validate_task_description(ptr: number): number;
  pragma_is_valid_priority(priority: number): number;
  pragma_normalize_priority(priority: number): number;
  pragma_normalize_category(ptr: number): number;
  pragma_validate_status_str(ptr: number): number;
  pragma_parse_date_yyyymmdd(ptr: number): number;
  pragma_classify_due_date(due: number, today: number, status: number): number;
  pragma_is_urgent(priority: number, status: number, due: number, today: number): number;
  pragma_enrich_tasks(tasksPtr: number, count: number, today: number): void;
  pragma_completion_percentage(done: number, total: number): number;
  pragma_compute_stats(tasksPtr: number, count: number, today: number, statsPtr: number): number;
  pragma_filter_and_sort_tasks(
    tasksPtr: number,
    count: number,
    filterMode: number,
    sortMode: number,
    categoryFilter: number,
    today: number,
    outIndicesPtr: number
  ): number;
}

const CATEGORIES = ['work', 'personal', 'health', 'finance', 'learning', 'other'] as const;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedExports: PragmaWasmExports | null = null;

async function getExports(): Promise<PragmaWasmExports> {
  if (cachedExports) return cachedExports;
  const instance = await WebAssembly.instantiate(wasmModule, {});
  cachedExports = instance.exports as unknown as PragmaWasmExports;
  return cachedExports;
}

function writeCString(ex: PragmaWasmExports, str: string, extraBytes = 0): number {
  const encoded = encoder.encode(str);
  const ptr = ex.pragma_alloc(encoded.length + 1 + extraBytes);
  if (!ptr) throw new Error('Wasm arena allocation failed');
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(encoded, ptr);
  mem[ptr + encoded.length] = 0;
  return ptr;
}

function readCString(ex: PragmaWasmExports, ptr: number): string {
  const mem = new Uint8Array(ex.memory.buffer);
  let end = ptr;
  while (mem[end] !== 0) end++;
  return decoder.decode(mem.subarray(ptr, end));
}

export function todayAsYYYYMMDD(): number {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  return y * 10000 + m * 100 + d;
}

function isoDateToEpoch(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 0;
  return Math.floor(ms / 1000);
}

const FILTER_MAP: Record<string, number> = {
  all: 0,
  pending: 1,
  done: 2,
  high: 3,
  overdue: 4,
  today: 5,
};

const SORT_MAP: Record<string, number> = {
  priority: 0,
  due: 1,
  created: 2,
  id: 3,
};

export async function isWasmReady(): Promise<boolean> {
  const ex = await getExports();
  return typeof ex.pragma_compute_stats === 'function';
}

export async function validateFullName(name: string): Promise<boolean> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, name);
  return ex.pragma_validate_full_name(ptr) === 1;
}

export async function validateEmail(email: string): Promise<boolean> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, email);
  return ex.pragma_validate_email(ptr) === 1;
}

export async function validatePassword(password: string): Promise<boolean> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, password);
  return ex.pragma_validate_password(ptr) === 1;
}

export async function validateTaskTitle(title: string): Promise<boolean> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, title);
  return ex.pragma_validate_task_title(ptr) === 1;
}

export async function validateTaskDescription(desc: string): Promise<boolean> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, desc);
  return ex.pragma_validate_task_description(ptr) === 1;
}

export async function sanitizeText(input: string, maxLen = 256): Promise<string> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, input, 4);
  ex.pragma_sanitize_text(ptr, maxLen);
  return readCString(ex, ptr);
}

export async function normalizePriority(priority: number): Promise<1 | 2 | 3> {
  const ex = await getExports();
  return ex.pragma_normalize_priority(priority | 0) as 1 | 2 | 3;
}

export async function normalizeCategory(
  category: string
): Promise<(typeof CATEGORIES)[number]> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, category);
  const id = ex.pragma_normalize_category(ptr);
  return CATEGORIES[id] ?? 'other';
}

export async function validateStatus(status: string): Promise<'pending' | 'done' | null> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, status);
  const res = ex.pragma_validate_status_str(ptr);
  if (res === 0) return 'pending';
  if (res === 1) return 'done';
  return null;
}

export async function parseDateYYYYMMDD(dateStr: string): Promise<number> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const ptr = writeCString(ex, dateStr);
  return ex.pragma_parse_date_yyyymmdd(ptr);
}

function packTasksToWasm(
  ex: PragmaWasmExports,
  rows: TaskRow[]
): { tasksPtr: number; count: number } {
  const count = Math.min(rows.length, 512);
  const RECORD_INTS = 8; // matches sizeof(PragmaTaskRecord) == 32 bytes
  const tasksPtr = ex.pragma_alloc(Math.max(1, count) * RECORD_INTS * 4);
  if (!tasksPtr) throw new Error('Wasm task buffer allocation failed');

  const view = new Int32Array(ex.memory.buffer, tasksPtr, count * RECORD_INTS);
  for (let i = 0; i < count; i++) {
    const t = rows[i];
    const base = i * RECORD_INTS;
    const catIdx = CATEGORIES.indexOf(t.category);
    let dueInt = 0;
    if (t.due_date && t.due_date.length === 10) {
      const parsed = Number(t.due_date.replaceAll('-', ''));
      dueInt = Number.isFinite(parsed) ? parsed : 0;
    }
    view[base + 0] = t.id;
    view[base + 1] = t.priority;
    view[base + 2] = t.status === 'done' ? 1 : 0;
    view[base + 3] = dueInt;
    view[base + 4] = isoDateToEpoch(t.created_at);
    view[base + 5] = catIdx >= 0 ? catIdx : 5;
    view[base + 6] = 0;
    view[base + 7] = 0;
  }
  return { tasksPtr, count };
}

export async function computeDashboardStats(rows: TaskRow[]): Promise<DashboardStats> {
  const ex = await getExports();
  ex.pragma_arena_reset();
  const today = todayAsYYYYMMDD();
  const { tasksPtr, count } = packTasksToWasm(ex, rows);
  const statsPtr = ex.pragma_alloc(10 * 4);
  ex.pragma_compute_stats(tasksPtr, count, today, statsPtr);
  const s = new Int32Array(ex.memory.buffer, statsPtr, 10);
  return {
    total: s[0],
    done: s[1],
    pending: s[2],
    urgent: s[3],
    overdue: s[4],
    due_today: s[5],
    high_count: s[6],
    medium_count: s[7],
    low_count: s[8],
    completion_pct: s[9],
  };
}

export async function filterAndSortTasks(
  rows: TaskRow[],
  filter: string,
  sort: string,
  category: string
): Promise<EnrichedTask[]> {
  if (rows.length === 0) return [];
  const ex = await getExports();
  ex.pragma_arena_reset();

  const today = todayAsYYYYMMDD();
  const filterMode = FILTER_MAP[filter] ?? 0;
  const sortMode = SORT_MAP[sort] ?? 0;

  let catFilter = -1;
  if (category && category !== 'all') {
    const cIdx = CATEGORIES.indexOf(category as (typeof CATEGORIES)[number]);
    if (cIdx >= 0) catFilter = cIdx;
  }

  const { tasksPtr, count } = packTasksToWasm(ex, rows);
  const outIndicesPtr = ex.pragma_alloc(count * 4);
  const matched = ex.pragma_filter_and_sort_tasks(
    tasksPtr,
    count,
    filterMode,
    sortMode,
    catFilter,
    today,
    outIndicesPtr
  );

  const taskView = new Int32Array(ex.memory.buffer, tasksPtr, count * 8);
  const indices = new Int32Array(ex.memory.buffer, outIndicesPtr, matched);

  const result: EnrichedTask[] = [];
  for (let i = 0; i < matched; i++) {
    const idx = indices[i];
    const base = idx * 8;
    result.push({
      ...rows[idx],
      is_overdue: taskView[base + 6] === 1,
      is_due_today: taskView[base + 7] === 1,
    });
  }
  return result;
}
