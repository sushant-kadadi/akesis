// One project under repair. Same interface as src/cve/project.mjs, so Akesis runs on it unchanged.
// Installing, building and testing depend on the language: see python.mjs and cpp.mjs.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, must, cleanEnv, sha256 } from "../../src/util.mjs";
import { gitEnv } from "../../src/org.mjs";
import { python } from "./python.mjs";
import { cpp } from "./cpp.mjs";

export const bench = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const work = path.join(bench, "workspace"), casesDir = path.join(bench, "cases");
export const runsDir = path.resolve(process.env.BENCH_RUNS || path.join(bench, "runs"));
export const caseIds = async () => (await fs.readdir(casesDir)).sort();
export const loadCase = async (id) => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Unknown case"); return { ...JSON.parse(await fs.readFile(path.join(casesDir, id, "case.json"), "utf8")), suites: ["the project's tests"], dir: path.join(casesDir, id) }; };
const isTest = (f) => /(^|\/)(tests?|testing)(\/|$)|(^|\/)test_|_test\.py$|conftest\.py$/.test(f);
const isCode = (f) => /\.(c|cc|cpp|h|hpp|def)$/.test(f) && !/(^|\/)(fuzz|examples?)(\/|$)/.test(f);
const isDoc = (f) => /(^|\/)(docs?|\.github|changes?|changelog|news|releases?)(\/|\.|$)|\.(md|rst|txt|json|lock|yaml|yml)$|pyproject\.toml$/i.test(f);
// Own network, own files view and own process list, so test code can't reach the internet, the answers or this program's keys.
const cut = ["-rnmp", "--fork", "--kill-child", "--mount-proc"];
const exists = (f) => fs.stat(f).then(() => true, () => false);

export async function openProject(c, say = () => {}) {
  if (process.platform !== "linux") throw new Error("This needs Linux.");
  const home = path.join(work, c.id), src = path.join(home, "src"), key = path.join(work, `${c.id}-answers`), up = path.join(key, "upstream"), bin = path.join(home, "bin"), isCpp = c.language === "cpp";
  const git = async (...a) => { const r = await run("git", a, { cwd: src, env: gitEnv() }); if (r.code) throw new Error(`git ${a[0]} failed: ${r.stderr.slice(-300)}`); return r.stdout; };
  const known = path.join(key, "known.json");
  if (!(await exists(path.join(home, "ready")))) {
    await fs.rm(home, { recursive: true, force: true }); await fs.rm(key, { recursive: true, force: true });
    for (const d of [src, up, bin]) await fs.mkdir(d, { recursive: true });
    const env = cleanEnv({ GIT_TERMINAL_PROMPT: "0" });
    say("getting the pinned source");
    await must("git", ["init", "-q", "--bare", up], { env });
    await must("git", ["-C", up, "fetch", "-q", "--depth", "2", c.repo, ...c.first, ...c.follow], { env, timeout: 600000 });
    await must("sh", ["-c", 'git -C "$1" archive "$2" | tar -x -C "$3"', "sh", up, c.base, src], { env });
    for (const m of c.submodules ?? []) { // a git archive leaves these folders empty
      const d = path.join(src, m.path); await must("git", ["init", "-q", d], { env }); await must("git", ["-C", d, "fetch", "-q", "--depth", "1", m.repo, m.commit], { env, timeout: 600000 });
      await must("git", ["-C", d, "checkout", "-q", "FETCH_HEAD"], { env }); await fs.rm(path.join(d, ".git"), { recursive: true });
    }
    await git("init", "-q", "-b", "main");
    await fs.appendFile(path.join(src, ".git", "info", "exclude"), "\n*.egg-info\n__pycache__\n*.pyc\n.pytest_cache\n");
    await git("add", "-A", "-f"); await git("commit", "-q", "-m", "Pinned source");
    // The project's own two fixes, source files only, moved onto the pinned code. This has to apply cleanly.
    for (const [name, commits] of [["first", c.first], ["both", [...c.first, ...c.follow]]]) {
      for (const k of commits) {
        const files = (await must("git", ["-C", up, "diff", "--name-only", `${k}^1`, k], { env })).split("\n").filter((f) => f && !isTest(f) && (isCpp ? isCode(f) : !isDoc(f)));
        for (const f of files) {
          const d = await run("git", ["-C", up, "diff", "--binary", "--full-index", `${k}^1`, k, "--", f], { env }), p = path.join(key, "step.patch");
          await fs.writeFile(p, d.stdout);
          const a = await run("git", ["apply", "--3way", "--index", p], { cwd: src, env: { ...gitEnv(), GIT_ALTERNATE_OBJECT_DIRECTORIES: path.join(up, "objects") } }); if (a.code) throw new Error(`${c.id}: ${k.slice(0, 8)} doesn't apply to ${f}: ${a.stderr.slice(0, 200)}`);
        }
      }
      await git("add", "-A"); await fs.writeFile(path.join(key, `${name}.patch`), await git("diff", "--cached", "--binary", "HEAD"));
      await git("reset", "-q", "--hard", "HEAD"); await git("clean", "-fdq");
    }
    await git("reset", "-q", "--hard", "HEAD"); await git("clean", "-fdq");
  }
  await fs.mkdir(runsDir, { recursive: true });
  // Published advisories are read from GitHub's database at one commit. They can contain attack code, so none is kept here.
  // The C and C++ bugs have no entry there. Their reports were written for this benchmark from the first fix's own description.
  if (c.advisoryText) c.advisory = c.advisoryText;
  else {
    const note = path.join(key, "advisory.json"); let raw = await fs.readFile(note, "utf8").catch(() => null);
    if (!raw) { await fs.mkdir(key, { recursive: true }); raw = await must("curl", ["-sSfL", "--max-time", "60", c.advisorySource.url], { env: cleanEnv() }); await fs.writeFile(note, raw); }
    if (sha256(raw.trim()) !== c.advisorySource.sha256) { await fs.rm(note); throw new Error(`${c.id}: the advisory isn't the one this case was built on.`); }
    const report = JSON.parse(raw); c.advisory = `${report.summary}\n\n${report.details}`.trim();
  }
  const can = (await run("unshare", [...cut, "python3", "-I", path.join(bench, "src", "isolate.py"), "", "/bin/true"])).code === 0;
  if (!can) throw new Error("Can't cut test code off from the network here. On Ubuntu: sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0");

  const inside = (f) => { const p = path.resolve(src, f); if ((p !== src && !p.startsWith(src + path.sep)) || p.includes(`${path.sep}.git`)) throw new Error(`Outside the project: ${f}`); return p; };
  const clean = (t) => t.replaceAll(src + "/", "").replaceAll(home, "");
  // Code under test never sees the hidden checks or the project's real fixes, unless it is a hidden check.
  async function execute(args, { hidden = false, timeout = 300000, cwd, env = {} } = {}) {
    const dir = await fs.mkdtemp("/tmp/ak-"), hide = hidden ? "" : [casesDir, key, runsDir].join(":");
    const r = await run("unshare", [...cut, "python3", "-I", path.join(bench, "src", "isolate.py"), hide, ...args], { cwd: cwd ?? dir, timeout, env: { PATH: "/usr/bin:/bin", HOME: dir, TMPDIR: dir, LANG: "C.UTF-8", PYTHONDONTWRITEBYTECODE: "1", GIT_CONFIG_NOSYSTEM: "1", ...env } });
    await fs.rm(dir, { recursive: true, force: true });
    const text = clean(r.stdout + "\n" + r.stderr).trim(); return { passed: r.code === 0, exit: r.code, timedOut: r.killed, crash: null, overflow: [], text: text.slice(-3000), all: text };
  }
  const changed = async () => (await git("status", "--porcelain")).split("\n").filter(Boolean).map((l) => l.trim().split(/\s+/).at(-1));
  const lang = (isCpp ? cpp : python)({ c, src, home, bin, execute, changed });
  // Agents can only edit existing files, so anything new after a test run was left behind by the tests.
  const outcomes = async () => { try { return await lang.tests(); } finally { await git("clean", "-fdq"); } };
  const reset = async () => { await git("reset", "-q", "--hard", "main"); await git("clean", "-fdq"); };
  const applyPatch = (file) => git("apply", file);
  const P = {
    case: c, src, home, isolated: true, reset, applyPatch, known: (n) => path.join(key, `${n}.patch`),
    diff: async () => { await git("add", "-A", "-N"); return git("diff", "main", "--", "."); },
    changed,
    async search(pattern, where = "src") {
      if (where === "src" && !(await exists(path.join(src, "src")))) where = c.editable;
      inside(where);
      const r = await run("git", ["grep", "-nIE", "--max-count=60", "-e", pattern, "--", where], { cwd: src, env: gitEnv() });
      if (r.code > 1) throw new Error(`Search failed: ${r.stderr.slice(0, 200)}`);
      const lines = r.stdout.split("\n").filter(Boolean); return { matches: lines.length, lines: lines.slice(0, 120).map((l) => l.slice(0, 220)) };
    },
    async read(file, from = 1, to = from + 250) {
      const all = (await fs.readFile(inside(file), "utf8")).split("\n"); from = Math.max(1, from); to = Math.min(all.length, to, from + 400);
      return { file, lines: all.length, text: all.slice(from - 1, to).map((l, i) => `${from + i}\t${l}`).join("\n") };
    },
    async replace(file, before, after) {
      const p = inside(file), rel = path.relative(src, p); if (!rel.startsWith(c.editable) || isTest(rel)) throw new Error(`Only files under ${c.editable} can be changed. Tests can't.`);
      const text = await fs.readFile(p, "utf8"), count = before ? text.split(before).length - 1 : 0;
      if (count !== 1) throw new Error(`The text to replace appears ${count} times. It must appear exactly once.`);
      await fs.writeFile(p, text.replace(before, () => after)); return { file, removed: before.split("\n").length, added: after.split("\n").length };
    },
    build: lang.build,
    // Only tests that pass both before any fix and after the project's own full fix can count against a change.
    async suite() {
      const keep = JSON.parse(await fs.readFile(known, "utf8")); if (!c.tests.length) return { passed: true, exit: 0, timedOut: false, crash: null, overflow: [], text: "This project has no tests of its own." }; let { list, text } = await outcomes(), broken = keep.filter((k) => list[k] !== true);
      if (broken.length) { const again = await outcomes(); broken = broken.filter((k) => again.list[k] !== true); } // one bad run could be bad luck; two isn't
      return { passed: !broken.length, exit: broken.length ? 1 : 0, timedOut: false, crash: null, overflow: [], text: broken.length ? `${broken.length} of ${keep.length} tests that passed before now fail:\n${broken.slice(0, 15).join("\n")}\n\n${text.slice(-1800)}` : `${keep.length} tests passed` };
    },
    program: lang.program,
    async hiddenChecks() { return [["reported", "The reported problem"], ["elsewhere", "The part the first fix missed"], ["works", "What worked before"]].map(([id, name]) => ({ id, name, file: path.join(c.dir, `${id}.${isCpp ? "cpp" : "py"}`) })); },
  };
  if (!(await exists(path.join(home, "ready")))) {
    say(isCpp ? "building it with memory checkers" : "installing it"); await lang.install(); await reset();
    say("recording which tests pass today");
    const a = (await outcomes()).list; if (process.env.BENCH_DEBUG) say(JSON.stringify(Object.entries(a).filter(([, v]) => !v).map(([k]) => k)).slice(0, 1500));
    await reset(); await applyPatch(P.known("both")); const b = (await outcomes()).list; await reset();
    const keep = Object.keys(a).filter((k) => a[k] && b[k]).sort(); if (c.tests.length && !keep.length) throw new Error(`${c.id}: no existing test passes`);
    await fs.writeFile(known, JSON.stringify(keep)); await fs.writeFile(path.join(home, "ready"), "");
    say(`${keep.length} existing tests count`);
  }
  return P;
}
