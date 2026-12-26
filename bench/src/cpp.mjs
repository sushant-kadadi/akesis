// How a C or C++ project is built, with the same memory and overflow checkers Akesis uses, and tested.
import fs from "node:fs/promises";
import path from "node:path";
import { must, cleanEnv } from "../../src/util.mjs";

const SAN = "-fsanitize=address,undefined -O1 -g1";
const env = { ASAN_OPTIONS: "detect_leaks=0:allocator_may_return_null=1:max_allocation_size_mb=2000", UBSAN_OPTIONS: "print_stacktrace=0" };
export function cpp({ c, src, home, bin, execute }) {
  const harness = path.join(home, "harness"), build = path.join(home, "build"), source = path.join(harness, "program.cpp");
  // Compilers run cut off too, so changed code can't pull the answers in with an #include.
  const ninja = (target, opts) => execute(["/usr/bin/ninja", "-C", build, target], { timeout: 1800000, ...opts });
  const errors = (r) => r.all.split("\n").filter((l) => /error|FAILED|undefined reference/.test(l)).slice(0, 20).join("\n").slice(0, 3000) || r.text;
  return {
    async install() {
      for (const t of ["cmake", "ctest", "ninja", "c++"]) await fs.access(`/usr/bin/${t}`).catch(() => { throw new Error("Install the C++ tools first: sudo apt install cmake ninja-build g++"); });
      await fs.mkdir(harness, { recursive: true }); await fs.copyFile(path.join(c.dir, "CMakeLists.txt"), path.join(harness, "CMakeLists.txt")); await fs.writeFile(source, "int main() {}\n");
      await must("/usr/bin/cmake", ["-S", harness, "-B", build, "-G", "Ninja", `-DSRC=${src}`, "-DCMAKE_BUILD_TYPE=None", `-DCMAKE_C_FLAGS=${SAN}`, `-DCMAKE_CXX_FLAGS=${SAN}`], { env: cleanEnv(), timeout: 600000 });
      const r = await ninja(c.target ?? "unit"); if (!r.passed) throw new Error(`${c.id} doesn't build: ${errors(r)}`);
    },
    async build() { const r = await ninja(c.target ?? "unit"); return { ok: r.passed, errors: r.passed ? "" : errors(r) }; },
    async tests() {
      if (!c.tests.length) return { list: {}, text: "" };
      const list = {}, b = await ninja(c.target ?? "unit"); if (!b.passed) return { list, text: errors(b) };
      const args = c.tests.map((a) => a.replaceAll("{build}", build).replaceAll("{src}", src));
      if (args[0].startsWith("--gtest")) { // Google Test
        const r = await execute([path.join(build, "unit"), "--gtest_color=no", ...args], { env, cwd: c.testDir ? path.join(src, c.testDir) : undefined });
        for (const m of r.all.matchAll(/^\[ +(OK|FAILED|SKIPPED) +\] ([\w./]+) \(/gm)) list[m[2]] = m[1] === "OK"; return { list, text: r.text };
      }
      if (args[0] === "ctest") {
        const r = await execute(["/usr/bin/ctest", "--test-dir", build, "-j2", "--timeout", "120"], { env });
        for (const m of r.all.matchAll(/Test +#\d+: (\S+) \.*\**\s*(\w+)/g)) list[m[1]] = m[2] === "Passed"; return { list, text: r.text };
      }
      const r = await execute(args, { env, cwd: src }); // the project's own test script: it lists what failed
      for (const m of r.all.matchAll(new RegExp(c.passLine, "gm"))) list[m[1]] = true;
      return { list, text: r.text };
    },
    async program(file, _name, opts) {
      await fs.copyFile(file, source);
      // A hidden check is compiled with the answers in view, because it is one of them. Its own helper file sits next to it.
      const b = await ninja("program", { hidden: opts?.hidden }); if (!b.passed) return { built: false, passed: false, exit: 1, crash: null, overflow: [], text: errors(b), errors: errors(b) };
      const r = await execute([path.join(build, "program")], { env, timeout: 120000, ...opts }); await fs.writeFile(source, "int main() {}\n");
      const crash = r.all.match(/ERROR: AddressSanitizer: ([\w-]+)/)?.[1] ?? null, overflow = [...new Set([...r.all.matchAll(/([\w./+-]+):(\d+):\d+: runtime error: (.+)/g)].map((m) => `${m[1]}:${m[2]}: ${m[3]}`))];
      r.text = r.all.split("Shadow bytes around")[0].trim().slice(-3000); delete r.all; // the memory map that follows helps nobody
      return { built: true, ...r, crash, overflow, passed: r.passed && !crash && !overflow.length };
    },
  };
}
