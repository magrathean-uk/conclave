#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
if [ -x .venv/bin/python ] && .venv/bin/python -c 'import ziglang' 2>/dev/null; then
  set -- .venv/bin/python -m ziglang
elif command -v zig >/dev/null; then
  set -- zig
else
  echo 'Zig 0.14.1 not found. See docs/build-and-capture.md.' >&2
  exit 1
fi
version=$("$@" version)
if [ "$version" != 0.14.1 ] && [ "${ALLOW_ZIG:-}" != 1 ]; then
  echo "Expected Zig 0.14.1, found $version. See docs/build-and-capture.md, or set ALLOW_ZIG=1 to use it anyway." >&2
  exit 1
fi
"$@" c++ -target wasm32-freestanding -std=c++20 -msimd128 -O2 -fno-exceptions -fno-rtti -nostdlib -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export-memory -Wl,--strip-all -Wall -Wextra -Werror src/scene.cpp -o build/scene.wasm
