#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
# Take the tested version wherever it is installed. ALLOW_ZIG=1 takes the first
# one found.
zig= found=
for candidate in '.venv/bin/python -m ziglang' zig; do
  version=$($candidate version 2>/dev/null) || continue
  if [ -z "$zig" ] || [ "$version" = 0.14.1 ]; then
    zig=$candidate found=$version
  fi
  if [ "$found" = 0.14.1 ] || [ "${ALLOW_ZIG:-}" = 1 ]; then break; fi
done
if [ -z "$zig" ]; then
  echo 'Zig 0.14.1 not found. See docs/build-and-capture.md.' >&2
  exit 1
fi
if [ "$found" != 0.14.1 ] && [ "${ALLOW_ZIG:-}" != 1 ]; then
  echo "Expected Zig 0.14.1, found $found. See docs/build-and-capture.md, or set ALLOW_ZIG=1 to use it anyway." >&2
  exit 1
fi
$zig c++ -target wasm32-freestanding -std=c++20 -msimd128 -O2 -fno-exceptions -fno-rtti -nostdlib -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export-memory -Wl,--strip-all -Wall -Wextra -Werror src/scene.cpp -o build/scene.wasm
