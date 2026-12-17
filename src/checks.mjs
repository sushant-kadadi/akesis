import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { root } from "./util.mjs";

// The child can read only the service and the harness. No writes, no child processes, no inherited environment.
export function callService(dir, requests) {
  const harness = path.join(root, "src", "harness.cjs");
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--permission", `--allow-fs-read=${dir}`, `--allow-fs-read=${dir}/*`, `--allow-fs-read=${harness}`, harness], { cwd: dir, env: {}, timeout: 15000 });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => { try { resolve(JSON.parse(out)); } catch { reject(new Error(`service did not answer (exit ${code}): ${err.slice(0, 300)}`)); } });
    p.stdin.end(JSON.stringify({ dir, requests }));
  });
}
const contract = async (dir) => JSON.parse(await fs.readFile(path.join(dir, "akesis.json"), "utf8"));
const fill = (t, input) => Array.isArray(t) ? t.map((x) => fill(x, input)) : t && typeof t === "object" ? Object.fromEntries(Object.entries(t).map(([k, v]) => [k, fill(v, input)])) : t === "{{attack}}" ? input : t;
const holds = (v, marker) => v === marker || v === String(marker) || (v && typeof v === "object" && Object.values(v).some((x) => holds(x, marker)));

export async function runAttacks(dir, checks) {
  const { attack, samples } = await contract(dir);
  const normal = await callService(dir, samples.map((s) => s.request));
  // Control: if normal requests fail, "attack blocked" would mean nothing.
  if (normal.some((r) => r.error)) return { valid: false, reason: `normal requests fail: ${normal.find((r) => r.error).error}`, through: null, total: checks.length, results: [] };
  const answers = await callService(dir, checks.map((c) => fill(attack, c.input)));
  const results = checks.map((c, i) => ({ id: c.id, name: c.name, through: "value" in answers[i] && holds(answers[i].value, c.marker) }));
  return { valid: true, through: results.filter((r) => r.through).length, total: checks.length, results };
}
export async function compareBehavior(before, after) {
  const { samples } = await contract(before);
  const reqs = samples.map((s) => s.request);
  const [a, b] = await Promise.all([callService(before, reqs), callService(after, reqs)]);
  const changes = samples.flatMap((s, i) => JSON.stringify(a[i]) === JSON.stringify(b[i]) ? [] : [{ sample: s.name, before: a[i].value ?? a[i], after: b[i].value ?? b[i] }]);
  return { compared: samples.length, changes };
}
