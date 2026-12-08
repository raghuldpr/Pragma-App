import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.resolve(__dirname, '../wasm/pragma_core.wasm');
const bytes = fs.readFileSync(wasmPath);

const { instance } = await WebAssembly.instantiate(bytes, {});
const exports = instance.exports;
const memory = exports.memory;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function writeCString(str) {
  const encoded = encoder.encode(str + '\0');
  const ptr = exports.pragma_alloc(encoded.length);
  assert(ptr !== 0, 'pragma_alloc returned null');
  new Uint8Array(memory.buffer, ptr, encoded.length).set(encoded);
  return ptr;
}

function readCString(ptr) {
  const buf = new Uint8Array(memory.buffer);
  let end = ptr;
  while (buf[end] !== 0) end++;
  return decoder.decode(buf.subarray(ptr, end));
}

// Verify zero external imports required
const module = await WebAssembly.compile(bytes);
assert.equal(WebAssembly.Module.imports(module).length, 0, 'Wasm module must have zero imports');

// Test string validation via C/Wasm
exports.pragma_arena_reset();
assert.equal(exports.pragma_validate_full_name(writeCString('Raghul D')), 1);
assert.equal(exports.pragma_validate_full_name(writeCString('A')), 0);
assert.equal(exports.pragma_validate_email(writeCString('raghul@gmail.com')), 1);
assert.equal(exports.pragma_validate_email(writeCString('invalid-email')), 0);
assert.equal(exports.pragma_is_gmail(writeCString('raghul@gmail.com')), 1);
assert.equal(exports.pragma_is_gmail(writeCString('raghul@outlook.com')), 0);
assert.equal(exports.pragma_validate_password(writeCString('SecurePass123')), 1);
assert.equal(exports.pragma_validate_password(writeCString('short')), 0);
assert.equal(exports.pragma_validate_task_title(writeCString('Modernize PRAGMA')), 1);
assert.equal(exports.pragma_validate_task_title(writeCString('   ')), 0);
assert.equal(exports.pragma_normalize_priority(3), 3);
assert.equal(exports.pragma_normalize_priority(99), 2);
assert.equal(exports.pragma_normalize_category(writeCString('learning')), 4);
assert.equal(exports.pragma_parse_date_yyyymmdd(writeCString('2026-12-08')), 20261208);
assert.equal(exports.pragma_parse_date_yyyymmdd(writeCString('2025-02-29')), -1);

const textPtr = writeCString('  Clean   text  ');
const newLen = exports.pragma_sanitize_text(textPtr, 64);
assert.equal(newLen, 12);
assert.equal(readCString(textPtr), 'Clean   text');

// Test PragmaTaskRecord array + stats + filter/sort in Wasm linear memory
exports.pragma_arena_reset();
const tasks = [
  { id: 10, priority: 3, status: 0, due: 20261205, epoch: 100, cat: 0 }, // overdue, urgent
  { id: 11, priority: 2, status: 0, due: 20261208, epoch: 200, cat: 1 }, // due today
  { id: 12, priority: 1, status: 1, due: 20261201, epoch: 300, cat: 0 }, // done
  { id: 13, priority: 3, status: 0, due: 20261220, epoch: 400, cat: 2 }, // high, upcoming
];

const RECORD_INTS = 8; // 8 int32 fields = 32 bytes
const tasksPtr = exports.pragma_alloc(tasks.length * RECORD_INTS * 4);
const view = new Int32Array(memory.buffer, tasksPtr, tasks.length * RECORD_INTS);
tasks.forEach((t, i) => {
  const base = i * RECORD_INTS;
  view[base + 0] = t.id;
  view[base + 1] = t.priority;
  view[base + 2] = t.status;
  view[base + 3] = t.due;
  view[base + 4] = t.epoch;
  view[base + 5] = t.cat;
  view[base + 6] = 0;
  view[base + 7] = 0;
});

const statsPtr = exports.pragma_alloc(10 * 4);
const count = exports.pragma_compute_stats(tasksPtr, tasks.length, 20261208, statsPtr);
assert.equal(count, 4);
const stats = new Int32Array(memory.buffer, statsPtr, 10);
assert.deepEqual(Array.from(stats), [
  4,  // total
  1,  // done
  3,  // pending
  2,  // urgent
  1,  // overdue
  1,  // due_today
  2,  // high_count
  1,  // medium_count
  1,  // low_count
  25, // completion_pct
]);

const indicesPtr = exports.pragma_alloc(tasks.length * 4);
const matchCount = exports.pragma_filter_and_sort_tasks(
  tasksPtr,
  tasks.length,
  1, // PRAGMA_FILTER_PENDING
  0, // PRAGMA_SORT_PRIORITY_DESC
  -1,
  20261208,
  indicesPtr
);
assert.equal(matchCount, 3);
const indices = Array.from(new Int32Array(memory.buffer, indicesPtr, matchCount));
assert.deepEqual(indices, [3, 0, 1]); // id 13, 10, 11

console.log('All PRAGMA WebAssembly tests passed!');
