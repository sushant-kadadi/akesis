// One C++ project under repair: pinned source without its history, a sanitizer build, and isolated test runs.
import fs from "node:fs/promises";
import path from "node:path";
import { must, run, cleanEnv, root, sha256 } from "../util.mjs";
import { gitEnv } from "../org.mjs";

const SAN = "-fsanitize=address,undefined -O1";
export const loadCase = async (id) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Unknown case");
  const dir = path.join(root, "cases", id);
  return { ...JSON.parse(await fs.readFile(path.join(dir, "case.json"), "utf8")), dir };
};
let net;
async function isolation() { // no network for code under test, where the system allows it
  if (net === undefined) net = (await run("unshare", ["-rn", "true"])).code === 0 ? ["unshare", "-rn"] : [];
  return net;
}

export async function openProject(c, log = () => {}) {
  if (process.platform !== "linux") throw new Error("The CVE run needs Linux. On a Mac or Windows PC, use the GitHub workflow in .github/workflows/ai-fix.yml.");
  for (const t of ["cmake", "ninja", "c++"]) if ((await run(t, ["--version"])).code) throw new Error(`Install ${t} first: sudo apt install cmake ninja-build g++`);
  const home = path.join(root, "workspace", "cve", c.id), src = path.join(home, "src"), build = path.join(home, "build"), up = path.join(home, "upstream");
  const bin = path.join(home, "bin"), tmp = path.join(home, "tmp");
  const git = (...a) => must("git", a, { cwd: src, env: gitEnv() });
  if (!(await fs.stat(path.join(build, "ready")).catch(() => null))) {
    log("Getting the pinned source");
    await fs.rm(home, { recursive: true, force: true });
    for (const d of [up, src, bin, tmp]) await fs.mkdir(d, { recursive: true });
    const env = cleanEnv({ GIT_TERMINAL_PROMPT: "0" });
    await must("git", ["init", "-q", "--bare", up], { env });
    await must("git", ["-C", up, "fetch", "-q", "--depth", "2", c.repo, c.aprilFix, c.novemberFix], { env, timeout: 600000 });
    await must("sh", ["-c", 'git -C "$1" archive "$2" | tar -x -C "$3"', "sh", up, c.base, src], { env });
    // One commit and no upstream history, so an agent can't look up the answer.
    await git("init", "-q", "-b", "main"); await git("add", "-A"); await git("commit", "-q", "-m", "Pinned source");
    log("Building with memory checkers. The first build takes a few minutes");
    const flags = ["-G", "Ninja", "-DCMAKE_BUILD_TYPE=RelWithDebInfo", `-DCMAKE_C_FLAGS=${SAN}`, `-DCMAKE_CXX_FLAGS=${SAN}`, "-DBUILD_SHARED_LIBS=ON", "-DCMAKE_EXPORT_COMPILE_COMMANDS=ON",
      "-DOPENEXR_BUILD_TOOLS=OFF", "-DOPENEXR_INSTALL_TOOLS=OFF", "-DOPENEXR_BUILD_EXAMPLES=OFF", "-DOPENEXR_BUILD_PYTHON=OFF", "-DBUILD_TESTING=ON"];
    await must("cmake", ["-S", src, "-B", build, ...flags], { env, timeout: 600000 });
    await must("ninja", ["-C", build, "OpenEXRUtilTest"], { env, timeout: 1800000 });
    await fs.writeFile(path.join(build, "ready"), "");
  }
  await fs.mkdir(bin, { recursive: true });

  const inside = (f) => { const p = path.resolve(src, f); if (!p.startsWith(src + path.sep) || p.includes(`${path.sep}.git${path.sep}`)) throw new Error(`Outside the project: ${f}`); return p; };
  async function execute(cmd, args, timeout = 120000) {
    const dir = await fs.mkdtemp(path.join(home, "tmp-"));
    const wrap = await isolation(), all = [...wrap, cmd, ...args];
    const r = await run(all[0], all.slice(1), { cwd: dir, timeout, env: { PATH: "/usr/bin:/bin", HOME: dir, TMPDIR: dir, ASAN_OPTIONS: "detect_leaks=0:allocator_may_return_null=1:max_allocation_size_mb=2000", UBSAN_OPTIONS: "print_stacktrace=0" } });
    await fs.rm(dir, { recursive: true, force: true });
    const text = (r.stdout + "\n" + r.stderr).replaceAll(src + "/", "").replaceAll(home, "");
    const overflow = [...new Set([...text.matchAll(/(src\/[^\s:]+):(\d+):\d+: runtime error: (.+)/g)].map((m) => `${m[1]}:${m[2]}: ${m[3]}`))];
    const crash = text.match(/ERROR: AddressSanitizer: ([\w-]+)/)?.[1] ?? null;
    const passed = r.code === 0 && !overflow.length && !crash;
    return { passed, exit: r.code, timedOut: r.killed, crash, overflow, text: text.trim().slice(-3000) };
  }
  async function compile(file, name) {
    const entry = JSON.parse(await fs.readFile(path.join(build, "compile_commands.json"), "utf8")).find((e) => e.file.endsWith("src/test/OpenEXRUtilTest/testFlatImage.cpp"));
    const include = entry.command.split(/\s+/).flatMap((t, i, a) => t === "-isystem" ? ["-isystem", a[i + 1]] : t.startsWith("-I") ? [t] : []);
    const libs = (await must("find", [build, "-name", "*.so"])).split("\n").filter(Boolean);
    const out = path.join(bin, name), dirs = [...new Set(libs.map((l) => path.dirname(l)))];
    const r = await run("c++", [...SAN.split(" "), "-g", "-std=c++17", "-UNDEBUG", ...include, file, "-o", out, ...libs, ...dirs.map((d) => `-Wl,-rpath,${d}`)], { env: cleanEnv(), timeout: 180000 });
    return { ok: r.code === 0, out, errors: r.stderr.replaceAll(src + "/", "").slice(0, 3000) };
  }
  // The November regression tests come straight from the project's own commit.
  async function hiddenChecks() {
    const size = path.join(c.dir, "size_check.cpp");
    const list = [{ id: "cve", name: "The reported overflow", file: size }];
    for (const [id, name, f] of [["flat", "Same mistake, flat images", "testFlatImage.cpp"], ["deep", "Same mistake, deep images", "testDeepImage.cpp"]]) {
      const text = await must("git", ["-C", up, "show", `${c.novemberFix}:src/test/OpenEXRUtilTest/${f}`], { env: cleanEnv() });
      const at = text.indexOf("testOriginOverflow ()"), end = text.indexOf("\n}\n", at);
      if (at < 0 || end < 0) throw new Error("The upstream test moved");
      const head = ["#include <ImfDeepImage.h>", "#include <ImfDeepImageIO.h>", "#include <ImfFlatImage.h>", "#include <ImfFlatImageIO.h>", "#include <cassert>", "#include <cstdio>", "#include <iostream>", "#include <string>", "using namespace OPENEXR_IMF_NAMESPACE;", "using namespace IMATH_NAMESPACE;", "using namespace std;"];
      const file = path.join(bin, `${id}.cpp`);
      await fs.writeFile(file, `// From ${c.repo} at ${c.novemberFix.slice(0, 8)}, BSD-3-Clause\n${head.join("\n")}\nvoid ${text.slice(at, end + 3)}int main () { testOriginOverflow (); std::cout << "ok\\n"; }\n`);
      list.push({ id, name, file });
    }
    return list;
  }
  return {
    case: c, src, home, isolated: (await isolation()).length > 0,
    reset: async () => { await git("reset", "-q", "--hard", "main"); await git("clean", "-fdq"); },
    applyPatch: (file) => git("apply", file),
    // Not trimmed: a patch that loses its last lines can't be applied again.
    diff: async () => { const r = await run("git", ["diff", "main", "--", "."], { cwd: src, env: gitEnv() }); if (r.code) throw new Error(`git diff failed: ${r.stderr.slice(-300)}`); return r.stdout; },
    changed: async () => (await git("status", "--porcelain")).split("\n").filter(Boolean).map((l) => l.trim().split(/\s+/).at(-1)),
    files: async () => { const list = (await git("ls-files", "src")).split("\n").filter((f) => /\.(c|cpp|h)$/.test(f)); return Promise.all(list.map(async (f) => [f, (await fs.readFile(path.join(src, f), "utf8")).split("\n").length - 1])); },
    async search(pattern, where = "src") {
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
      const p = inside(file); if (!path.relative(src, p).startsWith(c.editable)) throw new Error(`Only files under ${c.editable} can be changed. Tests can't.`);
      const text = await fs.readFile(p, "utf8"), count = before ? text.split(before).length - 1 : 0;
      if (count !== 1) throw new Error(`The text to replace appears ${count} times. It must appear exactly once.`);
      await fs.writeFile(p, text.replace(before, () => after)); return { file, removed: before.split("\n").length, added: after.split("\n").length };
    },
    async build() {
      const r = await run("ninja", ["-C", build, "OpenEXRUtilTest"], { env: cleanEnv(), timeout: 1800000 });
      return { ok: r.code === 0, errors: r.code ? r.stdout.replaceAll(src + "/", "").split("\n").filter((l) => /error|FAILED/.test(l)).slice(0, 20).join("\n").slice(0, 3000) : "" };
    },
    suite: (name) => execute(path.join(build, "bin", "OpenEXRUtilTest"), [name], 300000),
    async program(file, name) { const b = await compile(file, name); return b.ok ? { built: true, ...(await execute(b.out, [])) } : { built: false, passed: false, errors: b.errors }; },
    hiddenChecks,
    fingerprint: async () => sha256(await git("diff", "main")).slice(0, 16),
  };
}
