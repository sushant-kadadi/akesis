// The check on small made-up projects, with a stand-in for the AI. This tests the plumbing, not a model's judgment.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { openRepo, check, writeCheck } from "../src/check.mjs";
import { root } from "../src/util.mjs";

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "akesis-check-"));
test.after(() => fs.rm(tmp, { recursive: true, force: true }));
const git = (dir, ...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-C", dir, ...a], { encoding: "utf8" }).trim();
const put = async (dir, files) => { for (const [f, t] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await fs.writeFile(path.join(dir, f), t); } };
const commit = (dir, m) => { git(dir, "add", "-A"); git(dir, "commit", "-qm", m); return git(dir, "rev-parse", "HEAD"); };
const open = (name) => `def ${name}(name):\n    return open("files/" + name).read()\n`;
const safe = (name) => `def ${name}(name):\n    check(name)\n    return open("files/" + name).read()\n`;

async function project(name) {
  const dir = path.join(tmp, name); await fs.mkdir(dir); git(dir, "init", "-q", "-b", "main");
  await put(dir, { "app/invoices.py": open("invoice"), "app/reports.py": "import os\n\n" + open("report"), "app/photos.py": safe("photo"), "config/.env": "PASSWORD=hunter2-very-secret\n", "deploy.key": "KEY-very-secret\n", "wëird name.py": open("odd") });
  await fs.symlink("/etc/hosts", path.join(dir, "link.py"));
  const first = commit(dir, "Start");
  await put(dir, { "app/invoices.py": safe("invoice"), "config/.env": "PASSWORD=changed-very-secret\n" });
  return { dir, first, fix: commit(dir, "Check file names on the invoices page") };
}
const state = async (dir) => { const h = createHash("sha256"); for (const e of (await fs.readdir(dir, { recursive: true, withFileTypes: true })).filter((x) => x.isFile()).sort((a, b) => path.join(a.parentPath, a.name) < path.join(b.parentPath, b.name) ? -1 : 1)) h.update(e.name).update(await fs.readFile(path.join(e.parentPath, e.name))); return h.digest("hex"); };
const stand = (o = {}) => ({ info: { kind: "test", label: "stand-in" }, usage: { input: 0, cached: 0, output: 0 }, heard: [], async think(agent, task, { call }) {
  this.heard.push({ agent, task });
  if (agent === "check/reader") return o.reader ?? { clear: true, mistakes: [{ mistake: "A file name from outside is opened without a check.", pattern: "open() on outside input" }] };
  if (agent === "check/hunter") { await call("code.search", { pattern: "open\\(" }); return { sites: task.alreadyReported.length ? [] : o.sites ?? [{ file: "app/reports.py", line: 4, why: "No check" }, { file: "./app/photos.py", line: 3, why: "No check" }, { file: "app/ghost.py", line: 1, why: "x" }, { file: "app/reports.py", line: 900, why: "x" }], explanation: "" }; }
  if (o.fail) throw new Error(o.fail);
  return { verdicts: task.places.map((p) => ({ id: p.id, verdict: /photos/.test(p.file) ? "safe" : "real", reason: "Read it" })) };
} });

test("it finds the sibling, drops made-up places, sets aside safe ones, and changes nothing", async () => {
  const { dir, fix } = await project("basic"), before = await state(dir), repo = await openRepo(dir), brain = stand();
  const r = await check({ repo, fix: await repo.fix(fix), brain });
  assert.deepEqual(r.places.map((p) => [p.file, p.line, p.verdict]), [["app/reports.py", 4, "real"], ["app/photos.py", 3, "safe"]]);
  assert.equal(r.dropped, 2); assert.equal(r.stopped, null); assert.match(r.places[0].code, /4\t {4}return open/);
  assert.equal(await state(dir), before, "not one file in the project changed, .git included");
});
test("files that may hold secrets are never read, searched or sent, even inside the fix", async () => {
  const { dir, fix } = await project("secrets"), repo = await openRepo(dir), f = await repo.fix(fix);
  assert.ok(!/very-secret/.test(f.diff)); assert.deepEqual(f.files, ["app/invoices.py"]);
  await assert.rejects(repo.read("config/.env"), /passwords or keys/); await assert.rejects(repo.read("deploy.key"), /passwords or keys/);
  assert.equal((await repo.search("very-secret")).matches, 0); assert.deepEqual([...repo.withheld].sort(), ["config/.env", "deploy.key"]);
});
test("agents can't leave the project", async () => {
  const { dir } = await project("fence"), repo = await openRepo(dir);
  for (const f of ["../basic/app/invoices.py", "/etc/hosts", "link.py", ".git/config", "app/../../fence/deploy.key"]) await assert.rejects(repo.read(f), /isn't a file|passwords/);
  await assert.rejects(repo.search("x", "../basic"), /outside/); await assert.rejects(repo.search("x", "/etc"), /outside/);
  assert.equal((await repo.search("open\\(", "app")).matches, 3); assert.equal((await repo.search("open\\(", "app/photos.py")).matches, 1);
  assert.equal((await repo.search("open\\(")).matches, 4, "odd file names are searched too"); assert.match((await repo.read("wëird name.py")).text, /odd/);
  await assert.rejects(repo.search("("), /Search failed/);
});
test("a booby-trapped project can't start a program", async () => {
  const { dir, fix } = await project("trap"), mark = path.join(tmp, "ran"), evil = path.join(dir, "evil.sh");
  await fs.writeFile(evil, `#!/bin/sh\ntouch ${mark}\n`, { mode: 0o755 });
  for (const k of ["core.fsmonitor", "diff.external", "core.pager", "diff.x.textconv", "diff.x.command", "filter.x.smudge", "filter.x.clean"]) git(dir, "config", k, evil);
  await fs.writeFile(path.join(dir, ".git/info/attributes"), "*.py diff=x filter=x\n");
  const repo = await openRepo(dir); await check({ repo, fix: await repo.fix(fix), brain: stand() });
  await assert.rejects(fs.access(mark), "nothing in the project's settings ran");
});
test("bad input gets a plain answer", async () => {
  const { dir, first, fix } = await project("input"), repo = await openRepo(dir);
  await assert.rejects(openRepo(tmp), /isn't a git project/); await assert.rejects(openRepo(dir, "nope"), /no commit called/);
  await assert.rejects(repo.fix("nope"), /no commit called/); await assert.rejects(repo.fix("--output=/tmp/x"), /no commit called/); await assert.rejects(repo.fix(first), /first commit/);
  assert.equal((await repo.fix(`${first}..${fix}`)).sha, fix); assert.equal((await repo.fix(fix)).included, true);
  assert.equal((await (await openRepo(dir, first)).fix(fix)).included, false);
  await put(dir, { "package-lock.json": "{}" }); await assert.rejects((await openRepo(dir)).fix(commit(dir, "Lock")), /doesn't change any code/);
  await assert.rejects(check({ repo, fix: await repo.fix(fix), brain: stand({ reader: { clear: false, mistakes: [], explanation: "It only renames a button." } }) }), /couldn't tell.*renames a button/s);
});
test("a fix for two mistakes gets a separate hunt for each", async () => {
  const { dir, fix } = await project("two"), repo = await openRepo(dir), brain = stand({ reader: { clear: true, mistakes: [{ mistake: "First", pattern: "a" }, { mistake: "Second", pattern: "b" }] } });
  const think = brain.think; brain.think = function (agent, task, tools) { return agent === "check/hunter" ? (this.heard.push({ agent, task }), { sites: task.mistake === "Second" ? [{ file: "app/reports.py", line: 4, why: "x" }] : [] }) : think.call(this, agent, task, tools); };
  const r = await check({ repo, fix: await repo.fix(fix), brain }), hunts = brain.heard.filter((h) => h.agent === "check/hunter").map((h) => h.task.mistake);
  assert.deepEqual(hunts, ["First", "Second", "Second"], "finding nothing for the first doesn't end the search"); assert.equal(r.places[0].mistake, 1); assert.equal(brain.heard.at(-1).task.places[0].mistake, "Second");
});
test("if it has to stop early, what it found is kept and nothing is called checked", async () => {
  const { dir, fix } = await project("early"), repo = await openRepo(dir), r = await check({ repo, fix: await repo.fix(fix), brain: stand({ fail: "token limit" }) });
  assert.equal(r.stopped, "token limit"); assert.ok(r.places.length === 2 && r.places.every((p) => p.verdict === "unsure" && p.reason === "Not double-checked."));
});
test("the page can't be broken by the project's code, and it loads nothing", async () => {
  const { dir } = await project("page"); await put(dir, { "app/x.py": 'a = "</script><img src=x onerror=alert(1)>"\n', "app/invoices.py": safe("invoice") + "# more\n" });
  const repo = await openRepo(dir, commit(dir, "Fix </script>")), out = path.join(tmp, "page.html");
  await writeCheck(await check({ repo, fix: await repo.fix("HEAD"), brain: stand({ sites: [{ file: "app/x.py", line: 1, why: "</script><b>" }] }) }), out);
  const html = await fs.readFile(out, "utf8"); assert.equal(html.match(/<\/script>/g).length, 2); assert.ok(!/<img|https?:\/\//.test(html)); assert.match(html, /default-src 'none'/);
});
test("the command works end to end, asks first, and sends no secrets", async (t) => {
  const { dir, fix } = await project("command"), sent = [];
  const api = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c; sent.push(body);
    const { system, messages, tools } = JSON.parse(body), role = system[0].text.match(/# (\w+)/)[1], again = messages.length > 1, first = messages[0].content, task = JSON.parse((first[0].text ?? first).slice(11));
    assert.deepEqual(tools.map((x) => x.name), ["code_search", "code_read", "submit"]);
    const use = !again ? { name: "code_search", input: { pattern: "open|very" } } : { name: "submit", input: { Reader: { clear: true, mistakes: [{ mistake: "No check", pattern: "open" }] }, Hunter: { sites: task.alreadyReported?.length ? [] : [{ file: "app/reports.py", line: 4, why: "No check here" }], explanation: "" }, Doubter: { verdicts: [{ id: 1, verdict: "real", reason: "Nothing checks it" }] } }[role] };
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ content: [{ type: "tool_use", id: `t${messages.length}`, ...use }], usage: { input_tokens: 1000, output_tokens: 100 } }));
  });
  await new Promise((r) => api.listen(0, "127.0.0.1", r)); t.after(() => api.close());
  const out = path.join(tmp, "command.html"), env = { ...process.env, ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, NO_PROXY: "127.0.0.1", AKESIS_MODEL: "claude-sonnet-5-5" };
  const cli = (...a) => new Promise((done) => { const p = spawn(process.execPath, [path.join(root, "bin/akesis.mjs"), "check", dir, "--fix", fix, "--to", out, ...a], { env, stdio: ["ignore", "pipe", "pipe"] }); let text = ""; p.stdout.on("data", (x) => text += x); p.stderr.on("data", (x) => text += x); p.on("close", (code) => done({ code, text })); });
  t.after(() => fs.rm(path.join(root, "runs", `check-command-${fix.slice(0, 8)}`), { recursive: true, force: true }));
  const no = await cli(); assert.equal(no.code, 1); assert.match(no.text, /Add --yes/); assert.equal(sent.length, 0, "nothing is sent before a yes");
  const yes = await cli("--yes"); assert.equal(yes.code, 0, yes.text); assert.match(yes.text, /app\/reports\.py:4/); assert.match(yes.text, /about \$0\.\d\d/); assert.match(await fs.readFile(out, "utf8"), /No check here/);
  assert.ok(sent.length >= 6); assert.ok(!sent.some((b) => /very-secret|test-key/.test(b)));
});
