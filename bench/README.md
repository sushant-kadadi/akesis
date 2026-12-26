# Does Akesis clearly beat the cheap alternative?

`RULE.md` says who competes, what counts as a clean fix and what counts as a win. It was written before any case was collected.

Eight real Python projects. In each one a published security fix missed something, and a second advisory followed.

| Case | First advisory | What the first fix missed |
|---|---|---|
| asyncssh | A login name with `../` picks the key file | `~` and `${VAR}` in the name do the same |
| django-cms | Staff without permission can open the structure page | The preview and edit pages |
| flyto | Image tools write outside the allowed folder | CSV, copy and move tools |
| gitpython | Cloning fills in `$VARIABLES` in an address | Adding a remote or a submodule |
| glances | A process name can redirect a command | The same text inside a list |
| nltk | A view reads files outside the data folder | It still reveals whether a file exists, and its size |
| pydantic-ai | Other spellings of the cloud metadata address get through | Spellings with a zone, such as `%eth0` |
| trestle | Text in a data file is run as a template | Text in an included file |

## Run it

Needs Linux, Node 22.21 or newer, git, curl and [uv](https://docs.astral.sh/uv/).

```bash
node bench/bench.mjs verify                          # proves the checks, no AI
export ANTHROPIC_API_KEY=...                          # stays on this computer
node bench/bench.mjs run --runs 1 --case nltk         # try one case first
node bench/bench.mjs run                              # everything: 8 cases, 3 runs each
node bench/bench.mjs score
node --test bench/test/bench.test.mjs                 # plumbing, with a stand-in model
```

A stopped run picks up where it left off. Every attempt is saved in `bench/runs/` with its change, cost and check results.

Or run it on GitHub: add `ANTHROPIC_API_KEY` as a repository secret, open Actions, pick "Benchmark" and select Run workflow.

## How the checks were proved

`verify` runs each case on four versions of the code: no fix, the project's first fix, its first and later fix together, and a complete fix written a different way. The last one tests that the checks don't demand one particular solution.

## Know before you trust a result

- Eight cases is a small test. If Akesis were truly no better than its rivals, this rule would call it a winner less than 1 time in 100. If it were truly 30 points better, the rule would only notice about 6 times in 10. (Simulated, 20,000 rounds.) A loss doesn't rule out a smaller edge.
- The models may have seen the real fixes in training. That could raise every AI score, so trust the gap more than the level.
- The hidden checks were written for this benchmark, using the projects' own regression tests as a guide. They use harmless values. The advisories are read from GitHub's public database when a case is set up, so no attack code is stored here.
- Code under test runs with no internet, and can't see the answers, earlier results or your key. It isn't a full sandbox, so use a throwaway machine.
