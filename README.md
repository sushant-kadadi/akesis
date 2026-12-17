# Akesis

**Fixes a CVE in a large codebase, then hunts for the same mistake the fix missed.**

Akesis has two parts: a CVE fixer for large C++ projects, and a recall system for fixes that turn out to be wrong.

## Part 1: fix a CVE in a large C++ project

The example is real. In April 2026, OpenEXR fixed CVE-2026-41142, an integer overflow in one file. Overflows of the same kind stayed in neighbouring files until November. On the same April code, with memory and overflow checkers on:

| Fix | Existing tests | Reported overflow | Same mistake elsewhere |
|---|---|---|---|
| None | pass | fails | 2 fail |
| April | pass | passes | 2 fail |
| November, moved back | pass | passes | pass |
| Akesis's agents, one run, Dec 17, 2026 | pass | passes | pass |

That run used Claude Sonnet 5.5, about 8 minutes and about $0.75 of tokens. **It isn't ready to approve.** Reading the change afterwards turned up two problems the checks don't cover: it refuses some images that worked before, and a sampling rate of 0 still crashes, which the April fix handled. The details are in `runs/cve-openexr-41142/review.json` and on the page.

Four agents work from the advisory and the April code only: an investigator, a reproducer, a repairer and a hunter that looks for the same mistake elsewhere. A judge, which is plain code, then runs checks the agents were never told about.

```bash
sudo apt install cmake ninja-build g++          # Linux, Node 22.21 or newer
node bin/akesis.mjs cve                      # judge the team's fixes, no AI
export ANTHROPIC_API_KEY=...
node bin/akesis.mjs cve --agents claude        # read the change on the page it writes
node bin/akesis.mjs approve --as "Your Name"   # only works if every check passed
```

Or run it on GitHub: add `ANTHROPIC_API_KEY` as a repository secret, open Actions, pick "AI fix" and select Run workflow. The finished page is attached to the run.

`AKESIS_MAX_TOKENS` stops a run that uses too many tokens. The default is 4,000,000.

**What to know before you trust it**

- There are no scripted agents here. They could only paste in a known answer.
- The upstream history is removed from the agents' copy, but a model may have seen OpenEXR's fixes in training. Say so when you show a result.
- The November patch was written for newer code and moved back by hand, changing only the overflow arithmetic.
- The check for the reported overflow is ours. The other two are OpenEXR's own November regression tests.
- Code under test runs without network access or your environment variables, as your own user. It isn't a full sandbox, so use a throwaway machine.
- One project and one CVE so far. It builds with CMake; Bazel isn't connected.

`cases/openexr-41142/*.patch` is adapted from OpenEXR, BSD-3-Clause, Copyright Contributors to the OpenEXR Project.

## Part 2: recall a fix that turned out to be wrong

A scanner says a fix is clean. The tests pass. An agent merges it into eight services. Two months later you learn the fix is unsafe. Who took it, who is really exposed, and how do you repair them without causing a new problem?

Akesis traces the change, attacks every service that has it, repairs the exposed ones, attacks the repairs, and leaves a signed record.

### Run the recall

Needs Node 22.21 or newer, npm, git and internet access.

```bash
node bin/akesis.mjs serve        # then open http://localhost:4310
node bin/akesis.mjs run --approve-as "Your Name"
npm test
```

To use AI agents instead of the scripted ones:

```bash
export ANTHROPIC_API_KEY=...        # stays on your computer
node bin/akesis.mjs run --agents claude --approve-as "Your Name" --out ai-run
node bin/akesis.mjs replay --run ai-run --to replay.html
```

Set `AKESIS_MODEL` to change the model. The default is `claude-sonnet-5-5`.

### How the recall works

| Agent | Job | Can't do |
|---|---|---|
| Tracer | Finds who took the change, from lockfiles and git history | Change anything |
| Challenger | Attacks services and repairs, compares behavior | Change anything |
| Fixer | Changes a version on a branch and runs the tests | Merge, or judge its own work |
| Coordinator | Shares lessons, proposes a new rule | Approve the rule |

- **Agents explain, evidence decides.** `src/gate.mjs` is plain code and reads only recorded tool results. If an agent says a service is safe and the attack got through, the attack wins. There's a test for an agent that does exactly that.
- **Permissions are per agent** (`agents/permissions.json`). No agent has a tool for merging, approving or signing.
- **People decide** when a repair changes an answer, and before any rule changes.

### What is real in the recall

- The library versions, advisories, installs, git history, attack results and behavior changes are real.
- The jsonata story is real. Version 2.2.2 was adopted by real projects as a security fix, and [a new escape was reported on November 12, 2026](https://github.com/jsonata-js/jsonata/issues/859).
- The company and its twelve services are samples.
- The bundled run in `runs/sample` used **scripted agents, not an AI model**. The AI path is tested against a stand-in API, which checks the plumbing and not a model's judgment.

Akesis contains no attack code. It reads checks that [Uptime Kuma](https://github.com/louislam/uptime-kuma) publishes in its own tests, at one pinned commit, and refuses them if the hash differs. They only do arithmetic.

### Limits of the recall

- One library, one ecosystem (npm) and one kind of change so far.
- It relies on published attack checks. Where none exist, someone has to write them, and that is the hard part.
- Behavior is compared on a few sample requests per service. A change outside them won't be seen.
- "Not exposed" means these three attacks failed. It isn't proof of safety.
- "Release" here means merged, tagged and rechecked in a local repository. Nothing is deployed.
- Services run under Node's permission model, which limits files and processes but isn't a full sandbox. Run untrusted code in a container or virtual machine.
- The signing key is a local demo key. Live mode has no login and only listens on your own computer.

## Next

GitHub and GitLab connectors, a container per service, and a second library to prove the design isn't built around this one.
