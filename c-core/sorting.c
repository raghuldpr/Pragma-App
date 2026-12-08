#include "pragma.h"

static int32_t matches_filter(
    const PragmaTaskRecord *t,
    int32_t filter_mode,
    int32_t category_filter,
    int32_t today_yyyymmdd
) {
    if (category_filter >= 0 && t->category_id != category_filter) {
        return 0;
    }

    switch (filter_mode) {
        case PRAGMA_FILTER_PENDING:
            return t->status == PRAGMA_STATUS_PENDING;
        case PRAGMA_FILTER_DONE:
            return t->status == PRAGMA_STATUS_DONE;
        case PRAGMA_FILTER_HIGH:
            return t->priority == PRAGMA_PRI_HIGH && t->status == PRAGMA_STATUS_PENDING;
        case PRAGMA_FILTER_OVERDUE:
            return pragma_classify_due_date(t->due_yyyymmdd, today_yyyymmdd, t->status) == PRAGMA_DUE_OVERDUE;
        case PRAGMA_FILTER_TODAY:
            return pragma_classify_due_date(t->due_yyyymmdd, today_yyyymmdd, t->status) == PRAGMA_DUE_TODAY;
        case PRAGMA_FILTER_ALL:
        default:
            return 1;
    }
}

static int32_t compare_tasks(const PragmaTaskRecord *a, const PragmaTaskRecord *b, int32_t sort_mode) {
    switch (sort_mode) {
        case PRAGMA_SORT_DUE_ASC: {
            /* Tasks with a due date come before tasks without a due date (0) */
            int32_t a_has = a->due_yyyymmdd > 0 ? 1 : 0;
            int32_t b_has = b->due_yyyymmdd > 0 ? 1 : 0;
            if (a_has != b_has) return b_has - a_has;
            if (a->due_yyyymmdd != b->due_yyyymmdd) {
                return (a->due_yyyymmdd < b->due_yyyymmdd) ? -1 : 1;
            }
            return b->priority - a->priority;
        }
        case PRAGMA_SORT_CREATED_DESC:
            if (a->created_epoch != b->created_epoch) {
                return (a->created_epoch > b->created_epoch) ? -1 : 1;
            }
            return b->id - a->id;
        case PRAGMA_SORT_ID_DESC:
            return b->id - a->id;
        case PRAGMA_SORT_PRIORITY_DESC:
        default:
            /* Pending before done, then higher priority, then newer created_epoch */
            if (a->status != b->status) return a->status - b->status;
            if (a->priority != b->priority) return b->priority - a->priority;
            if (a->created_epoch != b->created_epoch) {
                return (a->created_epoch > b->created_epoch) ? -1 : 1;
            }
            return b->id - a->id;
    }
}

PRAGMA_EXPORT int32_t pragma_filter_and_sort_tasks(
    PragmaTaskRecord *tasks,
    int32_t count,
    int32_t filter_mode,
    int32_t sort_mode,
    int32_t category_filter,
    int32_t today_yyyymmdd,
    int32_t *out_indices
) {
    if (!tasks || !out_indices || count <= 0) return 0;

    pragma_enrich_tasks(tasks, count, today_yyyymmdd);

    int32_t match_count = 0;
    for (int32_t i = 0; i < count; i++) {
        if (matches_filter(&tasks[i], filter_mode, category_filter, today_yyyymmdd)) {
            out_indices[match_count++] = i;
        }
    }

    /* Stable insertion sort over matched indices */
    for (int32_t i = 1; i < match_count; i++) {
        int32_t key_idx = out_indices[i];
        int32_t j = i - 1;
        while (j >= 0 && compare_tasks(&tasks[out_indices[j]], &tasks[key_idx], sort_mode) > 0) {
            out_indices[j + 1] = out_indices[j];
            j--;
        }
        out_indices[j + 1] = key_idx;
    }

    return match_count;
}
