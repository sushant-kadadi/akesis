import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const cache = path.join(root, ".cache");
export const sha256 = (x) => createHash("sha256").update(typeof x === "string" || Buffer.isBuffer(x) ? x : JSON.stringify(x)).digest("hex");
export const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { maxBuffer: 1 << 24, timeout: 120000, ...opts }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, stdout, stderr, killed: !!error?.killed }));
});
export const must = async (cmd, args, opts) => {
  const r = await run(cmd, args, opts);
  if (r.code) throw new Error(`${cmd} ${args.slice(0, 4).join(" ")} failed: ${(r.stderr || r.stdout).slice(-400)}`);
  return r.stdout.trim();
};
// Only what npm and git need. Tokens and keys in the environment never reach a service under test.
export const cleanEnv = (extra = {}) => {
  const keep = /^(PATH|HOME|TMPDIR|LANG|SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS|HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|npm_config_registry)$/;
  return { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.test(k))), ...extra };
};
