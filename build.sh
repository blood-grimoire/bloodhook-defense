#!/usr/bin/env bash
# Builds dist/index.html: one page with the Blood module inside it.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CC="${BLOOD_CC:-$(command -v clang || command -v clang-23)}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(command -v wasm-ld || command -v wasm-ld-23)}"
mkdir -p dist build
blood build web --emit cdylib --target wasm32-unknown-unknown -o build/game.wasm
cp build/game.wasm dist/game.wasm
python3 pack.py
