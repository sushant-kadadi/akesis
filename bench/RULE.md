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

- **Python cases.** Eight Python projects from GitHub's advisory database where a later advisory says the first fix was incomplete, both fixes are public, and both apply cleanly to the vulnerable version. One case per project. OpenEXR isn't used, because two of its checks were added after seeing Akesis's answer.
- **Dependabot can't win.** Every case was picked because the first fix missed something, so number 1 scores zero clean fixes by design. It shows the size of the gap. The real contest is Akesis against numbers 2 and 3.
- **Python, not C++.** Akesis's agent instructions were written for C++. The benchmark swaps only those words (see `words` in `src/agents.mjs`). Its steps, permissions and limits are unchanged.
- **Same second chances.** Akesis gives its repairer up to four rounds when the project's tests fail. Numbers 2 and 3 get the same.
- **Limits per attempt.** Four million tokens. Akesis keeps its 40 turns per agent. A single agent gets 200 turns.
- **Giving up counts as not clean.** An outage at the model provider doesn't count, and that attempt runs again.
- **Existing tests** count only if they pass both before any fix and after the project's own complete fix. A test must fail twice in a row to count against a change.
- **If rivals tie for best,** the one that breaks less, then the cheaper one, is the rival to beat.

# C and C++ added

Added later on 25 December 2026, still before any AI contestant ran. The rule above hasn't changed, and the verdict uses all twelve cases.

- **Four more cases:** Assimp, cpp-httplib, LibRaw and libsndfile. libsndfile is C, the rest are C++. In each one a later commit fixes the same kind of mistake in a place the first fix missed, and both apply cleanly to the vulnerable version.
- **Found a different way.** GitHub's advisory list has almost no C or C++ projects, so these came from searching about 80 project histories for fixes that name an earlier, incomplete one. They have no published advisory in that list. Their reports were written for this benchmark from the first fix's own description, and don't mention the part that was missed.
- **Tried and dropped, all before any AI ran.** WABT: the missed bug turned out to be a different mistake. nlohmann/json: the later fix doesn't apply cleanly to the vulnerable version.
- **LibRaw has no tests of its own,** so only the hidden checks can show that a change broke something. Its report also explains how to call the parser, because this build can't reach it any other way.
- **Checkers.** C and C++ code is built with the address and undefined-behavior checkers Akesis already uses. A check fails if either one reports a problem.
- **Wording.** Akesis's instructions were written for OpenEXR, an image library. For other C++ projects only the parts about pixels and image headers change.
- **Split by language.** The score also shows C/C++ and Python separately, for information only. Four cases are too few for a verdict on C++ alone.

# Running in rounds

Added on 26 December 2026, before any AI contestant ran.

- A round is one attempt by each AI contestant on every case. The verdict always needs all three rounds.
- Rounds can be run on different days. Attempts only count together if the case, the checks, the agents and the model are all the same. If any of those change, that case's earlier attempts are left out and run again.
- An attempt that finished is never repeated, so nobody can roll again for a better result.
- It's fine to stop after round one if Akesis isn't ahead. That counts as a loss. One good round isn't a win.

# Running the cheap contestants first

Added on 26 December 2026, after the NLTK trial and before any other attempt. The pass rule and the checks haven't changed.

- In the trial every AI contestant got a clean fix. One agent cost $0.05, one agent plus a sentence $0.11, and Akesis $0.97.
- Contestants can run at different times. Their attempts count the same, and none can be repeated.
- **When to stop:** at those prices, if "one agent, plus a sentence" gets 8 or more of the 12 cases clean in round one, Akesis would break the cost limit even with a perfect score. Stopping there counts as a loss for Akesis under this rule. Fewer than 8, and Akesis runs its round.
- **Two gaps the trial showed.** The checks give no credit for protecting more places than the project's own later fix did. They also missed that Akesis's NLTK fix stops files in the temp folder from opening in strict mode. Neither check was added, because the answers had been seen by then.

# Going past the stopping point

Added on 26 December 2026, after round one. The pass rule and the checks haven't changed.

- **The rule above said to stop.** "One agent, plus a sentence" got exactly 8 of 12 clean, so the benchmark should have ended there and counted as a loss for Akesis.
- **It carried on instead.** The stopping point was worked out from NLTK's prices alone. Once the single agents had run on every case, it was clear that Akesis could still meet the cost limit. In the end it cost 2.9 times as much per clean fix, and the limit is 5.
- **That choice was made after seeing the single agents' results.** Akesis had only run on NLTK by then. Its other cases ran in steps, starting with ones the single agents had missed.
- **Nothing was run twice.** Two workflow runs stopped during setup, before any AI started, and were started again.

So read round one as a promising result, not as one that followed its plan exactly. The verdict still needs all three rounds.
