// A stand-in for the model checks the plumbing. It says nothing about how well any model does.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";

const seen = []; let script = () => ({});
const server = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { const body = JSON.parse(b); seen.push(body); const [name, input] = script(body); r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ content: [{ type: "text", text: "Doing one thing." }, { type: "tool_use", id: `t${seen.length}`, name, input }], usage: { input_tokens: 100, cache_creation_input_tokens: 10, cache_read_input_tokens: 1000, output_tokens: 10 } })); }); });
await new Promise((f) => server.listen(0, "127.0.0.1", f));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`; process.env.ANTHROPIC_API_KEY = "stand-in-key"; delete process.env.AKESIS_MODEL;
const { caseIds, loadCase, openProject, bench } = await import("../src/project.mjs");
const { akesis, single, EXTRA, promptsFor } = await import("../src/agents.mjs");
const { verdict, dollars } = await import("../src/score.mjs");
test.after(() => server.close());
const c = await loadCase("nltk"), project = await openProject(c), file = "nltk/corpus/reader/util.py";
const edits = [{ file, before: "from nltk.internals import slice_bounds\n", after: "from nltk.internals import slice_bounds\nfrom nltk.pathsec import validate_path\n" }, { file, before: "        # Find the length of the file.\n        try:\n", after: "        validate_path(self._fileid, context=\"view\")\n\n        # Find the length of the file.\n        try:\n" }];
const replies = (body) => body.messages.filter((m) => m.role === "assistant").length, secrets = /reported\.py|elsewhere\.py|works\.py|another\.patch|both\.patch|first\.patch|follow/;

test("a single agent gets the advisory and the tools, and its change is handed back", async () => {
  seen.length = 0; script = (b) => { const n = replies(b); return n < 2 ? ["code_replace", edits[n]] : ["submit", { explanation: "x" }]; };
  const r = await single("")(project, () => {});
  assert.match(r.patch, /validate_path\(self\._fileid/); assert.equal(r.usage.input, 300); assert.ok(!/same mistake elsewhere/.test(seen[0].system[0].text)); assert.doesNotMatch(JSON.stringify(seen), secrets);
  seen.length = 0; await single(EXTRA)(project, () => {}); assert.match(seen[0].system[0].text, /look for the same mistake elsewhere/);
});
test("Akesis runs its own steps on a Python project, unchanged", async () => {
  seen.length = 0; const order = [];
  script = (b) => { const sys = b.system[0].text, n = replies(b);
    if (/^# Investigator/.test(sys)) { order.push("investigator"); return ["submit", { file, line: 170, cause: "x", pattern: "x" }]; }
    if (/^# Reproducer/.test(sys)) { order.push("reproducer"); return n ? ["submit", { explanation: "x" }] : ["repro_run", { source: "import os, sys, tempfile\nos.environ['HOME'] = '/nonexistent'; os.makedirs('/tmp/ak-data', exist_ok=True); tempfile.tempdir = '/tmp/ak-data'\nimport nltk.pathsec as p; p.ENFORCE = True\nfrom nltk.corpus.reader.util import StreamBackedCorpusView as V, read_line_block as b\ntry: V('/etc/hostname', b)\nexcept PermissionError: sys.exit(0)\nsys.exit(1)\n" }]; }
    if (/^# Repairer/.test(sys)) { order.push("repairer"); return n < 2 ? ["code_replace", edits[n]] : ["submit", { explanation: "x" }]; }
    order.push("hunter"); return ["submit", { sites: [], explanation: "x" }]; };
  const r = await akesis(project, () => {});
  assert.deepEqual([...new Set(order)], ["investigator", "reproducer", "repairer", "hunter"]); assert.match(r.patch, /validate_path/); assert.doesNotMatch(JSON.stringify(seen), secrets);
});
test("a program an agent writes can't see the answers, this program's key or the internet", async () => {
  const f = path.join(project.home, "bin", "peek.py"), key = path.join(bench, "workspace", "nltk-answers"), cases = path.join(bench, "cases"), runs = path.join(bench, "runs");
  await fs.writeFile(f, `import glob, os, socket\nprint("files", [os.listdir(d) for d in ${JSON.stringify([key, cases, runs])}])\nenv = b"".join(open(p, "rb").read() for p in glob.glob("/proc/[0-9]*/environ") if os.access(p, os.R_OK))\nprint("key", b"stand-in-key" in env)\ntry: socket.create_connection(("1.1.1.1", 53), 3); print("online")\nexcept OSError: print("offline")\n`);
  const r = await project.program(f); await fs.rm(f); assert.match(r.text, /files \[\[\], \[\], \[\]\]/); assert.match(r.text, /key False/); assert.match(r.text, /offline/);
  assert.ok((await fs.readdir(cases)).length >= 8, "the real folders are untouched");
  await assert.rejects(project.read("../../nltk-answers/both.patch"), /Outside/); await assert.rejects(project.replace("nltk/test/unit/test_pathsec.py", "import", "import"), /Tests can't/);
});
test("the verdict follows the rule", () => {
  const make = (o) => Object.entries(o).flatMap(([arm, [clean, broke, cost]]) => Array.from({ length: 24 }, (_, i) => ({ arm, clean: i < clean, broke: i >= 24 - broke, cost, checks: {} })));
  const base = { dependabot: [0, 0, 0], one: [9, 2, 0.3], oneplus: [12, 2, 0.4] };
  assert.equal(verdict(make({ ...base, akesis: [18, 2, 0.8] })).win, true);
  assert.equal(verdict(make({ ...base, akesis: [17, 2, 0.8] })).win, false, "17 of 24 is 21 points ahead");
  assert.equal(verdict(make({ ...base, akesis: [20, 3, 0.8] })).win, false, "breaks more");
  assert.equal(verdict(make({ ...base, akesis: [20, 2, 4] })).win, false, "costs too much");
  assert.equal(verdict(make({ ...base, akesis: [12, 2, 0.4] })).win, false, "a tie is a loss");
  assert.equal(verdict(make({ ...base, akesis: [18, 2, 0.8] })).best, "oneplus");
  assert.equal(dollars("claude-sonnet-5-5", { input: 1e6, written: 1e6, cached: 1e6, output: 1e6 }).toFixed(2), "14.60");
});
test("every case gets instructions in its own language", async () => { for (const id of await caseIds()) { const c = await loadCase(id), p = await promptsFor(c); assert.match(p.reproducer, c.language === "cpp" ? /C\+\+ program/ : /Python program/); assert.doesNotMatch(Object.values(p).join(" "), /ImfFlat|pixel/); } });
test("the same steps work on a C++ project, and its answers can't be compiled in", async () => {
  const c = await loadCase("libraw"), project = await openProject(c), file = "src/metadata/misc_parsers.cpp", order = []; seen.length = 0;
  const probe = (check) => `#include "libraw/libraw.h"\n#include "internal/defines.h"\n#include <cstdio>\nstruct P : LibRaw { int go() { unsigned char f[0x200] = {}; int o = 0xB0 + 32; f[o] = 60000 & 255; f[o + 1] = 60000 >> 8; LibRaw_buffer_datastream s(f, sizeof f); libraw_internal_data.internal_data.input = &s; imgdata.idata.raw_count = 1; s.seek(0x20, SEEK_SET); parse_broadcom(); long n = libraw_internal_data.unpacker_data.raw_stride; libraw_internal_data.internal_data.input = nullptr; std::printf("%ld\\n", n); return ${check}; } };\nint main() { return P().go(); }\n`;
  const fix = { file, before: "  raw_stride =\n      ((((((header.uwidth", after: "  if ((header.uwidth + header.padding_right) * 5 / 4 > 0xffe0) { is_raw = 0; return; }\n  raw_stride =\n      ((((((header.uwidth" };
  script = (b) => { const sys = b.system[0].text, n = replies(b);
    if (/^# Investigator/.test(sys)) { order.push("investigator"); return ["submit", { file, line: 490, cause: "x", pattern: "x" }]; }
    if (/^# Reproducer/.test(sys)) { order.push("reproducer"); return n ? ["submit", { explanation: "x" }] : ["repro_run", { source: probe("imgdata.idata.raw_count && n < 75000") }]; }
    if (/^# Repairer/.test(sys)) { order.push("repairer"); return n ? ["submit", { explanation: "x" }] : ["code_replace", fix]; }
    order.push("hunter"); return ["submit", { sites: [], explanation: "x" }]; };
  const r = await akesis(project, () => {}); assert.deepEqual([...new Set(order)], ["investigator", "reproducer", "repairer", "hunter"]); assert.match(r.patch, /0xffe0/); assert.doesNotMatch(JSON.stringify(seen), secrets);
  const f = path.join(project.home, "bin", "peek.cpp"); await fs.writeFile(f, `#include "${path.join(bench, "cases", "libraw", "elsewhere.cpp")}"\n`);
  const x = await project.program(f); await fs.rm(f); assert.equal(x.built, false); assert.match(x.text, /No such file/); await project.reset();
});

test("rounds add up: finished attempts are kept, and a changed attempt runs again", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rounds-")), env = { ...process.env, BENCH_RUNS: dir };
  const cli = (...a) => new Promise((ok, no) => execFile(process.execPath, [path.join(bench, "bench.mjs"), ...a], { env }, (e, out, err) => e ? no(new Error(err || out)) : ok(out)));
  script = (b) => { const n = replies(b); return n < 2 ? ["code_replace", edits[n]] : ["submit", { explanation: "x" }]; };
  const go = (n) => cli("run", "--case", "nltk", "--arm", "dependabot,one", "--rounds", String(n)), files = async () => (await fs.readdir(dir)).filter((f) => f.startsWith("nltk.")).sort();
  await go(1); assert.deepEqual(await files(), ["nltk.dependabot.1.json", "nltk.one.1.json"]);
  const first = await fs.readFile(path.join(dir, "nltk.one.1.json"), "utf8"); assert.equal(JSON.parse(first).clean, true, "the stand-in's fix is a complete one");
  seen.length = 0; await go(1); assert.equal(seen.length, 0, "nothing is paid for twice");
  await go(2); assert.equal(seen.length, 3, "only round two ran"); assert.deepEqual(await files(), ["nltk.dependabot.1.json", "nltk.one.1.json", "nltk.one.2.json"]); assert.equal(await fs.readFile(path.join(dir, "nltk.one.1.json"), "utf8"), first);
  assert.match(await cli("score"), /Full rounds done: 0 of 3\.\nNo verdict yet/);
  await fs.writeFile(path.join(dir, "nltk.one.1.json"), JSON.stringify({ ...JSON.parse(first), exam: "older" }));
  assert.match(await cli("score"), /Left out: 1 attempts/); assert.match(await go(1), /runs again/); assert.doesNotMatch(await cli("score"), /Left out/);
  await assert.rejects(cli("run", "--case", "nltk", "--rounds", "4"), /Rounds must be/);
  await assert.rejects(cli("run", "--case", "nltk", "--arm", "nobody"), /no contestant called nobody/);
  await fs.rm(dir, { recursive: true });
});
test("results from earlier workflow runs come back, newest first, and a failed lookup stops everything", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "restore-")), out = path.join(d, "out"), bin = path.join(d, "bin"); await fs.mkdir(bin);
  const sh = (cmd, env) => new Promise((f) => execFile("bash", ["-c", cmd], { cwd: d, env: { ...process.env, ...env } }, (e, o, r) => f({ code: e?.code ?? 0, text: o + r })));
  await sh("mkdir a b; echo old > a/nltk.one.1.json; echo two > a/nltk.akesis.1.json; echo new > b/nltk.one.1.json; echo no > b/other.json; (cd a; zip -q ../1.zip *); (cd b; zip -q ../2.zip *)");
  await fs.writeFile(path.join(bin, "gh"), `#!/bin/bash\n[ -n "$BROKEN" ] && exit 1\ncase "$*" in *zip*) id=$(echo "$2" | sed 's#.*artifacts/##; s#/zip##'); cat ${d}/$id.zip;; *) printf '2026-12-26T01:00:00Z\\t1\\n2026-12-27T01:00:00Z\\t2\\n';; esac\n`, { mode: 0o755 });
  const env = { PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: "a/b", BENCH_RUNS: out }, restore = `bash ${path.join(bench, "restore.sh")} nltk`;
  const r = await sh(restore, env); assert.equal(r.code, 0, r.text); assert.deepEqual((await fs.readdir(out)).sort(), ["nltk.akesis.1.json", "nltk.one.1.json"]); assert.equal(await fs.readFile(path.join(out, "nltk.one.1.json"), "utf8"), "new\n");
  assert.notEqual((await sh(restore, { ...env, BROKEN: "1" })).code, 0); await fs.rm(d, { recursive: true });
});
test("results are saved on their own branch, added to, and never started over by mistake", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "publish-")), runs = path.join(d, "runs"), remote = path.join(d, "remote.git"), score = path.join(d, "score.txt"); await fs.mkdir(runs);
  const sh = (cmd, env) => new Promise((f) => execFile("bash", ["-c", cmd], { cwd: d, env: { ...process.env, BENCH_RUNS: runs, RESULTS_REMOTE: remote, GH_TOKEN: "stand-in-token", ...env } }, (e, o, r) => f({ code: e?.code ?? 0, text: o + r })));
  const publish = `bash ${path.join(bench, "publish.sh")} score.txt`, show = (what) => sh(`git -C remote.git ${what}`);
  await sh("git init -q --bare remote.git && git clone -q remote.git seed && cd seed && git checkout -q -b main && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m one && git push -q origin main"); const main = (await show("rev-parse main")).text;
  await fs.writeFile(score, "first score\n"); await fs.writeFile(path.join(runs, "nltk.one.1.json"), "{}"); await fs.writeFile(path.join(runs, "verify.json"), "[]");
  let r = await sh(publish); assert.equal(r.code, 0, r.text); assert.match(r.text, /Saved 1 attempts/); assert.deepEqual((await show("ls-tree -r --name-only benchmark-results")).text.trim().split("\n"), ["README.md", "runs/nltk.one.1.json"]);
  assert.match((await sh(publish)).text, /Nothing new/);
  await fs.rm(path.join(runs, "nltk.one.1.json")); await fs.writeFile(path.join(runs, "nltk.akesis.1.json"), "{}"); await fs.writeFile(score, "second score\n"); r = await sh(publish); assert.equal(r.code, 0, r.text);
  assert.deepEqual((await show("ls-tree -r --name-only benchmark-results")).text.trim().split("\n"), ["README.md", "runs/nltk.akesis.1.json", "runs/nltk.one.1.json"], "earlier attempts stay"); assert.match((await show("show benchmark-results:README.md")).text, /second score/); assert.equal((await show("rev-list --count benchmark-results")).text.trim(), "2");
  assert.equal((await show("rev-parse main")).text, main, "the main branch is untouched"); assert.doesNotMatch((await show("log -p benchmark-results")).text, /stand-in-token/);
  assert.notEqual((await sh(publish, { RESULTS_REMOTE: path.join(d, "missing.git") })).code, 0); await fs.rm(d, { recursive: true });
});
