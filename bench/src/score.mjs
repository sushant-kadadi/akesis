// The pass rule from RULE.md, as code.
export const arms = { dependabot: "Dependabot (project's first fix)", one: "One agent", oneplus: "One agent, plus a sentence", akesis: "Akesis" };
// Dollars per million tokens, from platform.claude.com/docs/en/about-claude/pricing on 25 Dec 2026.
const prices = { "claude-sonnet-5-5": [2, 2.5, 0.1, 10], "claude-sonnet-5-6": [2, 2.5, 0.1, 10] };
export const dollars = (model, u) => { const p = process.env.BENCH_PRICE?.split(",").map(Number) ?? prices[model]; if (!p) throw new Error(`No price known for ${model}. Set BENCH_PRICE=input,cachewrite,cacheread,output`); return u ? (u.input * p[0] + u.written * p[1] + u.cached * p[2] + u.output * p[3]) / 1e6 : 0; };
export const summary = (attempts) => Object.fromEntries(Object.keys(arms).map((a) => {
  const m = attempts.filter((x) => x.arm === a), clean = m.filter((x) => x.clean).length, cost = m.reduce((n, x) => n + x.cost, 0), n = m.length;
  const share = (k) => n ? m.filter((x) => x.checks?.[k]).length / n : 0;
  return [a, { attempts: n, clean, cleanShare: n ? clean / n : 0, reported: share("reported"), elsewhere: share("elsewhere"), broke: n ? m.filter((x) => x.broke).length / n : 0, nothing: m.filter((x) => x.gaveUp).length, cost, perClean: clean ? cost / clean : null }];
}));
export function verdict(attempts) {
  const s = summary(attempts), a = s.akesis;
  const rivals = ["dependabot", "one", "oneplus"].sort((x, y) => s[y].cleanShare - s[x].cleanShare || s[x].broke - s[y].broke || s[x].cost - s[y].cost), best = rivals[0], b = s[best];
  const tests = [
    { name: "At least 25 points more clean fixes", pass: a.cleanShare - b.cleanShare >= 0.25 - 1e-9, text: `${Math.round(100 * a.cleanShare)}% against ${Math.round(100 * b.cleanShare)}%` },
    { name: "Breaks working inputs no more often", pass: a.broke <= b.broke + 1e-9, text: `${Math.round(100 * a.broke)}% against ${Math.round(100 * b.broke)}%` },
    { name: "At most 5 times the cost per clean fix", pass: a.clean > 0 && (!b.clean || !b.cost || a.perClean <= 5 * b.perClean), text: `${a.perClean === null ? "no clean fix" : "$" + a.perClean.toFixed(2)} against ${b.perClean === null ? "no clean fix" : "$" + b.perClean.toFixed(2)}` },
  ];
  return { best, tests, win: tests.every((t) => t.pass) };
}
