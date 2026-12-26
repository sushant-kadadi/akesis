#!/usr/bin/env bash
# Saves the score and every attempt on a branch of their own, so they can be read later without downloading anything.
# usage: publish.sh SCORE.txt   needs GH_TOKEN and GITHUB_REPOSITORY
set -euo pipefail
branch=benchmark-results
runs="${BENCH_RUNS:-$(cd "$(dirname "$0")" && pwd)/runs}"
remote="${RESULTS_REMOTE:-https://github.com/$GITHUB_REPOSITORY.git}"
score=$(realpath "$1"); work=$(mktemp -d); trap 'rm -rf "$work"' EXIT; cd "$work"
# The token goes in through the environment, so it never shows up in a command line or a saved file.
if [ -n "${GH_TOKEN:-}" ]; then
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
fi
git init -q -b "$branch"; git remote add origin "$remote"
# Exit code 2 means the branch isn't there yet. Anything else is a real failure, and must not look like a fresh start.
found=0; git ls-remote --exit-code --heads origin "$branch" > /dev/null || found=$?
case $found in 0) git fetch -q --depth 1 origin "$branch"; git reset -q --hard FETCH_HEAD ;; 2) ;; *) echo "Couldn't reach the repository"; exit 1 ;; esac
mkdir -p runs; find "$runs" -maxdepth 1 -name '*.*.*.json' -exec cp {} runs/ \;
if [ -f "$runs/verdict.json" ]; then cp "$runs/verdict.json" .; else rm -f verdict.json; fi
{ echo "# Benchmark results"; echo; echo "Written by the Benchmark workflow. The rule is in \`bench/RULE.md\` on the main branch."; echo; echo '```'; cat "$score"; echo '```'; } > README.md
git add -A
if git diff --cached --quiet; then echo "Nothing new to save"; exit 0; fi
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m "Benchmark results: $(ls runs | wc -l) attempts${GITHUB_RUN_ID:+, run $GITHUB_RUN_ID}"
git push -q origin "HEAD:refs/heads/$branch"
echo "Saved $(ls runs | wc -l) attempts to the $branch branch"
