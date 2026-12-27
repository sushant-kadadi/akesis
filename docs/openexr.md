# Walkthrough: a real bug in OpenEXR

OpenEXR is a C++ image library used across the film industry. In April 2026 it fixed CVE-2026-41142, an integer overflow in one file. Overflows of the same kind stayed in neighbouring files until November. On the same April code, with memory and overflow checkers on:

| Fix | Existing tests | Reported overflow | Same mistake elsewhere |
|---|---|---|---|
| None | pass | fails | 2 fail |
| The team's April fix | pass | passes | 2 fail |
| The team's November fix, moved back | pass | passes | pass |
| Akesis, one run, December 17, 2026 | pass | passes | pass |

That run used Claude Sonnet 5.5. It took about 8 minutes and about $0.75 of tokens.

**It isn't ready to approve.** Reading the change afterwards turned up two problems that the checks don't cover. It refuses some images that worked before, and a sampling rate of 0 still crashes, which the April fix handled. The details are in [`runs/cve-openexr-41142/review.json`](../runs/cve-openexr-41142/review.json) and on the page.

## See the saved run

```bash
node bin/akesis.mjs show          # writes openexr-41142.html
```

## Run it yourself

Needs Linux and Node 22.21 or newer. On a Mac or Windows PC, use the "AI fix" workflow in a private copy of this repository, with `ANTHROPIC_API_KEY` saved as a repository secret.

```bash
sudo apt install cmake ninja-build g++
node bin/akesis.mjs cve                        # judge the team's fixes, no AI
export ANTHROPIC_API_KEY=...
node bin/akesis.mjs cve --agents claude        # read the change on the page it writes
node bin/akesis.mjs approve --as "Your Name"   # only works if every check passed
```

## Before you trust it

- There are no scripted agents here. They could only paste in a known answer.
- The agents' copy has no upstream history, but the model may have seen OpenEXR's fixes in training. Say so when you show a result.
- The November patch was written for newer code and moved back by hand, changing only the overflow arithmetic.
- The check for the reported overflow was written for Akesis. The other two are OpenEXR's own November regression tests.
- Code under test runs without internet access or your environment variables, as your own user. It isn't a full sandbox, so use a throwaway machine.

The patches in `cases/openexr-41142/` are adapted from OpenEXR, BSD-3-Clause, Copyright Contributors to the OpenEXR Project.
