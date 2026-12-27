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
  else console.log(`akesis show [--to FILE]\nakesis cve [--agents claude] [--to FILE]\nakesis approve --as NAME\nakesis run [--agents scripted|claude] [--approve-as NAME] [--out NAME]\nakesis serve [--port 4310]\nakesis replay [--run NAME] [--to FILE]\nakesis verify runs/latest/record.json`);
} catch (e) { console.error(`akesis: ${e.message}`); process.exitCode = 1; }
