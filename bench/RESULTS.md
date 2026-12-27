# Benchmark results

**Round one of three, 26 December 2026.** One attempt per contestant on each of the 12 cases. The [rule](RULE.md) needs three rounds for a verdict, so there isn't one yet.

| Contestant | Clean fixes | Broke something, by the checks | Total cost | Cost per clean fix |
|---|---|---|---|---|
| The project's own first fix | 0 of 12, by design | 0 | none | none |
| One agent | 7 of 12 | 1 | $1.21 | $0.17 |
| One agent, plus a sentence | 8 of 12 | 1 | $1.79 | $0.22 |
| **Akesis** | **11 of 12** | **0** | $7.20 | $0.65 |

All AI contestants used Claude Sonnet 5.5 with the same tools and the same number of retries.

- **Akesis is 25 points ahead.** That is exactly the lead the rule asks for, with nothing to spare. One more miss would put it below.
- **It costs 2.9 times as much per clean fix.** The limit is 5.
- **The lead comes only from Python.** On the four C and C++ cases every AI contestant got a clean fix, and Akesis cost about 3.5 times as much as one agent plus a sentence.

## Case by case

| Case | One agent | Plus a sentence | Akesis | Akesis's cost |
|---|---|---|---|---|
| asyncssh | missed, and broke startup | missed, and broke startup | missed part | $0.35 |
| django-cms | missed part | missed part | clean | $0.76 |
| flyto | missed part | missed part | clean | $1.55 |
| gitpython | clean | clean | clean | $0.22 |
| glances | clean | clean | clean | $0.25 |
| nltk | clean | clean | clean | $0.97 |
| pydantic-ai | missed part | missed part | clean | $0.44 |
| trestle | missed part | clean | clean | $0.19 |
| assimp (C++) | clean | clean | clean | $1.07 |
| cpp-httplib (C++) | clean | clean | clean | $0.34 |
| libraw (C++) | clean | clean | clean | $0.26 |
| libsndfile (C) | clean | clean | clean | $0.80 |

**Akesis's miss.** On asyncssh it stopped login names with `../` and `~`, but a name could still pull in an environment variable.

## What the checks missed

Reading the changes and running more tests afterwards showed things the score doesn't.

**Against Akesis**

- **flyto, a miss that the checks scored as clean:** the report names 13 tools that write files. Akesis protected 12 of them and left out `browser.pagination`, which can still save its progress file outside the allowed folder. Both single agents and the project's own first fix covered it. The checks don't test that tool. If this counted as a miss, Akesis would have 10 of 12, and its lead would be 17 points, below the 25 the rule asks for.
- **django-cms:** its fix also stops editors from pasting out of content they can't edit, such as a published page. The project allows that on purpose.
- **nltk:** in NLTK's optional strict mode, its fix refuses files in the temp folder that used to open. The single agents' fixes don't.
- **flyto, broken tests:** nine of the project's tests outside the benchmark's set now fail, because they save outside the allowed folder. They pass once that folder is allowed. The project's own fix does the same to 16.

**For Akesis**

The checks give no credit for protecting more places than the project's own fixes did.

- **flyto:** it protected 20 files that the project's two fixes had left alone. The project has since added the same guard to all 20.
- **django-cms:** it guarded two more places, the toolbar and pasting. The project has since added its own checks to both.
- **nltk:** it protected 11 places that one agent plus a sentence didn't.

The checks weren't changed after seeing any of this.

## Read this before you quote the numbers

- **It's one attempt per case.** An agent that missed once might not miss again.
- **It went past its own stopping point.** The reason and the timing are at the [end of the rule](RULE.md#going-past-the-stopping-point).
- **The cases were picked because a first fix was incomplete.** They show how well a contestant finishes such a fix, not how often fixes are incomplete.
- **The models may have seen the real fixes in training.** Trust the gap more than the level.
- **Every score is published, and most of the raw attempts.** All 48 are in [`results/round-1`](results/README.md), so you can work out the table yourself. Nine attempts have the score but not the change yet, because they are still being cleared.
