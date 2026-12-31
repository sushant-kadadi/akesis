# Security

**Found a problem in Akesis?** Please don't open a public issue. Use "Report a vulnerability" under this repository's Security tab.

**Did Akesis find a bug in another project?** Report it to that project privately, and wait for their fix before you publish the change, the log or the page. An AI fix shows where the bug is.

**Running it safely**

- `akesis check` only reads, but it sends parts of the project to Anthropic's API with your key. It leaves out files that usually hold passwords or keys. It can't recognise a password written inside ordinary code.
- Code under test and programs written by agents run on your machine. They get no internet access and none of your keys, but this isn't a full sandbox. Use a throwaway machine for code you don't trust.
- `akesis serve` has no login and only listens on your own computer. Don't put it on the internet.
- The signing key is made on your computer for demos. It shows that a record hasn't changed, not who you are.
