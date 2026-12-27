# Raw attempts

One file per attempt: `round-1/<case>.<contestant>.<round>.json`. The contestants are `dependabot` (the project's own first fix), `one` (one agent), `oneplus` (one agent plus a sentence) and `akesis`.

Work out the score yourself. It needs Node 22.21 or newer, and no key:

```bash
BENCH_RUNS=bench/results/round-1 node bench/bench.mjs score
```

| Field | What it is |
|---|---|
| `checks`, `clean`, `broke` | Which checks passed, and the result |
| `patch` | The exact change |
| `said`, `hunted` | What the agents wrote, and the other places Akesis's hunter reported |
| `notes` | The end of the output from any check that failed |
| `cost`, `usage`, `seconds` | Price in dollars, tokens, and time |
| `exam` | A fingerprint of the case, checks and agents. Only attempts with the current one count |
| `heldBack` | The score is here, but the change and the agents' notes are still being cleared |

**How they were checked.** Before a file went in, every place its agents changed or reported was compared with that project's current code, in December 2026. An AI fix can point to a bug that is still open, and those are reported privately first.
