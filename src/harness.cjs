// Runs inside a locked-down child process: one service, a list of requests, results as JSON.
const path = require("node:path");
let text = "";
process.stdin.on("data", (d) => (text += d)).on("end", async () => {
  const { dir, requests } = JSON.parse(text);
  const { handle } = require(path.join(dir, "index.js"));
  const out = [];
  for (const r of requests) {
    try { out.push({ value: await handle(r) }); } catch (e) { out.push({ error: String(e?.message ?? e?.code ?? e).slice(0, 160) }); }
  }
  process.stdout.write(JSON.stringify(out), () => process.exit(0));
});
