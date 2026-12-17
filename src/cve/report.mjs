// Collects every candidate's result for one case and writes the page.
import fs from "node:fs/promises";
import path from "node:path";
import { judge } from "./judge.mjs";
import { root, sha256 } from "../util.mjs";
import { signRecord } from "../record.mjs";
const dirOf = (id) => path.join(root, "runs", `cve-${id}`);
const touched = (patch) => Object.fromEntries([...patch.matchAll(/^diff --git a\/(\S+)[\s\S]*?(?=^diff --git |(?![\s\S]))/gm)].map((m) => [m[1], { add: (m[0].match(/^\+(?!\+\+)/gm) ?? []).length, del: (m[0].match(/^-(?!--)/gm) ?? []).length }]));
const save = async (id, name, data) => { await fs.mkdir(dirOf(id), { recursive: true }); await fs.writeFile(path.join(dirOf(id), `${name}.json`), JSON.stringify(data)); };

export async function judgeReferences(project, say = () => {}) {
  const c = project.case;
  for (const [id, label, who, patch] of [["before", "No fix", "OpenEXR before the April fix", null], ["april", "April fix", "The OpenEXR team, April 21. The commit says it was made with Cursor, an AI coding tool", "april.patch"], ["november", "November fix", "The OpenEXR team, November 5, moved back onto the April code. The commit credits help from Copilot and Claude", "november.patch"]]) {
    say(`Judging: ${label}`);
    await project.reset();
    if (patch) await project.applyPatch(path.join(c.dir, patch));
    const diff = await project.diff();
    await save(c.id, id, { id, label, who, kind: "upstream", patch: diff, touched: touched(diff), verdict: await judge(project) });
  }
  await project.reset();
  await save(c.id, "project", { files: await project.files() });
}
export const saveAi = (project, brain, r) => save(project.case.id, "ai", { id: "ai", label: "AI fix", who: `${brain.info.label}, in Akesis`, kind: brain.info.kind, patch: r.patch, patchHash: r.patchHash, firstPatch: r.firstPatch, touched: touched(r.patch), verdict: r.verdict, log: r.log, found: r.found, hunted: r.hunted, repro: r.repro, usage: r.usage });
// A person approves after reading the change. A fix that failed a check can't be approved.
export async function approveAi(c, by) {
  if (!by?.trim()) throw new Error("Add your name: akesis approve --as NAME");
  const ai = JSON.parse(await fs.readFile(path.join(dirOf(c.id), "ai.json"), "utf8").catch(() => { throw new Error("There's no AI fix to approve yet."); }));
  if (!ai.verdict.pass) throw new Error(`This fix can't be approved: ${ai.verdict.reasons.join("; ")}`);
  if (sha256(ai.patch) !== ai.patchHash) throw new Error("The change was edited after it was checked. Run it again.");
  ai.approvedBy = by.trim().slice(0, 80);
  ai.record = await signRecord({ type: "akesis/cve-record/v1", case: c.id, cve: c.cve, base: c.base, model: ai.who, patch: ai.patchHash, checks: ai.verdict.checks.map(({ id, passed, summary }) => ({ id, passed, summary })), approvedBy: ai.approvedBy, at: new Date().toISOString() });
  await save(c.id, "ai", ai);
}
export async function writePage(c, out) {
  const read = async (n) => JSON.parse(await fs.readFile(path.join(dirOf(c.id), `${n}.json`), "utf8"));
  const { dir, ...info } = c;
  // Review notes belong to one exact change. They are dropped if a newer run replaced it.
  const ai = await read("ai").catch(() => null), review = await read("review").catch(() => null);
  if (ai && review?.of === ai.patchHash) ai.review = review;
  const data = { case: info, files: (await read("project")).files, candidates: [await read("before"), await read("april"), await read("november"), ...(ai ? [ai] : [])] };
  const page = await fs.readFile(path.join(root, "ui", "cve.html"), "utf8"), slot = '<script id="data" type="application/json">null</script>';
  if (!page.includes(slot)) throw new Error("The page has no place for the data.");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, page.replace(slot, () => slot.replace("null", () => JSON.stringify(data).replace(/</g, "\\u003c"))));
}
