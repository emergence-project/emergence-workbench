# Builds the Lean code, then writes one entry per @[claim "label"] to RW_CHECK_OUT.
set -e
tools=$(cd "$(dirname "$0")" && pwd)
cd "$RW_CHECK_LEAN"
lake build
lake env lean "$tools/report.lean"
