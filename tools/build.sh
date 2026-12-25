#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -x .research/cross/usr/bin/arm-none-eabi-gcc ]]; then
 export PATH="$PWD/.research/cross/usr/bin:$PATH"
 export LD_LIBRARY_PATH="$PWD/.research/cross/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
mkdir -p build web/public/kit
python3 firmware/tools/dng_header.py firmware/mods/dng_header.h
for target in v008 v012; do
 python3 firmware/build_payload.py --fw "$target" -o "build/$target.bin"
 cp "build/$target.bin" "web/public/kit/$target.arm"
done
python3 tools/make_kit.py
