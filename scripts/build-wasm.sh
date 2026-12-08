#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/wasm"
mkdir -p "$OUT_DIR"

CLANG_BIN="${WASM_CLANG:-}"
if [[ -z "$CLANG_BIN" ]]; then
  if [[ -x "$HOME/.local/wasi-sdk/bin/clang" ]]; then
    CLANG_BIN="$HOME/.local/wasi-sdk/bin/clang"
  elif command -v clang >/dev/null 2>&1; then
    CLANG_BIN="$(command -v clang)"
  elif command -v wasm-clang >/dev/null 2>&1; then
    CLANG_BIN="$(command -v wasm-clang)"
  else
    echo "Error: No WebAssembly-capable clang found. Install wasi-sdk or clang." >&2
    exit 1
  fi
fi

echo "Compiling PRAGMA C core to WebAssembly using: $CLANG_BIN"

"$CLANG_BIN" \
  --target=wasm32 \
  -O2 \
  -nostdlib \
  -Wall -Wextra -Werror \
  -Wl,--no-entry \
  -Wl,--export-dynamic \
  -o "$OUT_DIR/pragma_core.wasm" \
  "$ROOT_DIR/c-core/validation.c" \
  "$ROOT_DIR/c-core/tasks.c" \
  "$ROOT_DIR/c-core/statistics.c" \
  "$ROOT_DIR/c-core/sorting.c"

ls -lh "$OUT_DIR/pragma_core.wasm"
echo "WebAssembly build succeeded: $OUT_DIR/pragma_core.wasm"
