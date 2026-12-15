#!/usr/bin/env bash
# Give one session its own copy of the app: folder, branch, database and ports, so it can't break the demo on 5173.
# Usage: scripts/worktree.sh <name> <n>    e.g. scripts/worktree.sh dashboard 1
#   -> ../rfp-brief-dashboard on branch v2/dashboard, UI on 5173+n, API on 8787+n
set -euo pipefail
name=${1:?name}; n=${2:?number 1-9}
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
dir="$(dirname "$root")/rfp-brief-$name" # a sibling, so ../rfp-rag and ../fwdbuild... resolve the same as from rfp-brief

git -C "$root" worktree add -b "v2/$name" "$dir"
mkdir -p "$dir/data"
[ -d "$root/data/uploads" ] && cp -R "$root/data/uploads" "$dir/data/"
# consistent copy of the live database even while the demo's API has it open (WAL)
node -e 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec(`VACUUM INTO '"'"'${process.argv[2]}'"'"'`)' "$root/data/app.db" "$dir/data/app.db"
# the key stays in one place: link, never copy
[ -e "$root/.env" ] && ln -s "$root/.env" "$dir/.env"
(cd "$dir" && pnpm install --frozen-lockfile --silent)

echo "Ready: $dir (branch v2/$name)"
echo "Run:   cd \"$dir\" && PORT=$((8787 + n)) API_PORT=$((8787 + n)) VITE_PORT=$((5173 + n)) pnpm dev"
echo "Open:  http://127.0.0.1:$((5173 + n))"
