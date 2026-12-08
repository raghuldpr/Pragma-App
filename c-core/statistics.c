#include "pragma.h"

PRAGMA_EXPORT int32_t pragma_completion_percentage(int32_t done, int32_t total) {
    if (total <= 0 || done <= 0) return 0;
    if (done >= total) return 100;
    /* Rounded integer percentage */
    return (done * 100 + (total / 2)) / total;
}

PRAGMA_EXPORT int32_t pragma_compute_stats(
    const PragmaTaskRecord *tasks,
    int32_t count,
    int32_t today_yyyymmdd,
    PragmaStats *out_stats
) {
    if (!out_stats) return -1;

    out_stats->total          = 0;
    out_stats->done           = 0;
    out_stats->pending        = 0;
    out_stats->urgent         = 0;
    out_stats->overdue        = 0;
    out_stats->due_today      = 0;
    out_stats->high_count     = 0;
    out_stats->medium_count   = 0;
    out_stats->low_count      = 0;
    out_stats->completion_pct = 0;

    if (!tasks || count <= 0) return 0;

    for (int32_t i = 0; i < count; i++) {
        const PragmaTaskRecord *t = &tasks[i];
        out_stats->total++;

        if (t->status == PRAGMA_STATUS_DONE) {
            out_stats->done++;
        } else {
            out_stats->pending++;
            int32_t due_cls = pragma_classify_due_date(t->due_yyyymmdd, today_yyyymmdd, t->status);
            if (due_cls == PRAGMA_DUE_OVERDUE) out_stats->overdue++;
            if (due_cls == PRAGMA_DUE_TODAY)   out_stats->due_today++;
            if (t->priority == PRAGMA_PRI_HIGH) out_stats->urgent++;
        }

        if (t->priority == PRAGMA_PRI_HIGH)        out_stats->high_count++;
        else if (t->priority == PRAGMA_PRI_MEDIUM) out_stats->medium_count++;
        else                                       out_stats->low_count++;
    }

    out_stats->completion_pct = pragma_completion_percentage(out_stats->done, out_stats->total);
    return out_stats->total;
}
