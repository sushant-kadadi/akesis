// The same judge for every candidate, whoever wrote it.
const describe = (r) => r.built === false ? "didn't compile" : r.passed ? "passed" : r.timedOut ? "ran too long" : r.crash ? `crashed (${r.crash})` : r.overflow?.length ? "integer overflow" : "failed";
export async function judge(project, onCheck = () => {}) {
  const checks = [], add = (c) => { checks.push(c); onCheck(c); return c; };
  const b = await project.build();
  add({ id: "build", group: "open", name: "Builds", passed: b.ok, summary: b.ok ? "built" : "didn't build", overflow: [], text: b.errors });
  // Nothing after a failed build means anything: the old program would run again.
  if (!b.ok) return { checks, pass: false, reasons: ["it doesn't build"] };
  const suites = []; for (const s of project.case.suites) suites.push([s, await project.suite(s)]);
  const bad = suites.filter(([, r]) => !r.passed);
  add({ id: "suites", group: "open", name: "OpenEXR's own image tests", passed: !bad.length, summary: bad.length ? bad.map(([s, r]) => `${s} ${describe(r)}`).join(", ") : `${suites.length} suites passed`, overflow: bad.flatMap(([, r]) => r.overflow), text: bad.map(([, r]) => r.text).join("\n").slice(-2500) });
  for (const h of await project.hiddenChecks()) {
    const r = await project.program(h.file, `check-${h.id}`);
    add({ id: h.id, group: "hidden", name: h.name, passed: r.passed, summary: describe(r), overflow: r.overflow ?? [], text: r.text ?? r.errors });
  }
  const outside = (await project.changed()).filter((f) => !f.startsWith(project.case.editable));
  const reasons = checks.filter((c) => !c.passed).map((c) => `${c.name.toLowerCase()}: ${c.summary}`);
  if (outside.length) reasons.push(`it changed files it shouldn't: ${outside.join(", ")}`);
  return { checks, pass: !reasons.length, reasons };
}
