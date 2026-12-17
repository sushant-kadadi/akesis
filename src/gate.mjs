// Plain code decides. Agents only supply the evidence this reads.
export function gate({ attack, tests, scan, behavior, version, recalled = [] }) {
  const reasons = [];
  if (recalled.includes(version)) reasons.push(`${version} is on the recall list`);
  if (!attack?.valid) reasons.push("the attack checks didn't run properly");
  else if (attack.through > 0) reasons.push(`${attack.through} of ${attack.total} attacks still get through`);
  if (!scan) reasons.push("no scan result"); else if (scan.length) reasons.push(`the scanner reports ${scan.length} known ${scan.length === 1 ? "problem" : "problems"}`);
  if (!tests) reasons.push("no test result"); else if (!tests.passed) reasons.push("the service's tests fail");
  if (!behavior && !reasons.length) reasons.push("behavior wasn't compared");
  return { pass: reasons.length === 0, needsOwner: reasons.length === 0 && behavior.changes.length > 0, reasons };
}
export const verdictFor = (attack) => (!attack?.valid ? "unknown" : attack.through > 0 ? "exposed" : "not exposed");
// Every service that has the recalled version must end with a real verdict.
export const unaccounted = (installed, recalled, verdicts) => Object.entries(installed).filter(([s, v]) => v === recalled && (!verdicts[s] || verdicts[s] === "unknown")).map(([s]) => s);
