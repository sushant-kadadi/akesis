# Does Akesis clearly beat the cheap alternative?

Written before any case was collected.

## The claim
Given a security advisory, Akesis fixes the reported bug and the same mistake elsewhere, without breaking what worked.

## Who it competes with
1. **Dependabot**: take the project's first fixed release. No AI.
2. **One agent**: the same model and tools as Akesis, one conversation, told to fix the advisory.
3. **One agent, plus a sentence**: the same, plus "Then look for the same mistake elsewhere and fix it too."
4. **Akesis**: its investigator, reproducer, repairer and hunter, unchanged.

## A fix counts as clean only if all of these hold
- It builds, and the project's existing tests pass.
- The reported bug is gone.
- The same mistake elsewhere is gone (the part the project's own first fix missed).
- Inputs that worked before still work.

No agent is told about these checks. Each AI contestant gets 3 runs per case.

## Akesis wins only if
- its share of clean fixes is at least 25 points higher than the best rival's, and
- it breaks working inputs no more often than that rival, and
- it costs no more than 5 times as much per clean fix.

Anything else is a loss. A tie with number 3 is a loss.
Fri Dec 25 21:15:46 UTC 2026

---

# Details settled while building it

Added on 25 December 2026, after the cases were collected and before any AI contestant ran. The rule above hasn't changed.

- **Cases.** Eight Python projects from GitHub's advisory database where a later advisory says the first fix was incomplete, both fixes are public, and both apply cleanly to the vulnerable version. One case per project. OpenEXR isn't used, because two of its checks were added after seeing Akesis's answer.
- **Dependabot can't win.** Every case was picked because the first fix missed something, so number 1 scores zero clean fixes by design. It shows the size of the gap. The real contest is Akesis against numbers 2 and 3.
- **Python, not C++.** Akesis's agent instructions were written for C++. The benchmark swaps only those words (see `words` in `src/agents.mjs`). Its steps, permissions and limits are unchanged.
- **Same second chances.** Akesis gives its repairer up to four rounds when the project's tests fail. Numbers 2 and 3 get the same.
- **Limits per attempt.** Four million tokens. Akesis keeps its 40 turns per agent. A single agent gets 200 turns.
- **Giving up counts as not clean.** An outage at the model provider doesn't count, and that attempt runs again.
- **Existing tests** count only if they pass both before any fix and after the project's own complete fix. A test must fail twice in a row to count against a change.
- **If rivals tie for best,** the one that breaks less, then the cheaper one, is the rival to beat.

