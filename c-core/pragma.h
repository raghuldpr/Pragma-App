#ifndef PRAGMA_H
#define PRAGMA_H

#include <stdint.h>
#include <stddef.h>

#if defined(__wasm__)
#define PRAGMA_EXPORT __attribute__((visibility("default")))
#else
#define PRAGMA_EXPORT
#endif

/* ── Domain Constants ─────────────────────────────────────────────────── */
#define PRAGMA_MAX_NAME_LEN      120
#define PRAGMA_MAX_EMAIL_LEN     254
#define PRAGMA_MIN_PASSWORD_LEN  8
#define PRAGMA_MAX_PASSWORD_LEN  128
#define PRAGMA_MAX_TITLE_LEN     255
#define PRAGMA_MAX_DESC_LEN      1000
#define PRAGMA_MAX_TASKS         512

/* Priority levels (preserved from original PRAGMA C backend) */
#define PRAGMA_PRI_LOW           1
#define PRAGMA_PRI_MEDIUM        2
#define PRAGMA_PRI_HIGH          3

/* Task statuses */
#define PRAGMA_STATUS_PENDING    0
#define PRAGMA_STATUS_DONE       1

/* Category IDs */
#define PRAGMA_CAT_WORK          0
#define PRAGMA_CAT_PERSONAL      1
#define PRAGMA_CAT_HEALTH        2
#define PRAGMA_CAT_FINANCE       3
#define PRAGMA_CAT_LEARNING      4
#define PRAGMA_CAT_OTHER         5

/* Due-date classification */
#define PRAGMA_DUE_NONE          0
#define PRAGMA_DUE_TODAY         1
#define PRAGMA_DUE_OVERDUE       2
#define PRAGMA_DUE_UPCOMING      3

/* Filter modes */
#define PRAGMA_FILTER_ALL        0
#define PRAGMA_FILTER_PENDING    1
#define PRAGMA_FILTER_DONE       2
#define PRAGMA_FILTER_HIGH       3
#define PRAGMA_FILTER_OVERDUE    4
#define PRAGMA_FILTER_TODAY      5

/* Sort modes */
#define PRAGMA_SORT_PRIORITY_DESC 0
#define PRAGMA_SORT_DUE_ASC       1
#define PRAGMA_SORT_CREATED_DESC  2
#define PRAGMA_SORT_ID_DESC       3

/* ── Core Data Structures ─────────────────────────────────────────────── */

/*
 * Fixed-layout task record (32 bytes) shared between C/Wasm linear memory
 * and the Cloudflare Worker adapter.
 */
typedef struct {
    int32_t id;
    int32_t priority;       /* 1=low, 2=medium, 3=high */
    int32_t status;         /* 0=pending, 1=done */
    int32_t due_yyyymmdd;   /* 0 if unset, else YYYYMMDD (e.g. 20261208) */
    int32_t created_epoch;  /* Unix timestamp in seconds */
    int32_t category_id;    /* 0..5 */
    int32_t is_overdue;     /* Computed by C */
    int32_t is_due_today;   /* Computed by C */
} PragmaTaskRecord;

/*
 * Dashboard statistics structure (40 bytes) computed by C.
 */
typedef struct {
    int32_t total;
    int32_t done;
    int32_t pending;
    int32_t urgent;
    int32_t overdue;
    int32_t due_today;
    int32_t high_count;
    int32_t medium_count;
    int32_t low_count;
    int32_t completion_pct; /* 0..100 */
} PragmaStats;

/* ── String & Memory Helpers (c-core/tasks.c) ─────────────────────────── */
PRAGMA_EXPORT void*   pragma_alloc(int32_t size);
PRAGMA_EXPORT void    pragma_free(void *ptr);
PRAGMA_EXPORT void    pragma_arena_reset(void);
PRAGMA_EXPORT int32_t pragma_strlen(const char *s);
PRAGMA_EXPORT int32_t pragma_strcmp(const char *a, const char *b);
PRAGMA_EXPORT int32_t pragma_sanitize_text(char *buf, int32_t max_len);

/* ── Validation Functions (c-core/validation.c) ───────────────────────── */
PRAGMA_EXPORT int32_t pragma_validate_full_name(const char *name);
PRAGMA_EXPORT int32_t pragma_validate_email(const char *email);
PRAGMA_EXPORT int32_t pragma_is_gmail(const char *email);
PRAGMA_EXPORT int32_t pragma_validate_password(const char *password);
PRAGMA_EXPORT int32_t pragma_validate_task_title(const char *title);
PRAGMA_EXPORT int32_t pragma_validate_task_description(const char *desc);
PRAGMA_EXPORT int32_t pragma_is_valid_priority(int32_t priority);
PRAGMA_EXPORT int32_t pragma_normalize_priority(int32_t priority);
PRAGMA_EXPORT int32_t pragma_normalize_category(const char *category);
PRAGMA_EXPORT int32_t pragma_validate_status_str(const char *status);
PRAGMA_EXPORT int32_t pragma_parse_date_yyyymmdd(const char *date_str);

/* ── Task Classification Functions (c-core/tasks.c) ───────────────────── */
PRAGMA_EXPORT int32_t pragma_classify_due_date(int32_t due_yyyymmdd, int32_t today_yyyymmdd, int32_t status);
PRAGMA_EXPORT int32_t pragma_is_urgent(int32_t priority, int32_t status, int32_t due_yyyymmdd, int32_t today_yyyymmdd);
PRAGMA_EXPORT void    pragma_enrich_tasks(PragmaTaskRecord *tasks, int32_t count, int32_t today_yyyymmdd);

/* ── Statistics Functions (c-core/statistics.c) ───────────────────────── */
PRAGMA_EXPORT int32_t pragma_completion_percentage(int32_t done, int32_t total);
PRAGMA_EXPORT int32_t pragma_compute_stats(const PragmaTaskRecord *tasks, int32_t count, int32_t today_yyyymmdd, PragmaStats *out_stats);

/* ── Filtering & Sorting Functions (c-core/sorting.c) ─────────────────── */
PRAGMA_EXPORT int32_t pragma_filter_and_sort_tasks(
    PragmaTaskRecord *tasks,
    int32_t count,
    int32_t filter_mode,
    int32_t sort_mode,
    int32_t category_filter, /* -1 for all categories, or 0..5 */
    int32_t today_yyyymmdd,
    int32_t *out_indices
);

#endif /* PRAGMA_H */
