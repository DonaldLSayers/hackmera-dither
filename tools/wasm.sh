#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if command -v zig >/dev/null; then cc=(zig cc); elif [[ -x .research/webtest/node_modules/@ryoppippi/zig-linux-x64/zig ]]; then
 cc=(.research/webtest/node_modules/@ryoppippi/zig-linux-x64/zig cc)
else cc=(clang); fi
"${cc[@]}" -target wasm32-freestanding -O3 -nostdlib -ffreestanding -fno-builtin -g0 -Wl,--strip-all -Wl,--no-entry -Wl,--export-memory -Wl,--export=__heap_base \
  -Wl,--export=hm_legacy -Wl,--export=hm_grade -Wl,--export=hm_apply -Wl,--export=hm_raw -Wl,--export=hm_scratch -Wl,--export=hm_from_rgba -Wl,--export=hm_to_rgba \
  firmware/core/{film,raw,grade,retro}.c -o web/public/kit/film.wasm
