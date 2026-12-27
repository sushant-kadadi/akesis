# Does Akesis clearly beat the cheap alternative?

**After round one of three:** Akesis 11 of 12 clean fixes, one agent plus a sentence 8, one agent 7. See the [results](RESULTS.md).

[`RULE.md`](RULE.md) says who competes, what counts as a clean fix and what counts as a win. The pass rule was written before any case was collected. Later notes are dated.

Twelve real projects: eight in Python, four in C and C++. In each one the first fix for a security problem missed something, and a second fix followed.

| C and C++ | First report | What the first fix missed |
|---|---|---|
| assimp | Bad positions in an X3D file write outside an array | The same write when each face has one color |
| cpp-httplib | A line break in the address adds a header to a request | A line break in the method does the same |
| libraw | A very wide image overflows the row length in one Raspberry Pi parser | The other Raspberry Pi parser |
| libsndfile | A huge sample rate overflows the header arithmetic | Two more encodings |

| Python | First report | What the first fix missed |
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

Needs Linux, Node 22.21 or newer, git, curl and [uv](https://docs.astral.sh/uv/). For the C and C++ cases: `sudo apt install cmake ninja-build g++`.

```bash
node bench/bench.mjs verify                          # proves the checks, no AI
export ANTHROPIC_API_KEY=...                          # stays on this computer
node bench/bench.mjs run --rounds 1 --case nltk       # try one case first
node bench/bench.mjs run --rounds 1                   # one round of all 12 cases
node bench/bench.mjs run --rounds 3                   # the rest, for a verdict
node bench/bench.mjs score
node --test bench/test/bench.test.mjs                 # plumbing, with a stand-in model
```

A stopped run picks up where it left off. Every attempt is saved in `bench/runs/` with its change, cost and check results.

Or run it on GitHub, in a private copy of this repository: add `ANTHROPIC_API_KEY` as a repository secret, open Actions, pick "Benchmark" and select Run workflow. As it opens, the form is set to a trial on one case. Type `all` for every case. Choose "single agents only" to leave Akesis for later. Earlier results are picked up by themselves, so raising the rounds from 1 to 3 only pays for rounds 2 and 3. GitHub normally deletes the stored results after 90 days. A copy of the score and every attempt is kept on the `benchmark-results` branch.

**Keep new raw attempts private until they're checked.** These are real projects, and an AI fix can point to a bug that is still open. [`results/`](results/README.md) holds the ones that have been checked. Both paid workflows refuse to run in a public repository, because anyone can read its logs and results. If you find an open bug, report it to that project privately before you publish anything.

## How the checks were proved

`verify` runs each case on four versions of the code: no fix, the project's first fix, its first and later fix together, and a complete fix written a different way. The last one tests that the checks don't demand one particular solution.

## Know before you trust a result

- Twelve cases is a small test. If Akesis were truly no better than its rivals, this rule would call it a winner less than 1 time in 100. If it were truly 30 points better, the rule would only notice about 6 times in 10. At 40 points it would notice about 9 times in 10. (Simulated, 12,000 rounds.) A loss doesn't rule out a smaller edge.
- Four C and C++ cases are too few for a verdict on that language alone.
- The models may have seen the real fixes in training. That could raise every AI score, so trust the gap more than the level.
- The hidden checks were written for this benchmark, using the projects' own regression tests as a guide. They use harmless values. The Python advisories are read from GitHub's public database when a case is set up, so no attack code is stored here. The C and C++ reports were written for this benchmark from the first fix's own description.
- Code under test runs with no internet, and can't see the answers, earlier results or your key. It isn't a full sandbox, so use a throwaway machine.
