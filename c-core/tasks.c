#include "pragma.h"

/*
 * Deterministic 128 KB static arena allocator for WebAssembly linear memory.
 * Allows the JS/TS Worker to allocate buffers for strings and PragmaTaskRecord
 * arrays without requiring WASI or libc malloc imports.
 */
#define PRAGMA_ARENA_SIZE (128 * 1024)

static uint8_t g_arena[PRAGMA_ARENA_SIZE];
static int32_t g_arena_offset = 0;

PRAGMA_EXPORT void* pragma_alloc(int32_t size) {
    if (size <= 0) return NULL;
    /* Align to 8 bytes */
    int32_t aligned = (size + 7) & ~7;
    if (g_arena_offset + aligned > PRAGMA_ARENA_SIZE) {
        return NULL;
    }
    void *ptr = &g_arena[g_arena_offset];
    g_arena_offset += aligned;
    return ptr;
}

PRAGMA_EXPORT void pragma_free(void *ptr) {
    /* Arena memory is reclaimed via pragma_arena_reset() per request batch */
    (void)ptr;
}

PRAGMA_EXPORT void pragma_arena_reset(void) {
    g_arena_offset = 0;
}

PRAGMA_EXPORT int32_t pragma_strlen(const char *s) {
    if (!s) return 0;
    int32_t len = 0;
    while (s[len] != '\0') len++;
    return len;
}

PRAGMA_EXPORT int32_t pragma_strcmp(const char *a, const char *b) {
    if (!a && !b) return 0;
    if (!a) return -1;
    if (!b) return 1;
    while (*a && (*a == *b)) {
        a++;
        b++;
    }
    return (unsigned char)*a - (unsigned char)*b;
}

PRAGMA_EXPORT int32_t pragma_sanitize_text(char *buf, int32_t max_len) {
    if (!buf || max_len <= 0) return 0;

    int32_t len = pragma_strlen(buf);
    if (len >= max_len) len = max_len - 1;

    /* Trim leading whitespace */
    int32_t start = 0;
    while (start < len && (buf[start] == ' ' || buf[start] == '\t' ||
                           buf[start] == '\n' || buf[start] == '\r')) {
        start++;
    }

    /* Trim trailing whitespace */
    int32_t end = len;
    while (end > start && (buf[end - 1] == ' ' || buf[end - 1] == '\t' ||
                           buf[end - 1] == '\n' || buf[end - 1] == '\r')) {
        end--;
    }

    int32_t out = 0;
    for (int32_t i = start; i < end; i++) {
        unsigned char c = (unsigned char)buf[i];
        /* Strip unsafe ASCII control characters while preserving normal text */
        if (c < 32 && c != '\n' && c != '\t') continue;
        buf[out++] = (char)c;
    }
    buf[out] = '\0';
    return out;
}

PRAGMA_EXPORT int32_t pragma_classify_due_date(int32_t due_yyyymmdd, int32_t today_yyyymmdd, int32_t status) {
    if (due_yyyymmdd <= 0 || today_yyyymmdd <= 0) {
        return PRAGMA_DUE_NONE;
    }
    if (status == PRAGMA_STATUS_DONE) {
        return PRAGMA_DUE_NONE;
    }
    if (due_yyyymmdd < today_yyyymmdd) {
        return PRAGMA_DUE_OVERDUE;
    }
    if (due_yyyymmdd == today_yyyymmdd) {
        return PRAGMA_DUE_TODAY;
    }
    return PRAGMA_DUE_UPCOMING;
}

PRAGMA_EXPORT int32_t pragma_is_urgent(int32_t priority, int32_t status, int32_t due_yyyymmdd, int32_t today_yyyymmdd) {
    if (status == PRAGMA_STATUS_DONE) return 0;
    if (priority == PRAGMA_PRI_HIGH) return 1;
    int32_t due_class = pragma_classify_due_date(due_yyyymmdd, today_yyyymmdd, status);
    return (due_class == PRAGMA_DUE_OVERDUE) ? 1 : 0;
}

PRAGMA_EXPORT void pragma_enrich_tasks(PragmaTaskRecord *tasks, int32_t count, int32_t today_yyyymmdd) {
    if (!tasks || count <= 0) return;
    for (int32_t i = 0; i < count; i++) {
        int32_t cls = pragma_classify_due_date(tasks[i].due_yyyymmdd, today_yyyymmdd, tasks[i].status);
        tasks[i].is_overdue   = (cls == PRAGMA_DUE_OVERDUE) ? 1 : 0;
        tasks[i].is_due_today = (cls == PRAGMA_DUE_TODAY)   ? 1 : 0;
    }
}
