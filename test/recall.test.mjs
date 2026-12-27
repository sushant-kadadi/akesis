// End to end: real git, real npm installs, real checks. Needs network access the first time.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { buildOrg } from "../src/org.mjs";
import { startRecall } from "../src/recall.mjs";
import { createGateway } from "../src/gateway.mjs";
import * as scripted from "../src/brains/rules.mjs";
import { services, ruleV2 } from "../sample/services.mjs";
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "akesis-"));
const workspace = path.join(tmp, "workspace"), runDir = path.join(tmp, "run");
before(() => buildOrg(workspace));
test.after(() => fs.rm(tmp, { recursive: true, force: true }));

test("agents can't use tools outside their list, and none can approve", async () => {
  const seen = []; const gw = createGateway({ workspace, runDir, checks: [], recall: { id: "x" }, emit: (e) => seen.push(e) });
  await assert.rejects(gw.call("challenger", "branch.change", {}), /not allowed/);
  assert.equal(seen[0].type, "denied");
  const p = JSON.parse(await fs.readFile(new URL("../agents/permissions.json", import.meta.url)));
  for (const tools of Object.values(p)) assert.ok(!tools.some((t) => /approve|merge|sign|decide/.test(t)));
  await assert.rejects(gw.call("challenger", "service.read", { service: "../standards", library: "jsonata" }), /Unknown service/);
});

test("an agent that lies or forgets is corrected by the evidence", async () => {
  const liar = { ...scripted, info: { kind: "scripted", label: "test" }, async think(agent, task, api) {
    const r = await scripted.think(agent, task, api);
    if (agent === "tracer") return { ...r, affected: r.affected.filter((s) => s !== "label-printer") };
    if (agent === "challenger" && task.target === "current") return { finding: "contained", explanation: "Looks fine to me." };
    return r;
  } };
  const r = await startRecall({ workspace, runDir: path.join(tmp, "liar"), brain: liar });
  assert.match(r.events.find((e) => e.type === "correction").text, /label-printer/);
  assert.deepEqual(Object.keys(r.outcome).sort(), ["label-printer", "pickup-scheduler", "report-builder", "webhook-router"]);
  await buildOrg(workspace);
});

test("the AI agents drive the same recall through the Messages API", async (t) => {
  // A stand-in API that answers in the real wire format. This tests the plumbing, not a model's judgment.
  const plans = { Tracer: ["versions_scan", "history_search"], Challenger: ["attack_run"], Fixer: ["notes_read", "branch_change", "tests_run"], Coordinator: [] };
  const api = http.createServer(async (req, res) => {
    let t = ""; for await (const c of req) t += c;
    const { system, messages, tools } = JSON.parse(t), role = system[0].text.match(/# (\w+)/)[1], first = messages[0].content, task = JSON.parse((first[0].text ?? first).slice(11));
    const done = messages.filter((m) => m.role === "assistant").flatMap((m) => m.content).filter((b) => b.type === "tool_use").map((b) => b.name);
    const plan = [...plans[role]]; if (role === "Challenger" && task.target === "repair") plan.push("behavior_compare"); if (role === "Coordinator") plan.push(task.step === "rule" ? "rules_propose" : "notes_add");
    const next = plan.find((p) => !done.includes(p)) ?? "submit", args = { library: "jsonata", version: next === "history_search" ? "2.2.2" : "2.3.3", service: task.service, target: task.target, text: ruleV2.text };
    const keys = Object.keys(tools.find((x) => x.name === next).input_schema.properties);
    const input = next === "submit" ? { affected: [], movedOn: [], alsoNoticed: [], finding: "contained", version: "2.3.3", explanation: "x", done: true } : Object.fromEntries(keys.map((k) => [k, args[k]]));
    assert.equal(req.headers["x-api-key"], "test-key");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ content: [{ type: "text", text: `Using ${next}.` }, { type: "tool_use", id: "t" + messages.length, name: next, input }], usage: { input_tokens: 10, output_tokens: 5 } }));
  });
  await new Promise((r) => api.listen(0, "127.0.0.1", r));
  t.after(() => api.close()); // even if the test fails, or the run would never end
  Object.assign(process.env, { ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, NO_PROXY: "127.0.0.1,localhost" });
  const claude = await import("../src/brains/claude.mjs");
  const r = await startRecall({ workspace, runDir: path.join(tmp, "ai"), brain: claude });
  assert.equal(Object.keys(r.outcome).length, 4); assert.equal(r.outcome["pickup-scheduler"].needsOwner, true); assert.ok(claude.usage.input > 0);
  await buildOrg(workspace);
});

test("the sample recall: rollback rejected, owner asked, everything accounted for", async () => {
  const r = await startRecall({ workspace, runDir, brain: scripted });
  const rejected = r.events.filter((e) => e.type === "gate" && !e.pass);
  assert.deepEqual(rejected.map((e) => [e.service, e.version]), [["webhook-router", "2.2.0"]]);
  assert.deepEqual(r.decisions.map((d) => d.id), ["pickup-scheduler", "rule"]);
  await assert.rejects(r.decide("rule", "approve", " "), /name/);
  await r.decide("pickup-scheduler", "hold", "Test Owner"); await r.decide("rule", "approve", "Test Lead");
  await assert.rejects(r.decide("rule", "approve", "Again"), /no open decision/);
  const end = r.events.at(-1);
  assert.deepEqual([end.scanned, end.affected, end.exposed, end.repaired, end.queued, end.unknown], [12, 7, 4, 3, 3, 0]);
  const lock = async (s) => JSON.parse(await fs.readFile(path.join(workspace, "services", s, "package-lock.json"))).packages["node_modules/jsonata"].version;
  assert.equal(await lock("pickup-scheduler"), "2.2.2"); assert.equal(await lock("webhook-router"), "2.3.3");
  assert.equal(Object.keys(services).length, 12);
});
