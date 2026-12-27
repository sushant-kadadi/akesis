// Every agent action goes through here: permission check, real work, recorded evidence.
import fs from "node:fs/promises";
import path from "node:path";
import { must, run, cleanEnv, root, sha256 } from "./util.mjs";
import { gitEnv, install } from "./org.mjs";
import { releases, advisories } from "./sources.mjs";
import { runAttacks, compareBehavior } from "./checks.mjs";

const str = { type: "string" };
const schema = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
export const toolSpecs = {
  "catalog.read": ["Read the service catalog: owner, tier and who can reach each service.", schema({})],
  "versions.scan": ["Read the installed version of a library from every service's lockfile.", schema({ library: str })],
  "history.search": ["Search every service's git history for commits that set a library to a version, with their agent and rule trailers.", schema({ library: str, version: str })],
  "service.read": ["Read a service's source code and whether it loads the library.", schema({ service: str, library: str })],
  "attack.run": ["Run the published attack checks against a service. target is 'current' or 'repair'.", schema({ service: str, target: { type: "string", enum: ["current", "repair"] } })],
  "behavior.compare": ["Send the same sample requests to the current service and its repair, and list differences.", schema({ service: str })],
  "notes.read": ["Read the recall's shared notes.", schema({})],
  "notes.add": ["Add a shared note for the other agents.", schema({ text: str })],
  "versions.list": ["List a library's stable releases with dates, newest last.", schema({ library: str })],
  "scan.check": ["Ask the npm advisory service whether a version has known problems.", schema({ library: str, version: str })],
  "branch.change": ["On a separate branch, set a service's library to a version.", schema({ service: str, library: str, version: str })],
  "tests.run": ["Run the service's own tests on the repair branch.", schema({ service: str })],
  "rules.propose": ["Propose new text for the agent rules. A person must approve it.", schema({ text: str })],
};

export function createGateway({ workspace, runDir, checks, recall, emit }) {
  let permissions;
  const notes = [], evidence = {}; // evidence[service] = { current, repair: { version, scan, tests, attack, behavior, commit } }
  const names = async () => (await fs.readdir(path.join(workspace, "services"))).sort();
  const dirOf = async (s) => { if (!(await names()).includes(s)) throw new Error(`Unknown service: ${s}`); return path.join(workspace, "services", s); };
  const repairDir = async (s) => { await dirOf(s); return path.join(runDir, "repairs", s); };
  const ev = (s) => (evidence[s] ??= { repair: {} });
  const n = (count, one, many = one + "s") => `${count} ${count === 1 ? one : many}`;

  const tools = {
    async "catalog.read"() { const data = JSON.parse(await fs.readFile(path.join(workspace, "catalog.json"), "utf8")); return { summary: `${Object.keys(data).length} services`, data }; },
    async "versions.scan"({ library }) {
      const data = {};
      for (const s of await names()) {
        const lock = await fs.readFile(path.join(workspace, "services", s, "package-lock.json"), "utf8").then(JSON.parse).catch(() => null);
        data[s] = lock?.packages?.[`node_modules/${library}`]?.version ?? null;
      }
      const hit = Object.values(data).filter((v) => v === recall.version).length;
      return { summary: `${Object.keys(data).length} lockfiles read, ${hit} on ${recall.version}`, data };
    },
    async "history.search"({ library, version }) {
      const data = [];
      for (const s of await names()) {
        const out = await must("git", ["log", "--reverse", `-S"${library}": "${version}"`, "--format=%H%x1f%ad%x1f%an%x1f%(trailers:key=Agent,valueonly,separator=)%x1f%(trailers:key=Agent-Rule,valueonly,separator=)%x1e", "--date=short", "--", "package.json"], { cwd: path.join(workspace, "services", s), env: gitEnv() });
        const first = out.split("\x1e")[0].trim();
        if (first) { const [commit, date, author, agent, rule] = first.split("\x1f"); data.push({ service: s, commit: commit.slice(0, 10), date, author, agent: agent || null, rule: rule || null }); }
      }
      return { summary: `${data.length} services took ${version}, ${data.filter((d) => d.rule).length} of them under an agent rule`, data };
    },
    async "service.read"({ service, library }) {
      const source = await fs.readFile(path.join(await dirOf(service), "index.js"), "utf8");
      const loads = new RegExp(`require(\\.resolve)?\\(["']${library}["']\\)`).test(source);
      return { summary: loads ? `loads ${library}` : `never loads ${library}`, data: { loads, separateContext: /createContext\(/.test(source), source } };
    },
    async "attack.run"({ service, target }) {
      const dir = target === "repair" ? await repairDir(service) : await dirOf(service);
      const data = await runAttacks(dir, checks);
      if (target === "repair") ev(service).repair.attack = data; else ev(service).current = data;
      return { summary: data.valid ? `${data.through} of ${data.total} attacks got through` : data.reason, data, bad: !data.valid || data.through > 0 };
    },
    async "behavior.compare"({ service }) {
      const data = await compareBehavior(await dirOf(service), await repairDir(service));
      ev(service).repair.behavior = data;
      return { summary: data.changes.length ? `${n(data.changes.length, "answer")} changed out of ${data.compared}` : `${n(data.compared, "answer")} compared, no change`, data, warn: data.changes.length > 0 };
    },
    async "notes.read"() { return { summary: notes.length ? n(notes.length, "note") : "no notes yet", data: [...notes] }; },
    async "notes.add"({ text }) { notes.push(text); return { summary: text, data: { saved: true } }; },
    async "versions.list"({ library }) { const r = await releases(library); return { summary: `${r.value.length} releases (${r.source})`, data: r.value }; },
    async "scan.check"({ library, version }) {
      const r = await advisories(library, version);
      return { summary: r.value.length ? `${n(r.value.length, "known problem")} in ${version}` : `${version} is clean`, data: { version, problems: r.value, source: r.source }, bad: r.value.length > 0 };
    },
    async "branch.change"({ service, library, version }) {
      if (!/^\d+\.\d+\.\d+$/.test(version) || library !== recall.library) throw new Error("Only a plain version of the recalled library can be set.");
      const src = await dirOf(service), dir = await repairDir(service), branch = `recall/${recall.id.toLowerCase()}`;
      await run("git", ["worktree", "remove", "--force", dir], { cwd: src, env: gitEnv() });
      await run("git", ["branch", "-D", branch], { cwd: src, env: gitEnv() });
      await fs.mkdir(path.dirname(dir), { recursive: true });
      await must("git", ["worktree", "add", "-q", "-b", branch, dir, "main"], { cwd: src, env: gitEnv() });
      await install(dir, version);
      await must("git", ["commit", "-q", "-am", `Set ${library} to ${version}\n\nAgent: fixer\nRecall: ${recall.id}`], { cwd: dir, env: gitEnv(null, "akesis-fixer") });
      const commit = await must("git", ["rev-parse", "HEAD"], { cwd: dir, env: gitEnv() });
      const diff = await must("git", ["diff", "main", "HEAD", "--", "package.json"], { cwd: dir, env: gitEnv() });
      const scan = (await advisories(library, version)).value;
      evidence[service] = { ...ev(service), repair: { version, commit, scan } }; // a new branch throws away old results
      return { summary: `${library} ${recall.version} to ${version}`, data: { branch, commit: commit.slice(0, 10), diff } };
    },
    async "tests.run"({ service }) {
      // Name the format: Node 22 and 24 print different ones by default.
      const r = await run(process.execPath, ["--test", "--test-reporter=tap"], { cwd: await repairDir(service), env: { PATH: process.env.PATH } });
      const data = { passed: r.code === 0 && /# pass [1-9]/.test(r.stdout), count: Number(r.stdout.match(/# tests (\d+)/)?.[1] ?? 0) };
      ev(service).repair.tests = data;
      return { summary: data.passed ? `${n(data.count, "test")} passed` : "tests failed", data, bad: !data.passed };
    },
    async "rules.propose"({ text }) { const before = await fs.readFile(path.join(workspace, "standards", "AGENTS.md"), "utf8"); return { summary: "New rule text ready for approval", data: { before, after: text } }; },
  };

  return {
    notes, evidence,
    allowed: async (agent) => ((permissions ??= JSON.parse(await fs.readFile(path.join(root, "agents", "permissions.json"), "utf8")))[agent] ?? []),
    async call(agent, tool, args = {}, meta = {}) {
      if (!(await this.allowed(agent)).includes(tool)) { emit({ type: "denied", agent, tool, ...meta }); throw new Error(`${agent} is not allowed to use ${tool}`); }
      const start = Date.now();
      try {
        const { summary, data, bad = false, warn = false } = await tools[tool](args);
        const shown = tool === "versions.list" ? data.slice(-6) : data;
        emit({ type: "tool", agent, tool, args: tool === "rules.propose" ? {} : args, summary, data: shown, bad, warn, ms: Date.now() - start, hash: sha256(data).slice(0, 16), ...meta, service: args.service ?? meta.service });
        return data;
      } catch (e) { emit({ type: "tool", agent, tool, args, summary: e.message, data: null, bad: true, ms: Date.now() - start, ...meta }); throw e; }
    },
  };
}
