#include "pragma.h"

static int is_space(char c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\v' || c == '\f';
}

static char to_lower_ascii(char c) {
    if (c >= 'A' && c <= 'Z') {
        return (char)(c + ('a' - 'A'));
    }
    return c;
}

static int is_email_char(char c) {
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) {
        return 1;
    }
    switch (c) {
        case '.': case '_': case '-': case '+': case '!': case '#':
        case '$': case '%': case '&': case '\'': case '*': case '/':
        case '=': case '?': case '^': case '`': case '{': case '|':
        case '}': case '~':
            return 1;
        default:
            return 0;
    }
}

static int is_domain_char(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
           (c >= '0' && c <= '9') || c == '-' || c == '.';
}

static int is_leap_year(int32_t year) {
    return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0);
}

PRAGMA_EXPORT int32_t pragma_validate_full_name(const char *name) {
    if (!name) return 0;
    const char *p = name;
    while (*p && is_space(*p)) p++;

    int32_t len = pragma_strlen(p);
    while (len > 0 && is_space(p[len - 1])) len--;

    if (len < 2 || len > PRAGMA_MAX_NAME_LEN) return 0;

    for (int32_t i = 0; i < len; i++) {
        unsigned char c = (unsigned char)p[i];
        if (c < 32 && c != '\t') return 0;
    }
    return 1;
}

PRAGMA_EXPORT int32_t pragma_validate_email(const char *email) {
    if (!email) return 0;
    int32_t len = pragma_strlen(email);
    if (len < 5 || len > PRAGMA_MAX_EMAIL_LEN) return 0;

    int32_t at_pos = -1;
    for (int32_t i = 0; i < len; i++) {
        char c = email[i];
        if (is_space(c)) return 0;
        if (c == '@') {
            if (at_pos != -1) return 0; /* multiple @ */
            at_pos = i;
        }
    }

    if (at_pos <= 0 || at_pos >= len - 3) return 0;

    /* Validate local part */
    if (email[0] == '.' || email[at_pos - 1] == '.') return 0;
    for (int32_t i = 0; i < at_pos; i++) {
        if (!is_email_char(email[i])) return 0;
        if (email[i] == '.' && i + 1 < at_pos && email[i + 1] == '.') return 0;
    }

    /* Validate domain part */
    const char *domain = email + at_pos + 1;
    int32_t dlen = len - at_pos - 1;
    if (domain[0] == '.' || domain[0] == '-' || domain[dlen - 1] == '.' || domain[dlen - 1] == '-') {
        return 0;
    }

    int32_t dot_count = 0;
    int32_t last_dot = -1;
    for (int32_t i = 0; i < dlen; i++) {
        if (!is_domain_char(domain[i])) return 0;
        if (domain[i] == '.') {
            if (i > 0 && domain[i - 1] == '.') return 0;
            dot_count++;
            last_dot = i;
        }
    }

    if (dot_count < 1) return 0;
    if (dlen - last_dot - 1 < 2) return 0; /* TLD must be >= 2 chars */
    return 1;
}

PRAGMA_EXPORT int32_t pragma_is_gmail(const char *email) {
    if (!pragma_validate_email(email)) return 0;
    const char *at = email;
    while (*at && *at != '@') at++;
    if (*at != '@') return 0;
    at++;

    const char *target = "gmail.com";
    int32_t i = 0;
    while (at[i] && target[i]) {
        if (to_lower_ascii(at[i]) != target[i]) return 0;
        i++;
    }
    return at[i] == '\0' && target[i] == '\0';
}

PRAGMA_EXPORT int32_t pragma_validate_password(const char *password) {
    if (!password) return 0;
    int32_t len = pragma_strlen(password);
    if (len < PRAGMA_MIN_PASSWORD_LEN || len > PRAGMA_MAX_PASSWORD_LEN) return 0;

    int32_t has_non_space = 0;
    for (int32_t i = 0; i < len; i++) {
        if (!is_space(password[i])) {
            has_non_space = 1;
            break;
        }
    }
    return has_non_space;
}

PRAGMA_EXPORT int32_t pragma_validate_task_title(const char *title) {
    if (!title) return 0;
    const char *p = title;
    while (*p && is_space(*p)) p++;

    int32_t len = pragma_strlen(p);
    while (len > 0 && is_space(p[len - 1])) len--;

    if (len < 1 || len > PRAGMA_MAX_TITLE_LEN) return 0;
    return 1;
}

PRAGMA_EXPORT int32_t pragma_validate_task_description(const char *desc) {
    if (!desc) return 1; /* optional */
    int32_t len = pragma_strlen(desc);
    return len <= PRAGMA_MAX_DESC_LEN ? 1 : 0;
}

PRAGMA_EXPORT int32_t pragma_is_valid_priority(int32_t priority) {
    return (priority >= PRAGMA_PRI_LOW && priority <= PRAGMA_PRI_HIGH) ? 1 : 0;
}

PRAGMA_EXPORT int32_t pragma_normalize_priority(int32_t priority) {
    if (priority < PRAGMA_PRI_LOW || priority > PRAGMA_PRI_HIGH) {
        return PRAGMA_PRI_MEDIUM;
    }
    return priority;
}

PRAGMA_EXPORT int32_t pragma_normalize_category(const char *category) {
    if (!category) return PRAGMA_CAT_OTHER;

    char lower[32];
    int32_t i = 0;
    while (category[i] && i < 31) {
        lower[i] = to_lower_ascii(category[i]);
        i++;
    }
    lower[i] = '\0';

    if (pragma_strcmp(lower, "work") == 0)     return PRAGMA_CAT_WORK;
    if (pragma_strcmp(lower, "personal") == 0) return PRAGMA_CAT_PERSONAL;
    if (pragma_strcmp(lower, "health") == 0)   return PRAGMA_CAT_HEALTH;
    if (pragma_strcmp(lower, "finance") == 0)  return PRAGMA_CAT_FINANCE;
    if (pragma_strcmp(lower, "learning") == 0) return PRAGMA_CAT_LEARNING;
    return PRAGMA_CAT_OTHER;
}

PRAGMA_EXPORT int32_t pragma_validate_status_str(const char *status) {
    if (!status) return -1;
    if (pragma_strcmp(status, "pending") == 0) return PRAGMA_STATUS_PENDING;
    if (pragma_strcmp(status, "done") == 0)    return PRAGMA_STATUS_DONE;
    return -1;
}

PRAGMA_EXPORT int32_t pragma_parse_date_yyyymmdd(const char *date_str) {
    if (!date_str || date_str[0] == '\0') return 0;
    if (pragma_strlen(date_str) != 10) return -1;
    if (date_str[4] != '-' || date_str[7] != '-') return -1;

    for (int32_t i = 0; i < 10; i++) {
        if (i == 4 || i == 7) continue;
        if (date_str[i] < '0' || date_str[i] > '9') return -1;
    }

    int32_t year  = (date_str[0] - '0') * 1000 + (date_str[1] - '0') * 100 +
                    (date_str[2] - '0') * 10 + (date_str[3] - '0');
    int32_t month = (date_str[5] - '0') * 10 + (date_str[6] - '0');
    int32_t day   = (date_str[8] - '0') * 10 + (date_str[9] - '0');

    if (year < 1970 || year > 2100) return -1;
    if (month < 1 || month > 12) return -1;

    static const int32_t days_in_month[12] = {31,28,31,30,31,30,31,31,30,31,30,31};
    int32_t max_day = days_in_month[month - 1];
    if (month == 2 && is_leap_year(year)) max_day = 29;
    if (day < 1 || day > max_day) return -1;

    return year * 10000 + month * 100 + day;
}
