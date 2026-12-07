#!/usr/bin/env bash
# The checks CI runs. Run before every push: ./verify.sh
# CI calls this too, so both stay identical. Prints one JSON line at the end.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
start=$(date +%s)
step() { printf '\n== %s\n' "$*"; "$@"; }

# Theme JavaScript parses
if [[ -f theme/theme.js ]]; then step node --check theme/theme.js; fi

# Performance rules (scripts/lint.mjs explains them)
step node scripts/lint.mjs --self-test
step node scripts/lint.mjs

# Unit tests
shopt -s nullglob
tests=(tests/*.test.mjs)
if (( ${#tests[@]} )); then step node --test "${tests[@]}"; fi

# Shell scripts
step shellcheck verify.sh

# ROADMAP.md ticks match the issues (needs gh, signed in, and network)
py=$(command -v python3 || command -v python)
step "$py" scripts/roadmap-check.py --self-test
step "$py" scripts/roadmap-check.py

printf '{"verify":"spicetify-theme-the-void","ok":true,"secs":%d}\n' "$(( $(date +%s) - start ))"
