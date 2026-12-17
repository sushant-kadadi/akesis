// A made-up freight company. The services are samples; the library versions they install are real.
const load = `const jsonata = require("jsonata");\n`;
const test = (body) => `const test = require("node:test");\nconst assert = require("node:assert/strict");\nconst { handle } = require("./index.js");\n${body}`;
const plain = (name) => ({
  index: `exports.handle = async (input) => ({ service: "${name}", ok: true, input });\n`,
  test: test(`test("answers", async () => assert.equal((await handle({})).ok, true));\n`),
  samples: [{ name: "health", request: {} }], attack: null,
});
// history: [version, date, how]. how = "agent" (trailers name the rule), "person" (no trailers)
const BAD = [["2.2.0", "2026-06-22", "person"], ["2.2.2", "2026-09-14", "agent"]];

export const services = {
  "webhook-router": { owner: "Integrations", tier: 1, exposure: "public", history: BAD,
    index: load + `// Customers write their own routing rules.\nexports.handle = async ({ rule, event }) => ({ route: await jsonata(rule).evaluate(event) });\n`,
    test: test(`test("routes by carrier", async () => assert.equal((await handle({ rule: "carrier", event: { carrier: "north" } })).route, "north"));\n`),
    samples: [{ name: "Route by carrier", request: { rule: "carrier", event: { carrier: "north" } } }, { name: "Route by weight", request: { rule: "weight > 30 ? 'freight' : 'parcel'", event: { weight: 44 } } }],
    attack: { rule: "{{attack}}", event: {} } },
  "pickup-scheduler": { owner: "Customer Operations", tier: 1, exposure: "public", history: BAD,
    index: load + `const WINDOW = "$fromMillis(at, '[Y0001]-[M01]-[D01] [H01]:[m01] [Z]', offset)";\n// Customers write the note template. The pickup time is formatted for the depot's time zone.\nexports.handle = async ({ note, pickup }) => ({\n  pickup: await jsonata(WINDOW).evaluate(pickup),\n  note: await jsonata(note).evaluate(pickup),\n});\n`,
    test: test(`test("formats an Oakland pickup", async () => assert.equal((await handle({ note: "depot", pickup: { at: 1797440400000, offset: "-0800", depot: "Oakland" } })).pickup, "2026-12-16 09:00 -08:00"));\n`),
    samples: [["Oakland pickup", "-0800", "Oakland"], ["Chennai pickup", "+0530", "Chennai"], ["St. John's pickup", "-0330", "St. John's"]].map(([name, offset, depot]) => ({ name, request: { note: "'Dock at ' & depot", pickup: { at: 1797440400000, offset, depot } } })),
    attack: { note: "{{attack}}", pickup: { at: 1797440400000, offset: "-0800", depot: "Oakland" } } },
  "report-builder": { owner: "Reporting", tier: 2, exposure: "customers", history: BAD,
    index: load + `// Customers define report columns as expressions.\nexports.handle = async ({ columns, rows }) => {\n  const out = [];\n  for (const row of rows) {\n    const line = {};\n    for (const c of columns) line[c.name] = await jsonata(c.formula).evaluate(row);\n    out.push(line);\n  }\n  return out;\n};\n`,
    test: test(`test("computes a column", async () => assert.deepEqual(await handle({ columns: [{ name: "total", formula: "qty * price" }], rows: [{ qty: 3, price: 5 }] }), [{ total: 15 }]));\n`),
    samples: [{ name: "Line totals", request: { columns: [{ name: "total", formula: "qty * price" }], rows: [{ qty: 3, price: 5 }, { qty: 7, price: 4 }] } }],
    attack: { columns: [{ name: "x", formula: "{{attack}}" }], rows: [{ qty: 3, price: 5 }] } },
  "label-printer": { owner: "Warehouse", tier: 2, exposure: "customers", history: [["2.2.0", "2026-06-22", "person"], ["2.2.2", "2026-09-21", "person"]],
    index: load + `// Customers can template the second line of a label.\nexports.handle = async ({ line, parcel }) => ({ barcode: parcel.id, line: String(await jsonata(line).evaluate(parcel)) });\n`,
    test: test(`test("prints a label", async () => assert.equal((await handle({ line: "city", parcel: { id: "P100", city: "Reno" } })).line, "Reno"));\n`),
    samples: [{ name: "City label", request: { line: "$uppercase(city)", parcel: { id: "P100", city: "Reno" } } }],
    attack: { line: "{{attack}}", parcel: { id: "P100", city: "Reno" } } },
  "alert-rules": { owner: "Observability", tier: 2, exposure: "customers", history: BAD,
    index: `const vm = require("node:vm");\nconst fs = require("node:fs");\nconst source = new vm.Script(fs.readFileSync(require.resolve("jsonata"), "utf8"));\n// Customer rules run in a separate context that can't turn text into code.\nexports.handle = async ({ rule, metrics }) => {\n  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });\n  vm.runInContext("var module = { exports: {} }, exports = module.exports;", context);\n  source.runInContext(context);\n  context.args = JSON.stringify({ rule, metrics });\n  const out = await vm.runInContext("(async () => { const a = JSON.parse(args); return JSON.stringify({ firing: await module.exports(a.rule).evaluate(a.metrics) }); })()", context, { timeout: 1000 });\n  return JSON.parse(out);\n};\n`,
    test: test(`test("fires on high latency", async () => assert.equal((await handle({ rule: "p95 > 400", metrics: { p95: 512 } })).firing, true));\n`),
    samples: [{ name: "Latency rule", request: { rule: "p95 > 400", metrics: { p95: 512 } } }],
    attack: { rule: "{{attack}}", metrics: { p95: 512 } } },
  "rate-engine": { owner: "Pricing", tier: 1, exposure: "internal", history: BAD,
    index: load + `const TOTAL = jsonata("$sum(parcels.(weight * rate))"); // written by us, never by customers\nexports.handle = async ({ parcels, reference }) => ({ reference, total: await TOTAL.evaluate({ parcels }) });\n`,
    test: test(`test("adds up parcels", async () => assert.equal((await handle({ reference: "Q1", parcels: [{ weight: 3, rate: 4 }] })).total, 12));\n`),
    samples: [{ name: "Two parcels", request: { reference: "Q1", parcels: [{ weight: 3, rate: 4 }, { weight: 5, rate: 6 }] } }],
    attack: { reference: "{{attack}}", parcels: [{ weight: "{{attack}}", rate: 4 }] } },
  "audit-export": { owner: "Compliance", tier: 3, exposure: "internal", history: BAD,
    index: `exports.handle = async ({ rows }) => rows.map((r) => [r.who, r.what].join(",")).join("\\n");\n`,
    test: test(`test("exports rows", async () => assert.equal(await handle({ rows: [{ who: "ana", what: "login" }] }), "ana,login"));\n`),
    samples: [{ name: "One row", request: { rows: [{ who: "ana", what: "login" }] } }],
    attack: { rows: [{ who: "{{attack}}", what: "login" }] } },
  "inventory-sync": { owner: "Warehouse", tier: 2, exposure: "internal", history: [...BAD, ["2.3.3", "2026-12-11", "person"]],
    index: load + `const COUNT = jsonata("$sum(items.count)");\nexports.handle = async (input) => ({ total: await COUNT.evaluate(input) });\n`,
    test: test(`test("counts", async () => assert.equal((await handle({ items: [{ count: 4 }, { count: 5 }] })).total, 9));\n`),
    samples: [{ name: "Count items", request: { items: [{ count: 4 }, { count: 5 }] } }], attack: { items: [{ count: "{{attack}}" }] } },
  "carrier-gateway": { owner: "Integrations", tier: 2, exposure: "internal", history: [["2.2.0", "2026-06-22", "person"]],
    index: load + `const CODE = jsonata("$uppercase(carrier)");\nexports.handle = async (input) => ({ code: await CODE.evaluate(input) });\n`,
    test: test(`test("codes", async () => assert.equal((await handle({ carrier: "north" })).code, "NORTH"));\n`),
    samples: [{ name: "Carrier code", request: { carrier: "north" } }], attack: { carrier: "{{attack}}" } },
  "customer-portal": { owner: "Web", tier: 1, exposure: "public", history: [], ...plain("customer-portal") },
  "billing": { owner: "Finance Systems", tier: 1, exposure: "internal", history: [], ...plain("billing") },
  "driver-api": { owner: "Mobile", tier: 1, exposure: "public", history: [], ...plain("driver-api") },
};

export const ruleV1 = { id: "security-fixes", version: 1, text: `# Agent rules for Northline Freight (sample company)

## security-fixes v1

When a scanner reports a vulnerable library:

1. Choose the newest version in the same minor line that the scanner reports as clean.
2. Run the service's tests.
3. If they pass, merge.
` };
export const ruleV2 = { id: "security-fixes", version: 2, text: `# Agent rules for Northline Freight (sample company)

## security-fixes v2

When a scanner reports a vulnerable library:

1. Never choose a version listed in recalls.json.
2. Choose the newest stable version that the scanner reports as clean, in the same major line.
3. Run the known attack checks for the advisory. A clean scan is not enough.
4. Compare the service's behavior before and after. If it changes, the owner decides.
5. Merge only when every check passes. Record the rule version in the commit.
` };
