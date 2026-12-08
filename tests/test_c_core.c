#include <stdio.h>
#include <string.h>
#include <assert.h>
#include "pragma.h"

static void test_validation(void) {
    assert(pragma_validate_full_name("Raghul D") == 1);
    assert(pragma_validate_full_name("  A ") == 0);
    assert(pragma_validate_full_name("") == 0);

    assert(pragma_validate_email("user@gmail.com") == 1);
    assert(pragma_validate_email("alice.smith+work@example.org") == 1);
    assert(pragma_validate_email("bad-email") == 0);
    assert(pragma_validate_email("user@.com") == 0);
    assert(pragma_validate_email("user@domain") == 0);
    assert(pragma_is_gmail("User@Gmail.com") == 1);
    assert(pragma_is_gmail("user@yahoo.com") == 0);

    assert(pragma_validate_password("Secret123") == 1);
    assert(pragma_validate_password("short") == 0);
    assert(pragma_validate_password("        ") == 0);

    assert(pragma_validate_task_title("Finish capstone") == 1);
    assert(pragma_validate_task_title("   ") == 0);

    assert(pragma_normalize_priority(3) == 3);
    assert(pragma_normalize_priority(99) == 2);
    assert(pragma_normalize_category("Work") == PRAGMA_CAT_WORK);
    assert(pragma_normalize_category("unknown") == PRAGMA_CAT_OTHER);

    assert(pragma_validate_status_str("pending") == PRAGMA_STATUS_PENDING);
    assert(pragma_validate_status_str("done") == PRAGMA_STATUS_DONE);
    assert(pragma_validate_status_str("archived") == -1);

    assert(pragma_parse_date_yyyymmdd("") == 0);
    assert(pragma_parse_date_yyyymmdd("2024-02-29") == 20240229);
    assert(pragma_parse_date_yyyymmdd("2025-02-29") == -1);
    assert(pragma_parse_date_yyyymmdd("2026-13-01") == -1);
    assert(pragma_parse_date_yyyymmdd("2026-12-08") == 20261208);

    char buf[64] = "  Hello\x01 World  ";
    int32_t new_len = pragma_sanitize_text(buf, sizeof(buf));
    assert(new_len == 11);
    assert(strcmp(buf, "Hello World") == 0);
}

static void test_classification_and_stats(void) {
    int32_t today = 20261208;
    assert(pragma_classify_due_date(20261207, today, PRAGMA_STATUS_PENDING) == PRAGMA_DUE_OVERDUE);
    assert(pragma_classify_due_date(20261208, today, PRAGMA_STATUS_PENDING) == PRAGMA_DUE_TODAY);
    assert(pragma_classify_due_date(20261209, today, PRAGMA_STATUS_PENDING) == PRAGMA_DUE_UPCOMING);
    assert(pragma_classify_due_date(20261207, today, PRAGMA_STATUS_DONE) == PRAGMA_DUE_NONE);

    assert(pragma_is_urgent(PRAGMA_PRI_HIGH, PRAGMA_STATUS_PENDING, 0, today) == 1);
    assert(pragma_is_urgent(PRAGMA_PRI_LOW, PRAGMA_STATUS_PENDING, 20261201, today) == 1);
    assert(pragma_is_urgent(PRAGMA_PRI_HIGH, PRAGMA_STATUS_DONE, 20261201, today) == 0);

    PragmaTaskRecord tasks[4] = {
        { .id = 1, .priority = 3, .status = 0, .due_yyyymmdd = 20261205, .created_epoch = 100, .category_id = 0 },
        { .id = 2, .priority = 2, .status = 0, .due_yyyymmdd = 20261208, .created_epoch = 200, .category_id = 1 },
        { .id = 3, .priority = 1, .status = 1, .due_yyyymmdd = 20261201, .created_epoch = 300, .category_id = 0 },
        { .id = 4, .priority = 3, .status = 0, .due_yyyymmdd = 20261220, .created_epoch = 400, .category_id = 2 }
    };

    PragmaStats stats;
    int32_t n = pragma_compute_stats(tasks, 4, today, &stats);
    assert(n == 4);
    assert(stats.total == 4);
    assert(stats.done == 1);
    assert(stats.pending == 3);
    assert(stats.urgent == 2);
    assert(stats.overdue == 1);
    assert(stats.due_today == 1);
    assert(stats.high_count == 2);
    assert(stats.medium_count == 1);
    assert(stats.low_count == 1);
    assert(stats.completion_pct == 25);

    int32_t indices[4] = {0};
    int32_t m = pragma_filter_and_sort_tasks(
        tasks, 4, PRAGMA_FILTER_PENDING, PRAGMA_SORT_PRIORITY_DESC, -1, today, indices
    );
    assert(m == 3);
    /* Task 4 (pri 3, epoch 400) before Task 1 (pri 3, epoch 100) before Task 2 (pri 2) */
    assert(tasks[indices[0]].id == 4);
    assert(tasks[indices[1]].id == 1);
    assert(tasks[indices[2]].id == 2);
    assert(tasks[indices[1]].is_overdue == 1);
    assert(tasks[indices[2]].is_due_today == 1);
}

int main(void) {
    test_validation();
    test_classification_and_stats();
    printf("All PRAGMA C core unit tests passed!\n");
    return 0;
}
