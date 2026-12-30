# Akesis

**Fixes a security bug, then hunts for the same mistake everywhere else.**

[![Tests](https://github.com/sushant-kadadi/akesis/actions/workflows/tests.yml/badge.svg)](https://github.com/sushant-kadadi/akesis/actions/workflows/tests.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A security fix often covers the line in the report and leaves the same mistake in the file next door. Akesis gives the report to four AI agents that find the bug, prove it, fix it, and then look for its siblings. Plain code decides whether the result passes, using checks the agents were never told about. A person decides whether to ship it.

![Akesis's fix for a real OpenEXR bug: it passes all five checks, but a review found two problems, so it is marked not ready to approve](docs/images/fix.png)

## Does it work?

It was tested on 12 real bugs in open-source projects where the project's own first fix missed something. Every AI contestant used the same model, tools and retries. A fix is clean only if the reported bug is gone, the same mistake elsewhere is gone, and nothing that worked before breaks, as far as the benchmark's checks can tell.

| Contestant | Clean fixes | Python | C and C++ | Cost per clean fix |
|---|---|---|---|---|
| One AI agent | 7 of 12 | 3 of 8 | 4 of 4 | $0.17 |
| One agent, also told to look elsewhere | 8 of 12 | 4 of 8 | 4 of 4 | $0.22 |
| **Akesis** | **11 of 12** | **7 of 8** | **4 of 4** | $0.65 |

**This is round one of three, so it isn't a verdict yet.** The whole lead comes from Python. On C and C++ all three did equally well, and Akesis cost more. One of its 11 also has a gap that the checks don't test for. Counting it as a miss would put the lead below the bar. The [results](bench/RESULTS.md) list every case and what the checks missed. The [rule](bench/RULE.md) for winning was written before any case was collected, and the [raw attempts](bench/results/README.md) let you check the score yourself.

**The benchmark also went past its own stopping point.** A later note in the rule said to stop, and count it as a loss for Akesis, if the agent told to look elsewhere got 8 or more clean fixes in round one. It got exactly 8. The run carried on because the real costs were lower than that note assumed. [What happened and when](bench/RULE.md#going-past-the-stopping-point).

## See it in a minute

You need Node 22.21 or newer. No API key, no build, nothing to install.

```bash
git clone https://github.com/sushant-kadadi/akesis.git && cd akesis
node bin/akesis.mjs show                     # a real AI fix, compared with the team's own two fixes
node bin/akesis.mjs replay --run sample      # a recorded recall of a bad update across 12 services
```

Each command writes a page you can open in a browser. The first shows a real run by an AI model. The recall was recorded with scripted agents, not AI, and its page says so.

## Try it on your own code

Point it at a git project and a security fix you've already made. It lists other places that may have the same mistake. It only reads: it doesn't run your code or change any file.

```bash
export ANTHROPIC_API_KEY=...
node bin/akesis.mjs check /path/to/your/project --fix COMMIT
```

This is new. In a first trial on four open-source projects, it flagged code as it was right after a security fix. The projects have since fixed about nine in ten of the places it flagged. It also missed some that we knew about, and the AI may have seen some of those later fixes in training. The [guide](docs/try-it.md) covers what you need, what gets sent to the AI, and how to tell us what it got wrong.

## How it works

```mermaid
flowchart LR
  A[Security report] --> B[Investigator<br/>finds the cause]
  B --> C[Reproducer<br/>proves the bug]
  C --> D[Repairer<br/>fixes it]
  D --> E[Hunter<br/>looks for siblings]
  E -- found more --> D
  E -- none left --> F{{Judge<br/>plain code, hidden checks}}
  F --> G([A person reads it<br/>and decides])
```

| Agent | Job | Can't do |
|---|---|---|
| Investigator | Finds the lines that cause the bug and describes the mistake as a pattern | Change anything |
| Reproducer | Writes a small program that fails because of the bug | Change the project |
| Repairer | Makes the smallest correct change, then builds and tests it | Edit tests, or judge its own work |
| Hunter | Looks for the same pattern in the rest of the code | Change anything |

- **Agents explain, evidence decides.** An agent can say a fix works. Only a recorded build, test or check can make it pass.
- **No bug, no fix.** If the agents can't reproduce the problem, nothing is changed.
- **No agent can ship.** Merging, approving and signing aren't in any agent's [list of tools](agents/permissions.json).
- **Code under test is cut off** from the internet and from your keys.

[How it works](docs/how-it-works.md) has the reasons behind each choice and shows how to add a project.

## Run it on a real bug

This uses your own Claude API key. It needs Linux, git, curl and [uv](https://docs.astral.sh/uv/).

```bash
export ANTHROPIC_API_KEY=...
node bench/bench.mjs run --case gitpython --arm akesis --rounds 1     # took about 2 minutes and $0.22
node bench/bench.mjs score
```

Any of the [12 benchmark bugs](bench/README.md) works the same way. The [OpenEXR walkthrough](docs/openexr.md) is the longer C++ example in the picture.

## What it can't do yet

- **On your own repository, it only finds.** One command looks for the same mistake elsewhere. Fixing and proving a fix still needs a small case file that says how to build and test the project.
- **Passing the checks doesn't mean ready to merge.** Reading the changes afterwards turned up problems that the checks missed. They're listed in the [results](bench/RESULTS.md#what-the-checks-missed).
- **It isn't a full sandbox.** Use a throwaway machine for code you don't trust.
- **The model may have seen some real fixes in training.** Every AI contestant has the same advantage, so trust the gap more than the score.
- Fixing supports Python, C and C++ on Linux. The check only reads, so it also runs on a Mac.

## When a fix turns out to be wrong

Sometimes a fix passes everything, gets merged into eight services, and turns out to be unsafe two months later. Akesis also has a working prototype for that: it finds who took the change, tests who is really exposed, repairs them, and asks a person when a repair would change an answer. [Read about the recall](docs/recall.md).

![The recall waiting for a person: a repair is safe but would move one customer's pickup times by an hour](docs/images/recall.png)

## Find your way around

| Folder | What's there |
|---|---|
| `agents/` | Each agent's instructions, and the tools it may use |
| `src/cve/` | The fixer: steps, tools and judge |
| `src/` | The check, the recall, the gate that decides, and the signed record |
| `bench/` | The benchmark: rule, cases, checks and results |
| `cases/`, `runs/` | The OpenEXR case and saved runs |
| `ui/` | The pages |

There are no packages to install. Run the tests with `npm run test:quick` (about 30 seconds) or `npm test` (adds the C++ fixer, several minutes, needs the C++ tools). The benchmark has its own tests: `npm run test:bench`. The rules for people and AI agents working on this code are in [AGENTS.md](AGENTS.md).

## License

MIT. Patches made from other projects stay under those projects' licenses, listed in [NOTICE.md](NOTICE.md). Akesis was built with Claude's help, and the commit history shows where.
