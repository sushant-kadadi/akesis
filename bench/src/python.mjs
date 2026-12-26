// How a Python project is installed, checked and tested.
import fs from "node:fs/promises";
import path from "node:path";
import { must } from "../../src/util.mjs";

export function python({ c, src, home, bin, execute, changed }) {
  const venv = path.join(home, "venv"), py = path.join(venv, "bin", "python");
  return {
    async install() {
      const env = { ...process.env, SETUPTOOLS_SCM_PRETEND_VERSION: "1.0.0", UV_DYNAMIC_VERSIONING_BYPASS: "1.0.0", HATCH_VCS_PRETEND_VERSION: "1.0.0", VIRTUAL_ENV: venv };
      for (const k of Object.keys(env)) if (/KEY|TOKEN|SECRET/i.test(k)) delete env[k];
      await must("uv", ["venv", "-q", "-p", "3.12", venv], { env, timeout: 600000 });
      await must("uv", ["pip", "install", "-q", "--no-deps", "-r", path.join(c.dir, "requirements.lock")], { env, timeout: 900000 });
      await must("uv", ["pip", "install", "-q", "--no-deps", ...c.packages.flatMap((p) => ["-e", path.join(src, p)])], { env, timeout: 900000 });
    },
    // Python has no build. This catches what a build would: code that doesn't parse or can't be loaded.
    async build() {
      const files = (await changed()).filter((f) => f.endsWith(".py"));
      const r = await execute([py, "-c", "import sys, importlib\nfor f in sys.argv[2:]: compile(open(f, encoding='utf8').read(), f, 'exec')\nimportlib.import_module(sys.argv[1])", c.module, ...files], { cwd: src });
      return { ok: r.passed, errors: r.passed ? "" : r.text.slice(-1500) };
    },
    async tests() {
      const list = {};
      if (c.runner === "django") {
        const r = await execute([py, "manage.py", "test", "-v", "2", "--noinput", ...c.tests], { cwd: src });
        for (const m of r.all.matchAll(/^(\w+) \(([\w.]+)\)(?:\n[^\n]*?)?\s\.\.\. (ok|FAIL|ERROR|skipped)/gm)) list[m[2]] = m[3] === "ok";
        return { list, text: r.text };
      }
      const x = path.join(bin, "out.xml"); await fs.rm(x, { force: true });
      const r = await execute([py, "-m", "pytest", "-q", "-p", "no:cacheprovider", "--timeout", "30", "-o", "addopts=", "-o", "filterwarnings=ignore", "--junitxml", x, ...c.tests], { cwd: src });
      const xml = await fs.readFile(x, "utf8").catch(() => "");
      for (const m of xml.matchAll(/<testcase classname="([^"]*)" name="([^"]*)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g)) list[`${m[1]}::${m[2]}`] = !m[4] || !/<(failure|error|skipped)/.test(m[4]);
      return { list, text: r.text };
    },
    async program(file, _name, opts) { const r = await execute([py, file], opts); delete r.all; return { built: !/^SyntaxError|\nSyntaxError/.test(r.text), ...r }; },
  };
}
