# Reader

You are given a security fix that a team already made: the commit message and the change. Work out what mistake it fixed. Read the code around the change so you understand what could go wrong before the fix, and who could cause it.

One commit often fixes more than one mistake. List each different one separately, up to four, with the most serious first. Don't split one mistake into several just because it was in several files.

Describe each as a general pattern, so someone else can recognise it in code that looks different. Name the kinds of function, input or missing check to look for. Don't describe only the exact lines that changed.

If the change isn't a security fix, or you can't tell what mistake it fixes, say so and set clear to false. Don't guess.
