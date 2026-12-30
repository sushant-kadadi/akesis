// Reads a security fix, then looks for the same mistake in the rest of that project.
// It reads committed code through git. It never runs the project, writes to it, or opens files outside it.
import fs from "node:fs/promises";
import path from "node:path";
import { root, run, cleanEnv } from "./util.mjs";

const str = { type: "string" }, int = { type: "integer" };
const schema = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });
export const specs = {
  "code.search": ["Search the project with an extended regular expression. 'where' is a folder or file. Leave it out to search everything.", schema({ pattern: str, where: str }, ["pattern"])],
  "code.read": ["Read part of a file, up to 400 lines.", schema({ file: str, from: int, to: int }, ["file"])],
};
// Files that usually hold passwords or keys. They are never read or sent, even if they are committed.
const SECRET = /(^|\/)(\.env(\.[^/]*)?|\.npmrc|\.pypirc|\.netrc|\.htpasswd|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519)|(credentials?|secrets?)(\.(json|ya?ml|toml|ini|cfg|conf|txt|xml|properties|env))?|[^/]*\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|tfstate|tfvars))$/i;
const NOISE = /(^|\/)(node_modules\/|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$|poetry\.lock$|uv\.lock$|Cargo\.lock$)|\.(min\.js|min\.css|map)$/;
const MAX_DIFF = 60_000, MAX_FILE = 2_000_000, MAX_PLACES = 60, MAX_MISTAKES = 4, BATCH = 8;

export async function openRepo(dir, at = "HEAD") {
  // Settings in the project's own git config could start other programs, so those are turned off.
  const env = cleanEnv({ GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1" });
  const git = (...args) => run("git", ["--no-pager", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.quotePath=false", "-C", dir, ...args], { env, maxBuffer: 1 << 26 });
  const ok = async (...args) => { const r = await git(...args); if (r.code) throw new Error((r.stderr || "git failed").trim().split("\n")[0].slice(0, 300)); return r.stdout; };
  const top = await ok("rev-parse", "--show-toplevel").then((t) => t.trim(), (e) => { throw new Error(`${dir} isn't a git project I can read. ${e.message}`); });
  const commit = async (name) => { const r = await git("rev-parse", "--verify", "--quiet", "--end-of-options", `${name}^{commit}`); if (r.code) throw new Error(`There's no commit called "${name}" in this project.`); return r.stdout.trim(); };
  const rev = await commit(at);

  const tracked = new Set(), withheld = new Set(), texts = new Map();
  for (const e of (await ok("ls-tree", "-r", "-z", "--full-tree", rev)).split("\0").filter(Boolean)) {
    const [, mode, type, name] = e.match(/^(\d+) (\w+) \w+\t([\s\S]+)$/);
    if (type !== "blob" || mode === "120000" || NOISE.test(name)) continue; // no links, no submodules
    if (SECRET.test(name)) withheld.add(name); else tracked.add(name);
  }
  const clean = (f) => path.posix.normalize(String(f ?? "").replaceAll("\\", "/")).replace(/^(\.\/)+|\/+$/g, "");
  const text = async (file) => {
    const f = clean(file);
    if (withheld.has(f)) throw new Error(`${f} may hold passwords or keys, so it isn't read.`);
    if (!tracked.has(f)) throw new Error(`${f} isn't a file in this project.`);
    if (!texts.has(f)) {
      if (Number(await ok("cat-file", "-s", `${rev}:${f}`)) > MAX_FILE) throw new Error(`${f} is too large to read.`);
      texts.set(f, await ok("cat-file", "blob", `${rev}:${f}`));
    }
    return texts.get(f);
  };
  return {
    top, rev, name: path.basename(top), files: tracked.size, withheld, clean,
    async read(file, from = 1, to = from + 250) {
      const all = (await text(file)).split("\n"); from = Math.max(1, Math.trunc(from)); to = Math.min(all.length, Math.trunc(to), from + 400);
      return { file: clean(file), lines: all.length, text: all.slice(from - 1, to).map((l, i) => `${from + i}\t${l.slice(0, 1000)}`).join("\n") };
    },
    async search(pattern, where = "") {
      const w = clean(where) === "." ? "" : clean(where);
      if (w.startsWith("..") || w.startsWith("/")) throw new Error(`${where} is outside this project.`);
      const r = await git("--literal-pathspecs", "grep", "-nIzE", "--full-name", "--max-count=60", "-e", String(pattern), rev, "--", `${top}/${w}`);
      if (r.killed) throw new Error("That search took too long. Try a simpler pattern.");
      if (r.code && r.stderr.trim() && !r.stdout) throw new Error(`Search failed: ${r.stderr.trim().slice(0, 200)}`);
      const lines = r.stdout.split("\n").map((l) => l.match(/^\w+:([^\0]*)\0(\d+)[:\0](.*)$/)).filter((m) => m && tracked.has(m[1])).map((m) => `${m[1]}:${m[2]}:${m[3].slice(0, 220)}`);
      return { matches: lines.length, lines: lines.slice(0, 120) };
    },
    async fix(name) {
      const range = String(name).split(/\.{2,3}/); if (range.length > 2 || range.some((x) => !x)) throw new Error(`"${name}" isn't a commit or a range like abc123..def456.`);
      const to = await commit(range.at(-1));
      const parents = (await ok("rev-list", "--parents", "-n", "1", to)).trim().split(" ").slice(1);
      if (range.length === 1 && !parents.length) throw new Error("That's the project's first commit, so there's nothing to compare it with.");
      const from = range.length === 2 ? await commit(range[0]) : parents[0];
      const raw = await ok("diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U8", from, to);
      const parts = raw.split(/^(?=diff --git )/m).filter(Boolean), kept = [], files = []; let size = 0, cut = 0;
      for (const p of parts) {
        const f = p.match(/^\+\+\+ b\/(.+?)\t?$/m)?.[1] ?? p.match(/^--- a\/(.+?)\t?$/m)?.[1]; // none: a binary file or a rename
        if (!f || NOISE.test(f)) continue;
        if (SECRET.test(f)) { withheld.add(f); continue; }
        files.push(f); if (size + p.length > MAX_DIFF) { cut++; continue; }
        kept.push(p); size += p.length;
      }
      if (!kept.length) throw new Error(files.length ? "That change is too large to read. Point at a smaller commit." : "That commit doesn't change any code I can read.");
      return { sha: to, title: (await ok("log", "-1", "--format=%s", to)).trim(), message: (await ok("log", "-1", "--format=%B", to)).trim().slice(0, 6000), diff: kept.join(""), files, cut, included: (await git("merge-base", "--is-ancestor", to, rev)).code === 0 };
    },
  };
}

export async function check({ repo, fix, brain, onEvent = () => {} }) {
  const permissions = JSON.parse(await fs.readFile(path.join(root, "agents", "check", "permissions.json"), "utf8"));
  const log = [], began = Date.now(), seen = new Set();
  const emit = (e) => { const full = { n: log.length, t: Date.now() - began, ...e }; log.push(full); onEvent(full); };
  const tools = {
    "code.search": async ({ pattern, where }) => { const d = await repo.search(pattern, where); return [`${d.matches} matches`, d]; },
    "code.read": async ({ file, from, to }) => { const d = await repo.read(file, from, to); seen.add(d.file); return [d.file, d]; },
  };
  const ask = async (agent, task) => {
    const allowed = permissions[agent] ?? [];
    const call = async (tool, args = {}) => {
      if (!allowed.includes(tool) || !tools[tool]) throw new Error(`${agent} is not allowed to use ${tool}`);
      try { const [summary, data] = await tools[tool](args); emit({ type: "tool", agent, tool, args, summary }); return data; }
      catch (e) { emit({ type: "tool", agent, tool, args, summary: e.message, bad: true }); throw e; }
    };
    return brain.think(agent, task, { call, allowed, specs, say: (text) => emit({ type: "say", agent, text }) });
  };

  emit({ type: "phase", title: "Understand the fix" });
  const change = { message: fix.message, change: fix.diff, ...(fix.cut ? { note: `${fix.cut} more files changed but were too large to include. All changed files: ${fix.files.join(", ")}` } : {}) };
  const found = await ask("check/reader", change);
  const mistakes = (found.mistakes ?? []).filter((m) => m?.mistake && m?.pattern).slice(0, MAX_MISTAKES).map((m) => ({ mistake: String(m.mistake).slice(0, 2000), pattern: String(m.pattern).slice(0, 2000) }));
  if (!found.clear || !mistakes.length) throw new Error(`I couldn't tell what mistake this commit fixes, so I didn't search. ${String(found.explanation ?? "").slice(0, 400)}`);

  // From here on, a problem such as a spending limit still leaves a report with what was found so far.
  const places = []; let stopped = null, dropped = 0;
  try {
    // Each mistake gets its own hunt. Given two at once, a hunter tends to follow one and forget the other.
    for (const [k, m] of mistakes.entries()) {
      const label = mistakes.length > 1 ? `, mistake ${k + 1} of ${mistakes.length}` : "", rounds = mistakes.length > 1 ? 2 : 3, found = [];
      emit({ type: "phase", title: `Look for it elsewhere${label}` });
      for (let i = 0; i < rounds && places.length < MAX_PLACES; i++) {
        const h = await ask("check/hunter", { ...m, fix: fix.diff, alreadyReported: places.map((p) => `${p.file}:${p.line}`) });
        let fresh = 0;
        for (const s of h.sites ?? []) {
          const f = await repo.read(s.file, 1, 1).catch(() => null), line = Math.trunc(s.line);
          if (!f || !(line >= 1 && line <= f.lines)) { dropped++; emit({ type: "correction", text: `${s.file}:${s.line} doesn't exist, so it was dropped.` }); continue; }
          if (places.length >= MAX_PLACES || places.some((p) => p.file === f.file && Math.abs(p.line - line) <= 3)) continue;
          const place = { id: places.length + 1, mistake: k, file: f.file, line, why: String(s.why).slice(0, 1200), verdict: "unsure", reason: "Not double-checked." };
          places.push(place); found.push(place); fresh++;
        }
        if (!fresh) break;
      }
      // Double-check before the next hunt, so a run that stops early still has finished results.
      if (found.length) emit({ type: "phase", title: `Try to prove each one wrong${label}` });
      for (let i = 0; i < found.length; i += BATCH) {
        const batch = found.slice(i, i + BATCH);
        const d = await ask("check/doubter", { mistake: m.mistake, places: batch.map(({ id, file, line, why }) => ({ id, file, line, claim: why })) });
        for (const v of d.verdicts ?? []) { const p = batch.find((x) => x.id === v.id); if (p && ["real", "safe", "unsure"].includes(v.verdict)) Object.assign(p, { verdict: v.verdict, reason: String(v.reason).slice(0, 1200) }); }
      }
    }
  } catch (e) { stopped = e.message; emit({ type: "correction", text: `Stopped early: ${e.message}` }); }

  for (const p of places) { const f = await repo.read(p.file, Math.max(1, p.line - 4), p.line + 6); p.code = f.text; }
  return {
    project: repo.name, at: repo.rev, fix: { sha: fix.sha, title: fix.title, files: fix.files, included: fix.included }, mistakes, places, stopped, dropped,
    read: { files: seen.size, of: repo.files, withheld: [...repo.withheld].sort() }, model: brain.info.label, usage: { ...brain.usage }, seconds: Math.round((Date.now() - began) / 1000), madeAt: new Date().toISOString(), log,
  };
}

export async function writeCheck(result, out) {
  const { log, ...data } = result, page = await fs.readFile(path.join(root, "ui", "check.html"), "utf8"), slot = '<script id="data" type="application/json">null</script>';
  if (!page.includes(slot)) throw new Error("The page has no place for the data.");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, page.replace(slot, () => slot.replace("null", () => JSON.stringify(data).replace(/</g, "\\u003c"))), { mode: 0o600 });
}
