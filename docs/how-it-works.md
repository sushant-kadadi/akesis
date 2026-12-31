# How Akesis works

## The problem

A security report names one place. The mistake behind it is often in several. The first fix closes the reported place, the scanner goes quiet, and the rest stay open until someone reports them too.

A search of the 12,858 advisories that GitHub reviewed in 2026 found 386 that describe an earlier fix as incomplete. That is about 3%. The search looked for wording, so the number is approximate.

## The steps

1. **Understand.** The investigator reads the report and the code. It returns the exact place, the cause, and the mistake described as a general pattern. That pattern is what makes the hunt possible.
2. **Reproduce.** The reproducer writes a small program that must fail on the current code. It gets three tries. If none of them shows the bug, the run stops and nothing is changed.
3. **Fix.** The repairer changes the code. It must build, pass the project's own tests and pass the reproduction. If it doesn't, the repairer sees why and tries again, for up to four tries in all.
4. **Hunt.** The hunter gets the pattern and the place that was fixed, and looks for more. It must give a file and a line. Places that don't exist are thrown away. Real ones go back to the repairer. This happens up to three times, or until the hunter finds nothing.
5. **Judge.** Plain code builds the result and runs every check, including the hidden ones.
6. **Decide.** A person reads the change. Approval signs a record of exactly what was approved. A fix that failed a check can't be approved, and neither can one that was edited after it was checked.

## Why it's built this way

**Why four agents and not one?** An agent that has just written a fix tends to believe in it. The hunter starts fresh, didn't write the fix, and is told to assume the mistake is somewhere else. The [benchmark](../bench/RESULTS.md) tests whether this is worth the extra cost. So far it helps on Python and makes no difference on C and C++.

**Why is the judge plain code?** An AI that grades an AI can be talked into a pass. The judge only reads exit codes and recorded results. In the recall there is a test with an agent that lies, and the evidence overrules it.

**Why hide the checks?** An agent that knows the checks can satisfy them without fixing the problem. Hidden checks show whether the fix really covers the mistake.

**Why limit tools per agent?** It makes mistakes smaller. The hunter can't change code, so it can't quietly "fix" what it was asked to report. No agent can merge, approve or sign, so nothing ships without a person.

**Why isolate the code under test?** An agent's program runs on your machine. It gets no internet, no keys and no view of the answers. This is separation inside Linux, not a full sandbox.

## The check

`akesis check` is the hunt on its own, for any git project. One agent reads the fix and describes the mistake, or each mistake if there are several. A second looks for each one elsewhere. A third tries to prove each result wrong, because the agent that found something isn't the right one to judge it. Places that don't exist are dropped by plain code.

It reads committed code through git and nothing else, so the agents can't open other files, run the project or change it. The results are leads for a person. No test proves them, which is the main difference from a full run.

## What a run costs

On the 12 benchmark bugs, Akesis cost between $0.19 and $1.55 per bug, $0.60 on average, with Claude Sonnet 5.5. It took about 5 minutes per bug on average. Set `AKESIS_MAX_TOKENS` to stop a run that uses too much. The default is 4,000,000. Set `AKESIS_MODEL` to change the model.

## Add a project

A project is a folder in `bench/cases/`. The easiest start is to copy one in the same language.

| File | What it's for |
|---|---|
| `case.json` | The repository, the vulnerable commit, the fixes, the folder agents may edit, and the tests to run |
| `requirements.lock` or `CMakeLists.txt` | How to install or build it |
| `reported.*` | Fails while the reported bug is there |
| `elsewhere.*` | Fails while the same mistake is still somewhere else |
| `works.*` | Passes before and after a good fix |
| `another.patch` | A complete fix written a different way, to show the checks accept more than one answer |

Then run `node bench/bench.mjs verify --case your-case`. It checks the project four ways without using AI: unfixed, after the first fix, after the later fix, and with your alternative fix.
