# C Programming Concepts Used in PRAGMA

PRAGMA's core domain logic is written in portable C (`c-core/`) and compiled directly into WebAssembly (`wasm/pragma_core.wasm`), which is executed by the Cloudflare Worker on every authentication validation, task mutation, listing, and dashboard statistics request.

---

## 1. Modular Programming & Header Files
- [`c-core/pragma.h`](c-core/pragma.h) declares shared constants, `typedef struct` definitions, and exported function prototypes.
- Implementation is separated into four focused modules:
  - [`c-core/validation.c`](c-core/validation.c) — input validation, normalization, and calendar date parsing
  - [`c-core/tasks.c`](c-core/tasks.c) — arena memory management, string utilities, text sanitization, and due-date/urgency classification
  - [`c-core/statistics.c`](c-core/statistics.c) — dashboard aggregation and completion percentage calculation
  - [`c-core/sorting.c`](c-core/sorting.c) — task filtering and stable sorting

## 2. Variables, Fixed-Width Data Types, and Constants
- Uses standard `<stdint.h>` types (`int32_t`, `uint8_t`) so struct layouts and sizes are deterministic across 32-bit WebAssembly linear memory and 64-bit native test builds.
- Uses `#define` constants for domain limits (`PRAGMA_MAX_TITLE_LEN`, `PRAGMA_PRI_HIGH`, `PRAGMA_FILTER_OVERDUE`, etc.).

## 3. Structures (`struct`)
- `PragmaTaskRecord` (32 bytes): represents a task's numeric metadata (`id`, `priority`, `status`, `due_yyyymmdd`, `created_epoch`, `category_id`, `is_overdue`, `is_due_today`).
- `PragmaStats` (40 bytes): holds computed dashboard metrics (`total`, `done`, `pending`, `urgent`, `overdue`, `due_today`, `high_count`, `medium_count`, `low_count`, `completion_pct`).

## 4. Arrays & Strings
- Null-terminated C strings (`const char *`, `char *`) are processed in `pragma_strlen`, `pragma_strcmp`, `pragma_validate_email`, `pragma_parse_date_yyyymmdd`, and `pragma_sanitize_text`.
- Fixed arrays such as `days_in_month[12]` (leap-year-aware calendar validation) and `g_arena[PRAGMA_ARENA_SIZE]` (128 KB linear memory buffer).

## 5. Pointers & Memory Management
- A deterministic 128 KB static arena allocator (`pragma_alloc`, `pragma_free`, `pragma_arena_reset`) manages WebAssembly linear memory with 8-byte alignment, avoiding external `malloc`/WASI runtime dependencies.
- Pointer arithmetic and array indexing are used when packing/unpacking `PragmaTaskRecord` arrays and writing output indices (`int32_t *out_indices`).

## 6. Loops & Conditional Statements
- `for` and `while` loops iterate over strings, task arrays, and sorting indices.
- `switch` and `if`/`else` statements handle filter modes (`PRAGMA_FILTER_*`), sort comparators (`PRAGMA_SORT_*`), leap-year rules, and priority classification.

## 7. Sorting Algorithm
- `pragma_filter_and_sort_tasks` in `c-core/sorting.c` filters matching task indices and performs a **stable insertion sort** using `compare_tasks` across multiple sort keys (priority descending, due date ascending, creation epoch descending, ID descending).

## 8. Compilation & WebAssembly Integration
- **Native unit tests**: `gcc -O2 -Wall -Wextra -Werror` compiles `c-core/*.c` with `tests/test_c_core.c`.
- **WebAssembly build**: WASI-SDK `clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry -Wl,--export-dynamic` produces `wasm/pragma_core.wasm` with **zero external imports**.
- **Runtime invocation**: `src/utils/wasmCore.ts` instantiates `pragma_core.wasm` and invokes its exported C functions from `src/routes/auth.ts` and `src/routes/tasks.ts`.

## 9. Exported C Functions Used at Runtime
- `pragma_alloc`, `pragma_arena_reset`
- `pragma_sanitize_text`
- `pragma_validate_full_name`, `pragma_validate_email`, `pragma_validate_password`
- `pragma_validate_task_title`, `pragma_validate_task_description`
- `pragma_normalize_priority`, `pragma_normalize_category`, `pragma_validate_status_str`
- `pragma_parse_date_yyyymmdd`, `pragma_classify_due_date`, `pragma_is_urgent`
- `pragma_enrich_tasks`, `pragma_compute_stats`, `pragma_completion_percentage`
- `pragma_filter_and_sort_tasks`
