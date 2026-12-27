# Contributing

Thanks for looking. Issues and small pull requests are welcome.

1. Read [AGENTS.md](AGENTS.md). Its rules apply to people as well as AI agents.
2. Make your change and run `npm run test:quick`. If you touched `src/cve/`, run `npm test`. If you touched `bench/`, run `npm run test:bench`.
3. If an AI wrote part of your change, say so in the pull request.

**A new benchmark case** is one of the most useful things to add. [How it works](docs/how-it-works.md#add-a-project) lists the files. It needs a real bug whose first public fix missed something, and a later public fix that caught it. Don't add bugs that are still open.

**Don't change a check after seeing how a contestant did on it.** That would make the benchmark worthless.
