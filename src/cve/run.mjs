// Given a CVE: understand it, reproduce it, fix it, hunt for the same mistake elsewhere, then face the judge.
import fs from "node:fs/promises";
import path from "node:path";
import { judge } from "./judge.mjs";
import { root, sha256 } from "../util.mjs";

const str = { type: "string" }, int = { type: "integer" };
const schema = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
export const specs = {
  "code.search": ["Search the source with an extended regular expression. 'where' is a folder or file, such as src/lib.", schema({ pattern: str, where: str }, ["pattern"])],
  "code.read": ["Read part of a file, up to 400 lines.", schema({ file: str, from: int, to: int }, ["file"])],
  "code.replace": ["Replace one exact piece of text in a library source file. It must appear exactly once.", schema({ file: str, before: str, after: str })],
  "build.run": ["Build the library with memory and overflow checkers on.", schema({})],
  "project.test": ["Run the project's own image tests against the last build.", schema({})],
  "repro.run": ["Compile a C++ program against the current library and run it.", schema({ source: str })],
  "repro.check": ["Run the saved reproduction against the last build.", schema({})],
  "change.read": ["Read everything that has been changed so far.", schema({})],
};
const ROUNDS = 4;
const short = (r) => ({ built: r.built, passed: r.passed, exit: r.exit, crash: r.crash, overflow: r.overflow, output: (r.text ?? r.errors ?? "").slice(-1800) });

export async function fixCve({ project, brain, onEvent = () => {} }) {
  const c = project.case, log = [], began = Date.now();
  const emit = (e) => { const full = { n: log.length, t: Date.now() - began, ...e }; log.push(full); onEvent(full); return full; };
  const permissions = JSON.parse(await fs.readFile(path.join(root, "agents", "permissions.json"), "utf8"));
  const repro = path.join(project.home, "bin", "repro.cpp");
  let reproSource = null, dirty = true;
  await project.reset();
  await project.build();

  const needsBuild = () => { if (dirty) throw new Error("The code changed since the last good build. Run build.run first."); };
  const tools = {
    "code.search": async ({ pattern, where }) => { const d = await project.search(pattern, where || "src"); return [`${d.matches} matches`, d]; },
    "code.read": async ({ file, from, to }) => { const d = await project.read(file, from, to); return [file.split("/").at(-1), d]; },
    "code.replace": async ({ file, before, after }) => { const d = await project.replace(file, before, after); dirty = true; return [file.split("/").at(-1), d]; },
    "build.run": async () => { const d = await project.build(); dirty = !d.ok; return [d.ok ? "built" : "build failed", d, !d.ok]; },
    "project.test": async () => { needsBuild(); const d = {}; for (const s of c.suites) d[s] = short(await project.suite(s)); const bad = Object.values(d).filter((x) => !x.passed).length; return [bad ? `${bad} of ${c.suites.length} suites failed` : `${c.suites.length} suites passed`, d, bad > 0]; },
    "repro.run": async ({ source }) => { await fs.writeFile(repro, source); const d = short(await project.program(repro, "repro")); if (d.built) reproSource = source; return [!d.built ? "didn't compile" : d.passed ? "passes, so it shows nothing yet" : "fails, as it should", d, !d.built]; },
    "repro.check": async () => { needsBuild(); const d = short(await project.program(repro, "repro")); return [d.passed ? "passes now" : "still fails", d, !d.passed]; },
    "change.read": async () => { const d = await project.diff(); return [`${(d.match(/^diff /gm) ?? []).length} files changed`, d]; },
  };
  const ask = async (agent, task) => {
    emit({ type: "start", agent });
    const allowed = permissions[agent] ?? [];
    const call = async (tool, args = {}) => {
      if (!allowed.includes(tool) || !tools[tool]) { emit({ type: "denied", agent, tool }); throw new Error(`${agent} is not allowed to use ${tool}`); }
      const at = Date.now();
      try { const [summary, data, bad = false] = await tools[tool](args); emit({ type: "tool", agent, tool, args, summary, data: JSON.stringify(data).length < 6000 ? data : undefined, bad, ms: Date.now() - at }); return data; }
      catch (e) { emit({ type: "tool", agent, tool, args, summary: e.message, bad: true, ms: Date.now() - at }); throw e; }
    };
    const result = await brain.think(agent, task, { call, allowed, specs, say: (text) => emit({ type: "say", agent, text }) });
    emit({ type: "finish", agent, result });
    return result;
  };
  const phase = (name, title) => emit({ type: "phase", name, title });
  // What the agents are allowed to know before they finish. The hidden checks are never mentioned to them.
  const visible = async () => {
    const b = await project.build(); dirty = !b.ok;
    if (!b.ok) return [`It doesn't build:\n${b.errors}`];
    const wrong = [];
    for (const s of c.suites) { const r = await project.suite(s); if (!r.passed) wrong.push(`${s} fails:\n${r.text.slice(-800)}`); }
    const r = await project.program(repro, "repro"); if (!r.passed) wrong.push(`The reproduction still fails:\n${(r.text ?? r.errors).slice(-800)}`);
    return wrong;
  };

  phase("understand", "Understand the report");
  const found = await ask("investigator", { advisory: c.advisory, project: c.project });

  phase("reproduce", "Reproduce it");
  let shown = false;
  for (let i = 0; i < 3 && !shown; i++) {
    await ask("reproducer", { advisory: c.advisory, found, ...(i ? { problem: "Your last program didn't compile, or it passed on the faulty code. It must compile and fail." } : {}) });
    if (reproSource) { await fs.writeFile(repro, reproSource); const r = await project.program(repro, "repro"); shown = r.built && !r.passed; }
    emit({ type: "gate", name: "Reproduction", pass: shown, text: shown ? "It compiles and fails on the faulty code." : "It doesn't show the problem yet." });
  }
  if (!shown) throw new Error("The agents couldn't reproduce the problem, so nothing was changed.");

  const repair = async (task) => {
    for (let i = 0, wrong = []; i < ROUNDS; i++) {
      await ask("repairer", { ...task, ...(wrong.length ? { stillWrong: wrong } : {}) });
      wrong = await visible();
      if (!wrong.length && !(await project.changed()).length) wrong = ["Nothing was changed."];
      emit({ type: "gate", name: "Repair", pass: !wrong.length, text: wrong.length ? wrong[0].split("\n")[0] : "It builds, the project's tests pass and the reproduction passes." });
      if (!wrong.length) return;
    }
    throw new Error("No repair passed the project's own tests.");
  };
  phase("fix", "Fix it");
  await repair({ advisory: c.advisory, found });
  const firstPatch = await project.diff();

  phase("hunt", "Hunt for the same mistake");
  const hunted = [];
  for (let i = 0; i < 3; i++) {
    const h = await ask("hunter", { pattern: found.pattern, fixed: found.file, area: c.area, alreadyHandled: hunted.map((s) => `${s.file}:${s.line}`) });
    const real = []; // a site must point at a line that exists
    for (const s of h.sites ?? []) { const f = await project.read(s.file, s.line, s.line).catch(() => null); if (f && s.line >= 1 && s.line <= f.lines) real.push(s); else emit({ type: "correction", text: `${s.file}:${s.line} doesn't exist, so it was dropped.` }); }
    if (!real.length) break;
    hunted.push(...real);
    await repair({ pattern: found.pattern, sites: real, note: "Fix each real case. If one is already safe, leave it and say why." });
  }

  phase("judge", "Face the hidden checks");
  const patch = await project.diff();
  const verdict = await judge(project, (k) => emit({ type: "check", ...k, text: undefined }));
  return { log, found, hunted, firstPatch, patch, verdict, repro: reproSource, patchHash: sha256(patch), usage: { ...brain.usage } };
}
