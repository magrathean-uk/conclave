#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -eq 0 ]; then
  exec node tools/pack.mjs --compile-only
fi
root=$1
output=$2
# Both versions make an engine with the same results to the last bit. Take one of
# them wherever it is installed. ALLOW_ZIG=1 takes the first Zig found.
run_zig() {
  case $1 in
    venv) shift; "$root/.venv/bin/python" -m ziglang "$@" ;;
    path) shift; zig "$@" ;;
  esac
}
selected= found= tested=
for candidate in venv path; do
  version=$(run_zig "$candidate" version 2>/dev/null) || continue
  case $version in 0.17.1|0.14.1) tested=1 ;; *) tested= ;; esac
  if [ -z "$selected" ] || [ "$tested" ]; then
    selected=$candidate found=$version
  fi
  if [ "$tested" ] || [ "${ALLOW_ZIG:-}" = 1 ]; then break; fi
done
if [ -z "$selected" ]; then
  echo 'Zig 0.17.1 not found. See docs/build-and-capture.md.' >&2
  exit 1
fi
if [ -z "$tested" ] && [ "${ALLOW_ZIG:-}" != 1 ]; then
  echo "Expected Zig 0.17.1 or 0.14.1, found $found. See docs/build-and-capture.md, or set ALLOW_ZIG=1 to use it anyway." >&2
  exit 1
fi
run_zig "$selected" c++ -target wasm32-freestanding -std=c++20 -msimd128 -O2 -fno-exceptions -fno-rtti -nostdlib -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export-memory -Wl,--strip-all -Wall -Wextra -Werror src/scene.cpp -o "$output"
