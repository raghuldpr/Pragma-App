#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$ROOT_DIR/tests/test_c_core"

gcc -O2 -Wall -Wextra -Werror -I"$ROOT_DIR/c-core" \
  "$ROOT_DIR/tests/test_c_core.c" \
  "$ROOT_DIR/c-core/validation.c" \
  "$ROOT_DIR/c-core/tasks.c" \
  "$ROOT_DIR/c-core/statistics.c" \
  "$ROOT_DIR/c-core/sorting.c" \
  -o "$BIN"

"$BIN"
rm -f "$BIN"
