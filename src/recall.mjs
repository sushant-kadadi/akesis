import fs from "node:fs/promises";
import path from "node:path";
import { createGateway } from "./gateway.mjs";
import { gate, verdictFor, unaccounted } from "./gate.mjs";
import { attackChecks, checksSource, releases, advisories } from "./sources.mjs";
import { runAttacks } from "./checks.mjs";
import { signRecord } from "./record.mjs";
import { gitEnv } from "./org.mjs";
import { must, cleanEnv } from "./util.mjs";

export const sampleRecall = {
  id: "R-2026-001", library: "jsonata", version: "2.2.2", previous: "2.2.0",
  title: "jsonata 2.2.2 is unsafe",
  reason: "Approved in September as the fix for CVE-2026-77414. It stops that attack, but two others now run code.",
  source: "https://github.com/jsonata-js/jsonata/issues/859",
};
const MAX_ATTEMPTS = 4;

export async function startRecall({ workspace, runDir, brain, recall = sampleRecall, onEvent = () => {} }) {
  await fs.rm(runDir, { recursive: true, force: true });
  await fs.mkdir(runDir, { recursive: true });
  const events = [], began = Date.now();
  const emit = (e) => { const full = { n: events.length, t: Date.now() - began, ...e }; events.push(full); onEvent(full); return full; };
  const catalog = JSON.parse(await fs.readFile(path.join(workspace, "catalog.json"), "utf8"));
  const checks = await attackChecks();
  const gw = createGateway({ workspace, runDir, checks, recall, emit });
  const state = (service, status, note) => emit({ type: "service", service, status, note });
  let job = 0;
  const ask = async (agent, task, service) => {
    const id = `${agent}-${++job}`, meta = { job: id, service };
    emit({ type: "start", agent, ...meta });
    const result = await brain.think(agent, task, { allowed: await gw.allowed(agent), call: (tool, args) => gw.call(agent, tool, args, meta), say: (text) => emit({ type: "say", agent, text, ...meta }) });
    emit({ type: "finish", agent, result, ...meta });
    return result;
  };

  emit({ type: "open", recall, brain: brain.info, startedAt: new Date().toISOString(), checks: { source: checksSource, names: checks.map((c) => c.name) }, catalog });

  // 1. Trace. The platform reads the lockfiles itself too, so a forgetful agent can't hide a service.
  emit({ type: "phase", name: "trace", title: "Find who took it" });
  const traced = await ask("tracer", { recall });
  const installed = {};
  for (const s of Object.keys(catalog)) installed[s] = JSON.parse(await fs.readFile(path.join(workspace, "services", s, "package-lock.json"), "utf8").catch(() => "{}")).packages?.[`node_modules/${recall.library}`]?.version ?? null;
  const affected = Object.keys(installed).filter((s) => installed[s] === recall.version);
  const missed = affected.filter((s) => !traced.affected.includes(s));
  if (missed.length) emit({ type: "correction", text: `The tracer missed ${missed.join(", ")}. The lockfiles show it, so it was added.` });
  for (const s of Object.keys(catalog)) state(s, affected.includes(s) ? "affected" : traced.movedOn?.includes(s) ? "moved on" : installed[s] ? "watch" : "clear", installed[s]);

  // 2. Challenge every affected service at once.
  emit({ type: "phase", name: "check", title: "Attack each one" });
  const verdicts = {}, findings = {};
  await Promise.all(affected.map(async (s) => {
    state(s, "checking");
    const said = await ask("challenger", { recall, service: s, target: "current" }, s);
    const fact = (verdicts[s] = verdictFor(gw.evidence[s]?.current));
    if ((said.finding === "exposed") !== (fact === "exposed")) emit({ type: "correction", service: s, text: `The agent said "${said.finding}", but the checks say "${fact}". The checks win.` });
    findings[s] = fact === "not exposed" ? (["contained", "unreachable", "unused"].includes(said.finding) ? said.finding : "not exposed") : fact;
    state(s, findings[s], said.explanation);
  }));
  const exposed = affected.filter((s) => verdicts[s] === "exposed").sort((a, b) => catalog[a].tier - catalog[b].tier || (catalog[b].exposure === "public") - (catalog[a].exposure === "public") || Object.keys(catalog).indexOf(a) - Object.keys(catalog).indexOf(b));

  // 3. Repair one service first, share what failed, then do the rest together.
  emit({ type: "phase", name: "repair", title: "Repair, then attack the repair" });
  const outcome = {};
  const repair = async (s) => {
    const rejected = [];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      state(s, "repairing");
      await ask("fixer", { recall, service: s, rejected, attempt }, s);
      const r = gw.evidence[s]?.repair ?? {};
      if (!r.version) { emit({ type: "correction", service: s, text: "The fixer didn't change anything. Trying again." }); continue; }
      state(s, "checking repair", r.version);
      await ask("challenger", { recall, service: s, target: "repair", version: r.version }, s);
      const g = gate({ ...gw.evidence[s].repair, recalled: [recall.version] });
      emit({ type: "gate", service: s, version: r.version, attempt, ...g });
      if (g.pass) { outcome[s] = { version: r.version, attempt, needsOwner: g.needsOwner }; state(s, g.needsOwner ? "needs decision" : "ready", r.version); return; }
      rejected.push(r.version);
      state(s, "rejected", r.version);
      if (!gw.notes.some((t) => t.includes(r.version))) await ask("coordinator", { step: "share", lesson: `Don't use ${recall.library} ${r.version}: ${g.reasons.join(" and ")}.` }, s);
    }
    state(s, "stuck"); emit({ type: "correction", service: s, text: `No safe repair after ${MAX_ATTEMPTS} tries. A person needs to take over.` });
  };
  if (exposed.length) { await repair(exposed[0]); await Promise.all(exposed.slice(1).map(repair)); }

  // 4. Change the rule that let it through, and test the new rule on the original decision.
  emit({ type: "phase", name: "learn", title: "Fix the rule that approved it" });
  await ask("coordinator", { step: "rule", recall, currentRule: await fs.readFile(path.join(workspace, "standards", "AGENTS.md"), "utf8") });
  const then = (await releases(recall.library)).value.filter((r) => r.date <= "2026-09-14" && r.version.startsWith("2.2.")).at(-1).version;
  const scanThen = (await advisories(recall.library, then)).value.length;
  const first = exposed[0] ?? affected[0];
  const attackThen = first ? await runAttacks(path.join(workspace, "services", first), checks) : null;
  emit({ type: "replay", version: then, oldRule: scanThen === 0 ? "merge" : "stop", newRule: attackThen?.through > 0 ? "stop" : "merge", through: attackThen?.through, total: attackThen?.total });

  const decisions = [...Object.entries(outcome).filter(([, o]) => o.needsOwner).map(([s, o]) => ({ id: s, kind: "behavior", service: s, owner: catalog[s].owner, version: o.version, changes: gw.evidence[s].repair.behavior.changes })), { id: "rule", kind: "rule", owner: "Platform Engineering" }];
  emit({ type: "waiting", decisions, ready: Object.entries(outcome).filter(([, o]) => !o.needsOwner).map(([s]) => s), unknown: unaccounted(installed, recall.version, verdicts) });

  const answers = {};
  return {
    events, decisions, outcome,
    // Only a person's answer gets here. There is no tool an agent could use to reach it.
    async decide(id, choice, by) {
      const d = decisions.find((x) => x.id === id);
      if (!d || answers[id]) throw new Error("There's no open decision with that name.");
      if (!["approve", "hold"].includes(choice) || !by?.trim()) throw new Error("A decision needs approve or hold, and a name.");
      answers[id] = { choice, by: by.trim().slice(0, 80) };
      emit({ type: "decision", id, ...answers[id] });
      if (Object.keys(answers).length === decisions.length) await finish();
    },
  };

  async function finish() {
    emit({ type: "phase", name: "release", title: "Release and recheck" });
    const std = path.join(workspace, "standards");
    if (answers.rule.choice === "approve") {
      const proposed = events.findLast((e) => e.tool === "rules.propose" && e.data).data.after;
      await fs.writeFile(path.join(std, "AGENTS.md"), proposed);
      await fs.writeFile(path.join(std, "recalls.json"), JSON.stringify([{ id: recall.id, library: recall.library, version: recall.version }], null, 2) + "\n");
      await must("git", ["add", "-A"], { cwd: std, env: gitEnv() });
      await must("git", ["commit", "-q", "-m", `Agent rules: security-fixes v2\n\nRecall: ${recall.id}\nApproved-by: ${answers.rule.by}`], { cwd: std, env: gitEnv() });
      emit({ type: "rule", text: "security-fixes v2 is live" });
    }
    const repaired = [];
    for (const [s, o] of Object.entries(outcome)) {
      if (o.needsOwner && answers[s].choice !== "approve") { state(s, "held", o.version); continue; }
      const dir = path.join(workspace, "services", s), wt = path.join(runDir, "repairs", s);
      const head = await must("git", ["rev-parse", "HEAD"], { cwd: wt, env: gitEnv() });
      if (head !== gw.evidence[s].repair.commit) throw new Error(`${s} changed after it was checked. Not releasing it.`);
      await must("git", ["merge", "-q", "--ff-only", head], { cwd: dir, env: gitEnv() });
      await must("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: dir, env: cleanEnv() });
      await must("git", ["tag", "v1.4.1"], { cwd: dir, env: gitEnv() });
      const after = await runAttacks(dir, checks); // recheck what was released, not the branch
      if (!after.valid || after.through) throw new Error(`${s} failed its check after release.`);
      repaired.push(s); state(s, "repaired", o.version);
    }
    const record = {
      type: "akesis/recall-record/v1", recall, brain: brain.info, checks: checksSource, closedAt: new Date().toISOString(),
      services: affected.map((s) => ({ service: s, owner: catalog[s].owner, before: { version: recall.version, attacksThrough: gw.evidence[s].current?.through ?? null, finding: findings[s] },
        after: repaired.includes(s) ? { version: outcome[s].version, commit: gw.evidence[s].repair.commit, attacksThrough: gw.evidence[s].repair.attack.through, testsPassed: gw.evidence[s].repair.tests.passed, behaviorChanges: gw.evidence[s].repair.behavior.changes } : null,
        approvedBy: outcome[s]?.needsOwner ? answers[s] : repaired.includes(s) ? "policy: no behavior change" : null })),
      rejected: events.filter((e) => e.type === "gate" && !e.pass).map(({ service, version, reasons }) => ({ service, version, reasons })),
      rule: answers.rule, unknown: unaccounted(installed, recall.version, verdicts),
    };
    const signed = await signRecord(record);
    await fs.writeFile(path.join(runDir, "record.json"), JSON.stringify(signed, null, 2));
    emit({ type: "closed", scanned: Object.keys(catalog).length, affected: affected.length, exposed: exposed.length, repaired: repaired.length, queued: affected.filter((s) => verdicts[s] === "not exposed").length, unknown: record.unknown.length, record: signed, usage: brain.usage });
    await fs.writeFile(path.join(runDir, "events.json"), JSON.stringify(events));
  }
}
