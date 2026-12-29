#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { root } from "../src/util.mjs";
const [cmd = "help", ...rest] = process.argv.slice(2);
const flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const workspace = path.join(root, "workspace");
const brainFor = (name) => import(name === "claude" ? "../src/brains/claude.mjs" : "../src/brains/rules.mjs");
const line = (e) => {
  const who = `${e.agent ?? ""}${e.service ? ` (${e.service})` : ""}`.padEnd(32);
  if (e.type === "phase") return `\n== ${e.title}`;
  if (e.type === "say") return `  ${who} ${e.text}`;
  if (e.type === "tool") return `  ${who} ${e.bad ? "x" : e.warn ? "!" : "-"} ${e.tool}: ${e.summary}`;
  if (e.type === "gate") return `  ${"gate".padEnd(5)}(${e.service})`.padEnd(35) + (e.pass ? `${e.version} passes${e.needsOwner ? ", owner must decide" : ""}` : `REJECTED ${e.version}: ${e.reasons.join("; ")}`);
  if (e.type === "correction") return `  ${"platform".padEnd(32)} ${e.text}`;
  if (e.type === "closed") return `\nClosed: ${e.scanned} scanned, ${e.affected} affected, ${e.exposed} exposed, ${e.repaired} repaired, ${e.queued} queued, ${e.unknown} unknown`;
};
try {
  if (cmd === "setup") { const { buildOrg } = await import("../src/org.mjs"); await buildOrg(workspace, (s) => console.log("  ready", s)); }
  else if (cmd === "run") {
    const { startRecall } = await import("../src/recall.mjs"), { buildOrg } = await import("../src/org.mjs");
    await buildOrg(workspace);
    const runDir = path.join(root, "runs", flag("out", "latest"));
    const r = await startRecall({ workspace, runDir, brain: await brainFor(flag("agents", "scripted")), onEvent: (e) => { const l = line(e); if (l) console.log(l); } });
    const by = flag("approve-as");
    if (by) for (const d of r.decisions) await r.decide(d.id, "approve", by);
    else console.log(`\nWaiting for: ${r.decisions.map((d) => d.id).join(", ")}. Add --approve-as "Your Name", or use: akesis serve`);
  }
  else if (cmd === "serve") { const { serve } = await import("../src/server.mjs"); await serve({ workspace, port: Number(flag("port", 4310)), brainFor }); }
  else if (cmd === "cve") {
    const { loadCase, openProject } = await import("../src/cve/project.mjs"), { judgeReferences, saveAi, writePage } = await import("../src/cve/report.mjs");
    const c = await loadCase(rest[0]?.startsWith("--") || !rest[0] ? "openexr-41142" : rest[0]), mode = flag("agents", "none"), out = path.resolve(flag("to", `${c.id}.html`));
    if (!["none", "claude"].includes(mode)) throw new Error("Use --agents claude. There are no scripted agents here: they could only paste in a known answer.");
    if (mode === "claude" && !process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY first.");
    const project = await openProject(c, (t) => console.log(t));
    if (!project.isolated) console.log("Note: this system can't cut off the network for code under test. Use a container or a throwaway machine.");
    if (!rest.includes("--skip-references")) await judgeReferences(project, (t) => console.log(t));
    let failed = null;
    if (mode === "claude") {
      const brain = await brainFor("claude"), { fixCve } = await import("../src/cve/run.mjs");
      const show = (e) => { const w = (e.agent ?? "").padEnd(13); if (e.type === "phase") console.log(`\n== ${e.title}`); if (e.type === "say") console.log(`  ${w} ${e.text}`); if (e.type === "tool") console.log(`  ${w} ${e.bad ? "x" : "-"} ${e.tool}: ${e.summary}`); if (e.type === "gate") console.log(`  ${"platform".padEnd(13)} ${e.pass ? "PASS" : "FAIL"} ${e.name}: ${e.text}`); if (e.type === "check") console.log(`  ${"judge".padEnd(13)} ${e.passed ? "PASS" : "FAIL"} ${e.name}: ${e.summary}`); };
      const seen = [];
      const r = await fixCve({ project, brain, onEvent: (e) => { seen.push(e); show(e); } }).catch(async (e) => {
        const file = path.join(root, "runs", `cve-${c.id}`, "ai-stopped.json");
        await fs.writeFile(file, JSON.stringify({ error: e.message, usage: brain.usage, log: seen }, null, 1));
        throw new Error(`${e.message} The log so far is in ${file}`);
      });
      await saveAi(project, brain, r);
      console.log(`\nTokens: ${r.usage.input} in, ${r.usage.cached} reused, ${r.usage.output} out`);
      if (!r.verdict.pass) failed = r.verdict.reasons;
    }
    await writePage(c, out);
    console.log(`Wrote ${out}`);
    if (failed) console.log(`The AI's fix did NOT pass: ${failed.join("; ")}. The page shows that too.`);
  }
  else if (cmd === "check") { // reads a fix in someone's project and looks for the same mistake elsewhere. It changes and runs nothing there.
    const { openRepo, check, writeCheck } = await import("../src/check.mjs"), brain = await brainFor("claude"), { dollars } = await import("../bench/src/score.mjs");
    const dir = rest[0]?.startsWith("--") ? undefined : rest[0], name = flag("fix");
    if (!dir || !name) throw new Error('Say which project and which fix: akesis check PATH --fix COMMIT');
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY first. The check uses your own Claude API key.");
    process.env.AKESIS_MAX_TOKENS ||= "3000000";
    const repo = await openRepo(path.resolve(dir), flag("at", "HEAD")), fix = await repo.fix(name);
    console.log(`Project  ${repo.name} at ${repo.rev.slice(0, 8)}, ${repo.files} files\nFix      ${fix.sha.slice(0, 8)} ${fix.title}`);
    if (!fix.included) console.log("Note     This fix isn't part of the version being searched. Use --at to search a different one.");
    console.log("\nThis sends parts of this project's code to Anthropic's API, using your key.\nIt doesn't run or change anything in the project.");
    if (!rest.includes("--yes")) {
      if (!process.stdin.isTTY) throw new Error("Add --yes to agree to that when nobody is there to answer.");
      const { createInterface } = await import("node:readline/promises"), ask = createInterface({ input: process.stdin, output: process.stdout }), said = await ask.question("Go ahead? [y/N] "); ask.close();
      if (!/^y(es)?$/i.test(said.trim())) { console.log("Nothing was sent."); process.exit(0); }
    }
    const r = await check({ repo, fix, brain, onEvent: (e) => { if (e.type === "phase") console.log(`\n== ${e.title}`); if (e.type === "say") console.log(`  ${e.text}`); if (e.type === "correction") console.log(`  ! ${e.text}`); } });
    try { r.cost = dollars(brain.info.label, { input: 0, written: r.usage.input, cached: r.usage.cached, output: r.usage.output }); } catch { r.cost = null; } // no price known for this model
    const folder = path.join(root, "runs", `check-${repo.name.replace(/[^\w.-]/g, "_")}-${fix.sha.slice(0, 8)}`), out = path.resolve(flag("to", path.join(folder, "report.html")));
    await fs.mkdir(folder, { recursive: true }); await fs.writeFile(path.join(folder, "result.json"), JSON.stringify(r, null, 1), { mode: 0o600 });
    await writeCheck(r, out);
    const show = (v, title) => { const p = r.places.filter((x) => x.verdict === v); if (p.length) console.log(`\n${title}`); for (const x of p) console.log(`  ${x.file}:${x.line}\n    ${x.why.split("\n")[0].slice(0, 200)}`); };
    show("real", "Probably the same mistake"); show("unsure", "Depends on something else");
    const safe = r.places.filter((x) => x.verdict === "safe").length;
    if (r.places.length === safe) console.log(r.stopped ? "\nIt stopped before it finished, so this isn't a full answer." : "\nNothing else found. That doesn't prove there are none left.");
    if (safe) console.log(`\n${safe} more looked safe after a second look.`);
    console.log(`\nTook ${r.seconds} seconds${r.cost != null ? ` and about $${r.cost.toFixed(2)}` : ""}.\nReport: ${out}\nKeep it private. These are leads, not proof, so read each one.`);
    if (r.stopped) process.exitCode = 1;
  }
  else if (cmd === "show") { // the saved OpenEXR results as a page: no key, no build
    const { loadCase } = await import("../src/cve/project.mjs"), { writePage } = await import("../src/cve/report.mjs");
    const c = await loadCase("openexr-41142"), out = path.resolve(flag("to", `${c.id}.html`));
    await writePage(c, out); console.log(`Wrote ${out}. Open it in a browser.`);
  }
  else if (cmd === "approve") {
    const { loadCase } = await import("../src/cve/project.mjs"), { approveAi, writePage } = await import("../src/cve/report.mjs");
    const c = await loadCase(rest[0]?.startsWith("--") || !rest[0] ? "openexr-41142" : rest[0]), out = path.resolve(flag("to", `${c.id}.html`));
    await approveAi(c, flag("as")); await writePage(c, out); console.log(`Approved and signed. Wrote ${out}`);
  }
  else if (cmd === "replay") { const { buildReplay } = await import("../src/replay.mjs"); const out = path.resolve(flag("to", "replay.html")); await buildReplay(path.join(root, "runs", flag("run", "latest")), out); console.log(`Wrote ${out}`); }
  else if (cmd === "verify") { const { verifyRecord } = await import("../src/record.mjs"); const ok = verifyRecord(JSON.parse(await fs.readFile(rest[0], "utf8"))); console.log(ok ? "Unchanged since it was signed." : "CHANGED: the signature doesn't match."); process.exitCode = ok ? 0 : 1; }
  else console.log(`akesis check PATH --fix COMMIT [--at COMMIT] [--to FILE] [--yes]\nakesis show [--to FILE]\nakesis cve [--agents claude] [--to FILE]\nakesis approve --as NAME\nakesis run [--agents scripted|claude] [--approve-as NAME] [--out NAME]\nakesis serve [--port 4310]\nakesis replay [--run NAME] [--to FILE]\nakesis verify runs/latest/record.json`);
} catch (e) { console.error(`akesis: ${e.message}`); process.exitCode = 1; }
