# Working on Akesis

- Facts come from tools, not from agents. An agent may explain a result; it may not declare one. The gate in `src/gate.mjs` reads recorded evidence only.
- Agents get the tools listed in `agents/permissions.json` and nothing else. Don't add merge, approve or sign to any agent.
- Never add attack code to this repository. Checks are read from a pinned public source and verified by hash (`src/sources.mjs`).
- Services under test run through `src/checks.mjs`, which gives them no network credentials, no writes and no child processes.
- The run log must say whether an AI model or the scripted agents made the decisions. Never hide that.
- In CVE runs, never tell an agent about the hidden checks in `src/cve/judge.mjs`, and never give it the upstream history or patches.
- Never describe a bug that is still open in someone else's project. Report it to them privately first. Raw benchmark attempts go in `bench/results/` only after every place they mention has been checked against that project's current code.
- Run `npm test` before you finish.
