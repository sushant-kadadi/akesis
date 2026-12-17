// Builds the sample company: twelve real git repositories with real history and real installed versions.
import fs from "node:fs/promises";
import path from "node:path";
import { services, ruleV1 } from "../sample/services.mjs";
import { must, cleanEnv } from "./util.mjs";

const write = (dir, files) => Promise.all(Object.entries(files).map(([f, v]) => fs.writeFile(path.join(dir, f), typeof v === "string" ? v : JSON.stringify(v, null, 2) + "\n")));
export const gitEnv = (date, who = "Sample Engineer") => cleanEnv({
  GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: "sample@northline.example", GIT_COMMITTER_NAME: who, GIT_COMMITTER_EMAIL: "sample@northline.example",
  ...(date ? { GIT_AUTHOR_DATE: `${date}T17:00:00Z`, GIT_COMMITTER_DATE: `${date}T17:00:00Z` } : {}),
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
});
export const install = (dir, version) => must("npm", ["install", `jsonata@${version}`, "--save-exact", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: dir, env: cleanEnv() });

export async function buildOrg(workspace, log = () => {}) {
  await fs.rm(workspace, { recursive: true, force: true });
  const catalog = {};
  await Promise.all(Object.entries(services).map(async ([name, s]) => {
    const dir = path.join(workspace, "services", name);
    await fs.mkdir(dir, { recursive: true });
    await must("git", ["init", "-q", "-b", "main"], { cwd: dir, env: gitEnv() });
    await write(dir, {
      ".gitignore": "node_modules\n", "index.js": s.index, "index.test.js": s.test,
      "akesis.json": { samples: s.samples, attack: s.attack },
      "package.json": { name, version: "1.4.0", private: true, main: "index.js", scripts: { test: "node --test" } },
    });
    const commit = async (date, who, msg) => { await must("git", ["add", "-A"], { cwd: dir, env: gitEnv() }); await must("git", ["commit", "-q", "-m", msg], { cwd: dir, env: gitEnv(date, who) }); };
    if (!s.history.length) await commit("2026-06-22", "Sample Engineer", `Add ${name}`);
    for (const [i, [version, date, how]] of s.history.entries()) {
      await install(dir, version);
      const bot = how === "agent";
      const subject = i === 0 ? `Add ${name}` : version === "2.2.2" ? "Update jsonata to 2.2.2 for CVE-2026-77414" : `Update jsonata to ${version}`;
      await commit(date, bot ? "dependency-agent[bot]" : "Sample Engineer", bot ? `${subject}\n\nAgent: dependency-agent\nAgent-Rule: security-fixes@v1\nFixes: CVE-2026-77414` : subject);
    }
    catalog[name] = { owner: s.owner, tier: s.tier, exposure: s.exposure };
    log(name);
  }));
  const std = path.join(workspace, "standards");
  await fs.mkdir(std, { recursive: true });
  await must("git", ["init", "-q", "-b", "main"], { cwd: std, env: gitEnv() });
  await write(std, { "AGENTS.md": ruleV1.text, "recalls.json": [] });
  await must("git", ["add", "-A"], { cwd: std, env: gitEnv() });
  await must("git", ["commit", "-q", "-m", "Agent rules: security-fixes v1"], { cwd: std, env: gitEnv("2026-08-03") });
  await write(workspace, { "catalog.json": Object.fromEntries(Object.keys(services).map((k) => [k, catalog[k]])) });
}
