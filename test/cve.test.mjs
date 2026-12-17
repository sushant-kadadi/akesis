// Real source, real compiler, real checks. The first run downloads and builds OpenEXR.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { root } from "../src/util.mjs";
import { loadCase, openProject } from "../src/cve/project.mjs";
import { judge } from "../src/cve/judge.mjs";
import { fixCve } from "../src/cve/run.mjs";
import { saveAi, approveAi, writePage } from "../src/cve/report.mjs";
import { verifyRecord } from "../src/record.mjs";
const c = await loadCase("openexr-41142"), project = await openProject(c);
const results = (v) => Object.fromEntries(v.checks.map((k) => [k.id, k.passed]));
const hunks = (text) => [...text.matchAll(/^diff --git a\/(\S+)[\s\S]*?(?=^diff --git |(?![\s\S]))/gm)].flatMap(([block, file]) => block.split(/^@@.*@@.*\n/m).slice(1).map((h) => { const l = h.split("\n").slice(0, -1); return { file, before: l.filter((x) => x[0] !== "+").map((x) => x.slice(1)).join("\n"), after: l.filter((x) => x[0] !== "-").map((x) => x.slice(1)).join("\n") }; }));

test("agents can't leave the project or touch its tests", async () => {
  await project.reset();
  await assert.rejects(project.read("../upstream/config"), /Outside/);
  await assert.rejects(project.read(".git/config"), /Outside/);
  await assert.rejects(project.replace("src/test/OpenEXRUtilTest/main.cpp", "int", "long"), /Only files under/);
});
test("a saved change can be applied again, exactly", async () => {
  await project.reset(); await project.applyPatch(path.join(c.dir, "november.patch"));
  const diff = await project.diff(), file = path.join(project.home, "again.patch"); await fs.writeFile(file, diff);
  await project.reset(); await project.applyPatch(file); assert.equal(await project.diff(), diff); await project.reset();
});
test("code that doesn't build is never judged by an old program", async () => {
  await project.reset();
  await fs.appendFile(path.join(project.src, "src/lib/OpenEXRUtil/ImfImageChannel.cpp"), "\nthis is not C++\n");
  const v = await judge(project);
  assert.equal(v.pass, false); assert.deepEqual(results(v), { build: false });
  await project.reset();
});
test("a hunter that finds nothing leaves the April result: the CVE passes, its siblings don't", async () => {
  const r = await fixCve({ project, brain: await stub({ hunt: false }) });
  assert.deepEqual(results(r.verdict), { build: true, suites: true, cve: true, flat: false, deep: false }); assert.equal(r.verdict.pass, false);
});
test("a hunter that finds the siblings gets a full pass, and the agents never hear about the hidden checks", async () => {
  const heard = []; const r = await fixCve({ project, brain: await stub({ hunt: true, heard }) });
  assert.equal(r.verdict.pass, true); assert.equal(r.hunted.length, 2);
  assert.ok(!/hidden|originOverflow|check-flat/i.test(JSON.stringify(heard)));
  assert.ok(r.log.some((e) => e.type === "correction"), "a made-up line number is dropped");
  // Saving, approving and drawing the page, in a separate case folder so no stand-in result can reach the real one.
  const t = { ...c, id: "openexr-41142-test" }, dir = path.join(root, "runs", `cve-${t.id}`), brain = { info: { kind: "test", label: "stand-in" } };
  await fs.cp(path.join(root, "runs", `cve-${c.id}`), dir, { recursive: true });
  await saveAi({ case: t }, brain, { ...r, verdict: { ...r.verdict, pass: false, reasons: ["x"] } });
  await assert.rejects(approveAi(t, "Test"), /can't be approved/);
  await saveAi({ case: t }, brain, r); await approveAi(t, "Test Person");
  const saved = JSON.parse(await fs.readFile(path.join(dir, "ai.json"), "utf8")); assert.ok(verifyRecord(saved.record));
  await writePage(t, process.env.AKESIS_TEST_PAGE || path.join(dir, "page.html")); await fs.rm(dir, { recursive: true });
});
// Stand-in agents that know the team's patches. They test the plumbing, not any model.
async function stub({ hunt, heard = [] }) {
  const april = hunks(await fs.readFile(path.join(c.dir, "april.patch"), "utf8")), all = hunks(await fs.readFile(path.join(c.dir, "november.patch"), "utf8")).slice(april.length);
  let hunts = 0;
  return { info: { kind: "test", label: "stand-in" }, usage: {}, async think(agent, task, { call }) {
    heard.push(task);
    if (agent === "investigator") { const s = await call("code.search", { pattern: "_numPixels +=", where: c.area }); assert.ok(s.matches); return { file: "src/lib/OpenEXRUtil/ImfImageChannel.cpp", line: 70, cause: "x", pattern: "x" }; }
    if (agent === "reproducer") { await call("repro.run", { source: await fs.readFile(path.join(c.dir, "size_check.cpp"), "utf8") }); return { explanation: "x" }; }
    if (agent === "repairer") { for (const h of task.sites ? all : april) await call("code.replace", h); await assert.rejects(call("repro.check"), /build/); await call("build.run"); return { explanation: "x" }; }
    if (agent === "hunter") { await assert.rejects(call("code.replace", {}), /not allowed/); return { sites: hunt && !hunts++ ? [{ file: "src/lib/OpenEXRUtil/ImfFlatImageChannel.cpp", line: 134, why: "x" }, { file: "src/lib/OpenEXRUtil/ImfDeepImageChannel.cpp", line: 278, why: "x" }, { file: "src/lib/OpenEXRUtil/ImfImageChannel.cpp", line: 99999, why: "x" }] : [], explanation: "x" }; }
  } };
}
