#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
# Both versions make an engine with the same results to the last bit. Take one of
# them wherever it is installed. ALLOW_ZIG=1 takes the first Zig found.
zig= found= tested=
for candidate in '.venv/bin/python -m ziglang' zig; do
  version=$($candidate version 2>/dev/null) || continue
  case $version in 0.17.1|0.14.1) tested=1 ;; *) tested= ;; esac
  if [ -z "$zig" ] || [ "$tested" ]; then
    zig=$candidate found=$version
  fi
  if [ "$tested" ] || [ "${ALLOW_ZIG:-}" = 1 ]; then break; fi
done
if [ -z "$zig" ]; then
  echo 'Zig 0.17.1 not found. See docs/build-and-capture.md.' >&2
  exit 1
fi
if [ -z "$tested" ] && [ "${ALLOW_ZIG:-}" != 1 ]; then
  echo "Expected Zig 0.17.1 or 0.14.1, found $found. See docs/build-and-capture.md, or set ALLOW_ZIG=1 to use it anyway." >&2
  exit 1
fi
$zig c++ -target wasm32-freestanding -std=c++20 -msimd128 -O2 -fno-exceptions -fno-rtti -nostdlib -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export-memory -Wl,--strip-all -Wall -Wextra -Werror src/scene.cpp -o build/scene.wasm
