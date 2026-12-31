# Try Akesis on your code

You fixed a security bug. Is the same mistake still somewhere else? The check reads your fix, searches the rest of the project, and gives you a list of places to look at.

**It only reads.** It doesn't run your code, change any file, or open anything outside the project.

## Before you start

- A project in git, with a security fix already committed. Python, C and C++ are what Akesis has been tested on. Other languages may work.
- A Mac or Linux computer, or Windows with WSL, with git and [Node 22.21 or newer](https://nodejs.org).
- A [Claude API key](https://platform.claude.com). You pay Anthropic for what the check uses.
- **Permission to send code to an AI provider.** Parts of your project go to Anthropic's API. At work, ask first.

## Run it

```bash
git clone https://github.com/sushant-kadadi/akesis.git && cd akesis
export ANTHROPIC_API_KEY=...
node bin/akesis.mjs check /path/to/your/project --fix COMMIT
```

`COMMIT` is the commit that fixed the bug. `git log --oneline` in your project shows the recent ones. If the fix took several commits, use a range, such as `abc123..def456`.

It shows you the project and the fix, and asks before it sends anything. At the end it prints where the report is. Open that file in a browser.

## Read the report

- **Probably the same mistake:** a second AI tried to show that these are safe, and couldn't.
- **Depends on something else:** the code alone doesn't settle it.
- **Probably safe:** looked suspicious at first, and the second AI found a reason it's fine.

These are leads, not proof. Some will be wrong, and it can miss places, so an empty list doesn't mean nothing is left. **Keep the report private**, because it may point to real security problems.

## Tell us how it did

Mark each place as real or not, then press **Copy answers** at the bottom and send that text to whoever asked you to try this. It holds only counts, the time and the cost. There's no code and no file names in it, so add anything else you're happy to share.

## Questions

**Who sees my code?** Anthropic, through your own API account. The makers of Akesis don't receive anything. The report stays on your computer, in the `runs` folder inside Akesis.

**What about passwords and keys?** Files that usually hold them, such as `.env`, `*.pem` and `credentials.json`, are left out even if they're committed. A password written inside ordinary code isn't recognised, so take those out first.

**What does it cost?** That depends on the project, and the report shows an estimate. In a first trial on four projects it cost between $0.28 and $1.95. It stops by itself at 6 million tokens, about twice what the largest of those used. Set `AKESIS_MAX_TOKENS` to change that.

**Can it look at uncommitted work?** No. It reads committed code only, from the latest commit. Use `--at COMMIT` to search another version.
