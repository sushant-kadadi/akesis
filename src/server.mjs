// Local live mode. It listens on this computer only and has no login, so don't put it on the internet as is.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { root } from "./util.mjs";
import { buildOrg } from "./org.mjs";
import { startRecall } from "./recall.mjs";

export async function serve({ workspace, port, brainFor }) {
  const clients = new Set();
  let events = [], current = null, busy = false;
  const push = (e) => { events.push(e); for (const c of clients) c.write(`data: ${JSON.stringify(e)}\n\n`); };
  const reply = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const body = async (req) => { let t = ""; for await (const c of req) { t += c; if (t.length > 1e4) throw new Error("Too large"); } return JSON.parse(t || "{}"); };
  const server = http.createServer(async (req, res) => {
    try {
      const { port: p } = server.address();
      const hosts = [`127.0.0.1:${p}`, `localhost:${p}`];
      if (!hosts.includes(req.headers.host)) return reply(res, 403, { error: "Open this page through localhost." });
      if (req.method === "POST" && (!hosts.some((h) => req.headers.origin === `http://${h}`) || !/^application\/json/.test(req.headers["content-type"] ?? ""))) return reply(res, 403, { error: "This request didn't come from the Akesis page." });
      if (req.method === "GET" && req.url === "/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(await fs.readFile(path.join(root, "ui", "index.html"))); }
      if (req.method === "GET" && req.url === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
        res.write(`event: hello\ndata: ${JSON.stringify({ events, ai: !!process.env.ANTHROPIC_API_KEY, busy })}\n\n`);
        clients.add(res); return req.on("close", () => clients.delete(res));
      }
      if (req.method === "POST" && req.url === "/api/run") {
        if (busy) return reply(res, 409, { error: "A recall is already running." });
        const { agents } = await body(req);
        busy = true; events = []; current = null;
        for (const c of clients) c.write("event: reset\ndata: {}\n\n");
        reply(res, 202, { ok: true });
        try { await buildOrg(workspace); current = await startRecall({ workspace, runDir: path.join(root, "runs", "latest"), brain: await brainFor(agents === "claude" ? "claude" : "scripted"), onEvent: push }); }
        catch (e) { push({ n: events.length, t: 0, type: "failed", text: e.message }); }
        busy = false; return;
      }
      if (req.method === "POST" && req.url === "/api/decide") {
        const { id, choice, by } = await body(req);
        if (!current) return reply(res, 409, { error: "Nothing is waiting for a decision." });
        await current.decide(id, choice, by); return reply(res, 200, { ok: true });
      }
      reply(res, 404, { error: "Not found" });
    } catch (e) { if (!res.headersSent) reply(res, 400, { error: e.message }); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  console.log(`Akesis is at http://localhost:${server.address().port}`);
  return server;
}
