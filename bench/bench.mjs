#!/usr/bin/env node
// node bench/bench.mjs verify | run [--runs 3] [--case ID] [--arm ARM] | score
import fs from "node:fs/promises";
import path from "node:path";
import { caseIds, loadCase, openProject, runsDir } from "./src/project.mjs";
import { akesis, single, EXTRA, model } from "./src/agents.mjs";
import { arms, dollars, summary, verdict } from "./src/score.mjs";

const [cmd, ...rest] = process.argv.slice(2), opt = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const ids = opt("case") ? opt("case").split(",") : await caseIds(), stamp = () => new Date().toISOString().slice(11, 19), log = (m) => console.log(`${stamp()} ${m}`);
const makers = { one: single(""), oneplus: single(EXTRA), akesis };

// Everyone is scored here, by the same code, after they have finished.
export async function judge(project, patch) {
  await project.reset(); const file = path.join(project.home, "bin", "candidate.patch");
  if (patch.trim()) { await fs.writeFile(file, patch); await project.applyPatch(file); }
  const checks = {}, notes = {}, b = await project.build(); checks.builds = b.ok; if (!b.ok) notes.builds = b.errors;
  const outside = (await project.changed()).filter((f) => !f.startsWith(project.case.editable)); checks.inside = !outside.length; if (outside.length) notes.inside = outside.join(", ");
  if (b.ok) { const t = await project.suite(); checks.tests = t.passed; if (!t.passed) notes.tests = t.text; for (const h of await project.hiddenChecks()) { const r = await project.program(h.file, h.id, { hidden: true }); checks[h.id] = r.passed; if (!r.passed) notes[h.id] = r.text.slice(-900); } }
  await project.reset();
  return { checks, notes, clean: ["builds", "inside", "tests", "reported", "elsewhere", "works"].every((k) => checks[k]), broke: !checks.builds || !checks.tests || !checks.works };
}
const row = (cells, w) => cells.map((x, i) => String(x).padEnd(w[i])).join("  ");
const mark = (x) => x === undefined ? "-" : x ? "pass" : "FAIL";

if (cmd === "verify") { // proves the checks before anyone is tested
  const want = { none: { reported: false, elsewhere: false, works: true, tests: true }, first: { reported: true, elsewhere: false, works: true, tests: true }, both: { reported: true, elsewhere: true, works: true, tests: true }, another: { reported: true, elsewhere: true, works: true, tests: true } };
  const w = [12, 28, 9, 10, 7, 7, 4], out = []; let wrong = 0; console.log(row(["Case", "Fix", "Reported", "Elsewhere", "Works", "Tests", ""], w));
  for (const id of ids) {
    const c = await loadCase(id), p = await openProject(c, (m) => log(`${id}: ${m}`));
    for (const [state, name] of [["none", "None"], ["first", "Project's first fix"], ["both", "Project's first and later fix"], ["another", "A different complete fix"]]) {
      const patch = state === "none" ? "" : await fs.readFile(state === "another" ? path.join(c.dir, "another.patch") : p.known(state), "utf8");
      const r = await judge(p, patch), ok = Object.entries(want[state]).every(([k, v]) => r.checks[k] === v) && r.checks.builds; if (!ok) wrong++;
      out.push({ case: id, state, ...r.checks, ok }); console.log(row([id, name, mark(r.checks.reported), mark(r.checks.elsewhere), mark(r.checks.works), mark(r.checks.tests), ok ? "" : "  <- not as expected"], w)); if (!ok) console.log(JSON.stringify(r.notes, null, 1).slice(0, 1500));
    }
  }
  await fs.mkdir(runsDir, { recursive: true }); if (!opt("case")) await fs.writeFile(path.join(runsDir, "verify.json"), JSON.stringify(out, null, 1));
  console.log(wrong ? `\n${wrong} not as expected. Don't run the comparison until this is fixed.` : `\nAll ${out.length} as expected.`); process.exitCode = wrong ? 1 : 0;
} else if (cmd === "run") {
  const only = opt("arm") ? opt("arm").split(",") : ["dependabot", ...Object.keys(makers)], runs = Number(opt("runs", 3));
  if (only.some((a) => makers[a]) && !process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY to run the AI contestants. The key stays on this computer.");
  await fs.mkdir(runsDir, { recursive: true });
  for (let n = 1; n <= runs; n++) for (const id of ids) {
    const c = await loadCase(id), project = await openProject(c, (m) => log(`${id}: ${m}`));
    for (const arm of only) {
      if (arm === "dependabot" && n > 1) continue; // it gives the same answer every time
      const file = path.join(runsDir, `${id}.${arm}.${n}.json`); if (await fs.stat(file).catch(() => null)) continue;
      const t = Date.now(), lines = []; let r, gaveUp = null;
      try { r = arm === "dependabot" ? { patch: await fs.readFile(project.known("first"), "utf8"), usage: null, steps: [] } : await makers[arm](project, (m) => lines.push(m)); }
      catch (e) { if (e.outside || !e.usage) throw e; gaveUp = e.message; r = { patch: "", usage: e.usage, steps: [] }; }
      const seconds = Math.round((Date.now() - t) / 1000), j = gaveUp ? { checks: {}, notes: {}, clean: false, broke: false } : await judge(project, r.patch), cost = arm === "dependabot" ? 0 : dollars(model, r.usage);
      await fs.writeFile(file, JSON.stringify({ case: id, arm, n, model: arm === "dependabot" ? null : model, at: new Date().toISOString(), seconds, cost, usage: r.usage, gaveUp, ...j, steps: r.steps, hunted: r.hunted, patch: r.patch, said: lines }, null, 1));
      log(`${id} ${arm} #${n}: ${gaveUp ? `gave up (${gaveUp.slice(0, 80)})` : j.clean ? "clean" : `not clean: ${Object.entries(j.checks).filter(([, v]) => !v).map(([k]) => k).join(", ")}`}, ${seconds}s, $${cost.toFixed(2)}`);
    }
  }
} else if (cmd === "score") {
  const all = []; for (const f of (await fs.readdir(runsDir).catch(() => [])).filter((x) => /\.\w+\.\d+\.json$/.test(x))) all.push(JSON.parse(await fs.readFile(path.join(runsDir, f), "utf8")));
  const s = summary(all), runs = Number(opt("runs", 3)), missing = [];
  for (const id of await caseIds()) for (const a of Object.keys(arms)) for (let n = 1; n <= (a === "dependabot" ? 1 : runs); n++) if (!all.some((x) => x.case === id && x.arm === a && x.n === n)) missing.push(`${id}.${a}.${n}`);
  const pct = (x) => `${Math.round(100 * x)}%`, w = [34, 9, 7, 9, 10, 7, 8, 10];
  console.log(row(["Contestant", "Attempts", "Clean", "Reported", "Elsewhere", "Broke", "Gave up", "$ per clean"], w));
  for (const [a, x] of Object.entries(s)) console.log(row([arms[a], x.attempts, x.attempts ? pct(x.cleanShare) : "-", pct(x.reported), pct(x.elsewhere), pct(x.broke), x.nothing, x.perClean === null ? "-" : x.perClean.toFixed(2)], w));
  // For information. The verdict uses every case.
  const lang = {}; for (const id of await caseIds()) lang[id] = (await loadCase(id)).language === "cpp" ? "C/C++" : "Python";
  for (const l of ["C/C++", "Python"]) { const t = summary(all.filter((x) => lang[x.case] === l)); console.log(`\n${l} only: ${Object.entries(t).map(([a, x]) => `${arms[a]} ${x.attempts ? pct(x.cleanShare) : "-"}`).join(", ")}`); }
  if (missing.length) console.log(`\nNo verdict yet: ${missing.length} attempts are missing.`);
  else { const v = verdict(all); console.log(`\nBest rival: ${arms[v.best]}`); for (const t of v.tests) console.log(`${t.pass ? "pass" : "FAIL"}  ${t.name}: ${t.text}`); console.log(v.win ? "\nAkesis wins." : "\nAkesis doesn't win."); await fs.writeFile(path.join(runsDir, "verdict.json"), JSON.stringify({ summary: s, ...v }, null, 1)); }
} else console.log("node bench/bench.mjs verify | run [--runs 3] [--case ID] [--arm ARM] | score");
