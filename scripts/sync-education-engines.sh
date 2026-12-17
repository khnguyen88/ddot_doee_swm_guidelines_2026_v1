#!/usr/bin/env bash
# Copies the engine (calc/aggregate/parse.mjs) from summary_calculator to the
# education app and the comp sheets app. All three copies must stay
# byte-identical (education/tests/engine-parity.test.mjs).
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
mkdir -p "$ROOT/comp_sheets/src"
for f in calc.mjs aggregate.mjs parse.mjs; do
  cp "$ROOT/summary_calculator/src/$f" "$ROOT/education/src/$f"
  cp "$ROOT/summary_calculator/src/$f" "$ROOT/comp_sheets/src/$f"
done
echo "Education and comp_sheets engine files synced from summary_calculator"
