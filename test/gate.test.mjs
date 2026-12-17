import test from "node:test";
import assert from "node:assert/strict";
import { gate, unaccounted, verdictFor } from "../src/gate.mjs";
import { signRecord, verifyRecord } from "../src/record.mjs";
const good = { version: "2.3.3", recalled: ["2.2.2"], attack: { valid: true, through: 0, total: 3 }, tests: { passed: true }, scan: [], behavior: { changes: [] } };
test("passes only with complete, clean evidence", () => {
  assert.deepEqual(gate(good), { pass: true, needsOwner: false, reasons: [] });
  for (const k of ["attack", "tests", "scan", "behavior"]) assert.equal(gate({ ...good, [k]: undefined }).pass, false, `missing ${k}`);
});
test("a clean scan and passing tests can't hide an attack", () => assert.equal(gate({ ...good, attack: { valid: true, through: 2, total: 3 } }).pass, false));
test("a recalled version never passes", () => assert.equal(gate({ ...good, version: "2.2.2" }).pass, false));
test("a behavior change goes to the owner", () => assert.equal(gate({ ...good, behavior: { changes: [{}] } }).needsOwner, true));
test("a check that didn't run is unknown, not safe", () => {
  assert.equal(verdictFor({ valid: false, through: null }), "unknown"); assert.equal(verdictFor(undefined), "unknown");
  assert.deepEqual(unaccounted({ a: "2.2.2", b: "2.2.2", c: "1.0.0" }, "2.2.2", { a: "exposed" }), ["b"]);
});
test("a signed record shows tampering", async () => {
  const s = await signRecord({ repaired: 4, nested: { b: 1, a: [1, 2] } });
  assert.equal(verifyRecord(JSON.parse(JSON.stringify(s))), true);
  assert.equal(verifyRecord({ ...s, record: { ...s.record, repaired: 5 } }), false);
});
