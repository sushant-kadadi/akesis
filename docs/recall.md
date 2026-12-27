# The recall: when a fix turns out to be wrong

![The recall waiting for a person: a repair is safe but would move one customer's pickup times by an hour](images/recall.png)

To watch a recorded run with no key and no setup:

```bash
node bin/akesis.mjs replay --run sample      # writes replay.html
```

A scanner says a fix is clean. The tests pass. An agent merges it into eight services. Two months later you learn the fix is unsafe. Who took it, who is really exposed, and how do you repair them without causing a new problem?

Akesis traces the change, attacks every service that has it, repairs the exposed ones, attacks the repairs, and leaves a signed record.

## Run the recall

Needs Node 22.21 or newer, npm, git and internet access.

```bash
node bin/akesis.mjs serve        # then open http://localhost:4310
node bin/akesis.mjs run --approve-as "Your Name"
npm test
```

To use AI agents instead of the scripted ones:

```bash
export ANTHROPIC_API_KEY=...        # stays on your computer
node bin/akesis.mjs run --agents claude --approve-as "Your Name" --out ai-run
node bin/akesis.mjs replay --run ai-run --to replay.html
```

Set `AKESIS_MODEL` to change the model. The default is `claude-sonnet-5-5`.

## How the recall works

| Agent | Job | Can't do |
|---|---|---|
| Tracer | Finds who took the change, from lockfiles and git history | Change anything |
| Challenger | Attacks services and repairs, compares behavior | Change anything |
| Fixer | Changes a version on a branch and runs the tests | Merge, or judge its own work |
| Coordinator | Shares lessons, proposes a new rule | Approve the rule |

- **Agents explain, evidence decides.** [`src/gate.mjs`](../src/gate.mjs) is plain code and reads only recorded tool results. If an agent says a service is safe and the attack got through, the attack wins. There's a test for an agent that does exactly that.
- **Permissions are per agent** ([`agents/permissions.json`](../agents/permissions.json)). No agent has a tool for merging, approving or signing.
- **People decide** when a repair changes an answer, and before any rule changes.

## What is real in the recall

- The library versions, advisories, installs, git history, attack results and behavior changes are real.
- The jsonata story is real. Version 2.2.2 was adopted by real projects as a security fix, and [a new escape was reported on November 12, 2026](https://github.com/jsonata-js/jsonata/issues/859).
- The company and its twelve services are samples.
- The bundled run in `runs/sample` used **scripted agents, not an AI model**. The AI path is tested against a stand-in API, which checks the plumbing and not a model's judgment.

Akesis contains no attack code. It reads checks that [Uptime Kuma](https://github.com/louislam/uptime-kuma) publishes in its own tests, at one pinned commit, and refuses them if the hash differs. They only do arithmetic.

## Limits of the recall

- One library, one ecosystem (npm) and one kind of change so far.
- It relies on published attack checks. Where none exist, someone has to write them, and that is the hard part.
- Behavior is compared on a few sample requests per service. A change outside them won't be seen.
- "Not exposed" means these three attacks failed. It isn't proof of safety.
- "Release" here means merged, tagged and rechecked in a local repository. Nothing is deployed.
- Services run under Node's permission model, which limits files and processes but isn't a full sandbox. Run untrusted code in a container or virtual machine.
- The signing key is a local demo key. Live mode has no login and only listens on your own computer.

## Next

GitHub and GitLab connectors, a container per service, and a second library to prove the design isn't built around this one.
