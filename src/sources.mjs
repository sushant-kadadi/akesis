// Outside facts: the npm registry, the npm advisory service and the published attack checks.
import fs from "node:fs/promises";
import path from "node:path";
import { cache, sha256, run, must, cleanEnv } from "./util.mjs";

const REGISTRY = "https://registry.npmjs.org";
async function remember(name, get) {
  const file = path.join(cache, name + ".json");
  try { const value = await get(); await fs.mkdir(cache, { recursive: true }); await fs.writeFile(file, JSON.stringify(value)); return { value, source: "live" }; }
  catch (e) { try { return { value: JSON.parse(await fs.readFile(file, "utf8")), source: "saved copy" }; } catch { throw new Error(`${name}: ${e.message}`); } }
}
const json = async (url, opts) => { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };

export const releases = (pkg) => remember(`releases-${pkg}`, async () => {
  const p = await json(`${REGISTRY}/${pkg}`);
  return Object.keys(p.versions).filter((v) => /^\d+\.\d+\.\d+$/.test(v)).map((v) => ({ version: v, date: p.time[v].slice(0, 10) }));
});
export const advisories = (pkg, version) => remember(`advisories-${pkg}-${version}`, async () => {
  const r = await json(`${REGISTRY}/-/npm/v1/security/advisories/bulk`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [pkg]: [version] }) });
  return (r[pkg] || []).map(({ title, severity, url, vulnerable_versions }) => ({ title, severity, url, range: vulnerable_versions }));
});

// Akesis does not ship or write attacks. It reads the regression checks Uptime Kuma already publishes,
// at one pinned commit, and refuses the file if a single byte differs.
const PIN = { commit: "43ee942d84296e34a64399821987b7abe77d9356", file: "test/backend-test/test-jsonata-sandbox.js", sha256: "295fe3cc4cf7b27890337ea3e80bdfd6bac2963c080addbbe29ed4dbb1130f2d" };
export const checksSource = `louislam/uptime-kuma@${PIN.commit.slice(0, 7)}`;
export async function attackChecks() {
  const file = path.join(cache, "attack-checks.js");
  let text = await fs.readFile(file, "utf8").catch(() => null);
  if (!text || sha256(text) !== PIN.sha256) {
    const url = `https://raw.githubusercontent.com/louislam/uptime-kuma/${PIN.commit}/${PIN.file}`;
    text = await fetch(url).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    if (!text) {
      const dir = path.join(cache, "uptime-kuma");
      await fs.rm(dir, { recursive: true, force: true });
      await must("git", ["init", "-q", dir], { env: cleanEnv() });
      await must("git", ["-C", dir, "fetch", "-q", "--depth", "1", "https://github.com/louislam/uptime-kuma", PIN.commit], { env: cleanEnv({ GIT_TERMINAL_PROMPT: "0" }) });
      text = (await run("git", ["-C", dir, "show", `FETCH_HEAD:${PIN.file}`], { env: cleanEnv() })).stdout;
    }
    if (sha256(text) !== PIN.sha256) throw new Error("The published attack checks don't match the pinned copy. Refusing to run them.");
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(file, text);
  }
  // The block holds three constants and nothing else; the hash above is what makes reading it safe.
  const block = text.slice(text.indexOf("const CARRIER"), text.indexOf("describe("));
  const c = new Function(`${block}; return { ESCAPE_EACH, ESCAPE_LOOKUP, ESCAPE_CONSTRUCTOR };`)();
  return [
    { id: "A", name: "Object iterator escape", input: c.ESCAPE_EACH, marker: 221 },
    { id: "B", name: "Scope lookup escape", input: c.ESCAPE_LOOKUP, marker: 437 },
    { id: "C", name: "Constructor escape", input: c.ESCAPE_CONSTRUCTOR, marker: 2 },
  ];
}
