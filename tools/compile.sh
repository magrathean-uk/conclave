#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
if command -v zig >/dev/null; then
  set -- zig
else
  set -- .venv/bin/python -m ziglang
fi
"$@" c++ -target wasm32-freestanding -std=c++20 -msimd128 -O2 -fno-exceptions -fno-rtti -nostdlib -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export-memory -Wl,--strip-all -Wall -Wextra -Werror src/scene.cpp -o build/scene.wasm
