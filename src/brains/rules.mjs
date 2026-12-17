// Scripted agents. They use the same tools, permissions and evidence as the AI agents, but no model.
import { ruleV2 } from "../../sample/services.mjs";
const major = (v) => v.split(".")[0];

export const info = { kind: "scripted", label: "Scripted agents, no AI model" };
export async function think(agent, task, { call, say }) { return brains[agent](task, call, say); }

const brains = {
  async tracer({ recall }, call, say) {
    say(`Looking for ${recall.library} ${recall.version} two ways: what's installed, and what the history says.`);
    const [installed, history] = await Promise.all([call("versions.scan", { library: recall.library }), call("history.search", { library: recall.library, version: recall.version })]);
    await call("catalog.read");
    const affected = Object.keys(installed).filter((s) => installed[s] === recall.version);
    const movedOn = history.filter((h) => installed[h.service] !== recall.version).map((h) => h.service);
    const byHand = history.filter((h) => !h.rule && affected.includes(h.service)).map((h) => h.service);
    const older = Object.keys(installed).filter((s) => installed[s] && installed[s] !== recall.version && !movedOn.includes(s));
    say(`${affected.length} services have it today. ${movedOn.join(", ") || "None"} had it and moved on.${byHand.length ? ` ${byHand.join(", ")} was updated by hand, so searching by agent rule alone would have missed it.` : ""}`);
    if (older.length) say(`Not part of this recall, but worth a ticket: ${older.map((s) => `${s} is still on ${installed[s]}`).join(", ")}.`);
    return { affected, movedOn, alsoNoticed: older };
  },
  async challenger({ recall, service, target, version }, call, say) {
    const attack = await call("attack.run", { service, target });
    if (target === "repair") {
      if (attack.through) { const names = attack.results.filter((r) => r.through).map((r) => r.name.toLowerCase()); say(`Rejected. The ${names.join(" and the ")} still gets through on ${version}.`); return { finding: "broken", explanation: `${attack.through} of ${attack.total} attacks got through.` }; }
      const b = await call("behavior.compare", { service });
      say(b.changes.length ? `All attacks are blocked, but ${b.changes[0].sample} now gives a different answer. The tests don't cover it.` : "All attacks are blocked, and the answers match.");
      return { finding: "holds", explanation: b.changes.length ? "Safe, with a behavior change" : "Safe, same behavior" };
    }
    const code = await call("service.read", { service, library: recall.library });
    if (attack.through) { say(`Exposed. ${attack.through} of ${attack.total} attacks run code through this service.`); return { finding: "exposed", explanation: "Outside input reaches the library." }; }
    const [finding, explanation] = !code.loads ? ["unused", "Installed but never loaded. Remove it."] : code.separateContext ? ["contained", "Outside input reaches the library, but it runs where text can't become code."] : ["unreachable", "The library only runs expressions written in this service."];
    say(`Not exposed. ${explanation}`);
    return { finding, explanation };
  },
  async fixer({ recall, service, rejected }, call, say) {
    const notes = await call("notes.read");
    const releases = await call("versions.list", { library: recall.library });
    const bad = new Set([recall.version, ...rejected, ...notes.flatMap((t) => t.match(/\d+\.\d+\.\d+/g) ?? [])]);
    const rollback = !bad.has(recall.previous);
    const version = rollback ? recall.previous : releases.filter((r) => major(r.version) === major(recall.version) && !bad.has(r.version)).at(-1).version;
    say(rollback ? `The quickest repair is to go back to ${version}, the version before the recall.` : `${[...bad].filter((v) => v !== recall.version).join(", ")} was rejected, so I'm moving forward to ${version}.`);
    await call("scan.check", { library: recall.library, version });
    await call("branch.change", { service, library: recall.library, version });
    await call("tests.run", { service });
    return { version, explanation: rollback ? "Roll back" : "Move to the newest release" };
  },
  async coordinator({ step, lesson }, call, say) {
    if (step === "share") { say("Sharing this so no other fixer repeats it."); await call("notes.add", { text: lesson }); return { done: true }; }
    say("The September rule said a clean scan and passing tests were enough. That's how this version got approved, so I'm proposing a new rule.");
    await call("rules.propose", { text: ruleV2.text });
    return { done: true };
  },
};
