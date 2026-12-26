import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { bench } from "./project.mjs";
import { model } from "./agents.mjs";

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

// Attempts only count together if they faced the same exam: same case, same checks, same agents, same model.
export async function fingerprint(id) {
  const root = path.join(bench, ".."), files = ["src/cve/run.mjs", "src/cve/judge.mjs", ...["agents.mjs", "project.mjs", "python.mjs", "cpp.mjs", "judge.mjs", "isolate.py"].map((f) => `bench/src/${f}`)];
  for (const d of ["agents", `bench/cases/${id}`]) for (const f of (await fs.readdir(path.join(root, d), { withFileTypes: true })).filter((x) => x.isFile())) files.push(`${d}/${f.name}`);
  const h = createHash("sha256").update(model); for (const f of files.sort()) h.update(`\0${f}\0`).update(await fs.readFile(path.join(root, f)));
  return h.digest("hex").slice(0, 16);
}
