#!/usr/bin/env bash
# Rebuilds vendor/fm1_web.wasm: fm1-emu at the commit used here, plus the USB patch. Needs git, Rust and its wasm32 target.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; work="$(mktemp -d)"
git clone https://github.com/joakimeriksson/fm1-emu "$work"
cd "$work" && git checkout 80943d68cb508865701e057a755be468e51d8837 && git apply "$here/usb-for-the-page.patch"
export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 RUSTFLAGS="-Cllvm-args=-inline-threshold=2000 -Clink-arg=--export-table -Clink-arg=--growable-table"
cargo build --release -p fm1-web --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/fm1_web.wasm "$here/../vendor/"
