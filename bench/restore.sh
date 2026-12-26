#!/usr/bin/env bash
# Brings back results from earlier workflow runs, newest first, so finished attempts aren't paid for twice.
# usage: restore.sh CASE...   needs GH_TOKEN and GITHUB_REPOSITORY
set -euo pipefail
out="${BENCH_RUNS:-$(cd "$(dirname "$0")" && pwd)/runs}"; mkdir -p "$out"
for case in "$@"; do
  # Failing here is safer than carrying on: without the earlier results, everything would be paid for again.
  ids=$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/artifacts?name=runs-$case&per_page=100" --jq '.artifacts[] | select(.expired | not) | [.created_at, .id] | @tsv' | sort -r | cut -f2)
  for id in $ids; do
    tmp=$(mktemp -d); gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$tmp/a.zip"
    unzip -qnj "$tmp/a.zip" "$case.*.json" -d "$out"; rm -rf "$tmp"
  done
  echo "$case: $(find "$out" -name "$case.*.json" | wc -l) earlier results"
done
