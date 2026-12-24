"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const { audit, auditCsv, parseCsv, InputError } = require("..");

const example = readFileSync(path.join(__dirname, "../examples/demo.csv"), "utf8");
const header = example.split(/\r?\n/)[0];
const base = {
  series: "ALPHA",
  known_at: "2024-02-29T09:00:00Z",
  issued_at: "2024-02-29T09:00:00Z",
  target_at: "2024-02-29T10:00:00Z",
  observed_at: "2024-02-29T10:00:00Z",
  prediction: 8,
  actual: 10
};
const row = extra => ({ ...base, ...extra });
const single = extra => audit([row(extra)]).rows[0];
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + " ≠ " + y);
const fails = (fn, code) => assert.throws(fn, e => e instanceof InputError && e.code === code);

test("reference sample excludes invalid and open forecasts before scoring", () => {
  const r = auditCsv(example);
  assert.deepEqual(r.counts, { total: 12, scored: 7, rejected: 4, pending: 1 });
  assert.deepEqual(r.issueCounts, { LATE_INPUT: 1, DUPLICATE: 2, EARLY_OUTCOME: 1 });
  close(r.metrics.mae, 2.2 / 7);
  close(r.metrics.rmse, Math.sqrt(0.92 / 7));
  close(r.metrics.bias, 0.4 / 7);
  close(r.metrics.skill, 1 / 3);
  close(r.metrics.baselineMae, 3.3 / 7);
});

test("MAE, RMSE, signed bias and negative skill share the exact same sample", () => {
  const records = [row({baseline: 9}), row({series: "BETA", prediction: 14, baseline: 11})];
  const result = audit(records);
  assert.equal(result.metrics.mae, 3);
  assert.equal(result.metrics.bias, 1);
  assert.equal(result.metrics.skill, -2);
  close(result.metrics.rmse, Math.sqrt(10));
});

test("an empty score cannot be confused with perfect predictions", () => {
  assert.equal(audit([row({ actual: "", observed_at: "" })]).metrics, null);
  assert.equal(audit([row({ issued_at: base.target_at })]).metrics, null);
  assert.equal(audit([row({ prediction: 10 })]).metrics.mae, 0);
});

test("a missing or perfect reference has no relative skill", () => {
  assert.equal(audit([base]).metrics.baselineMae, null);
  assert.equal(audit([base]).metrics.skill, null);
  assert.equal(audit([row({ baseline: 10 })]).metrics.baselineMae, 0);
  assert.equal(audit([row({ baseline: 10 })]).metrics.skill, null);
});

test("incomplete reference columns cannot silently change the comparison sample", () => {
  const r = audit([base, row({series: "BETA", baseline: 11})]);
  assert.deepEqual(r.rows[0].issues, ["BAD_BASELINE"]);
  assert.equal(r.counts.scored, 1);
});

test("boundaries allow known = issue and target = observed, but not issue = target", () => {
  assert.equal(single({}).status, "scored");
  assert.ok(single({ issued_at: base.target_at }).issues.includes("NON_FUTURE_TARGET"));
  assert.ok(single({ issued_at: "2024-02-29T11:00:00Z" }).issues.includes("NON_FUTURE_TARGET"));
});

test("a single millisecond is enough to reject a late input or early label", () => {
  assert.deepEqual(single({ known_at: "2024-02-29T09:00:00.001Z" }).issues, ["LATE_INPUT"]);
  assert.deepEqual(single({ observed_at: "2024-02-29T09:59:59.999Z" }).issues, ["EARLY_OUTCOME"]);
});

test("offsets are compared as instants, including across midnight", () => {
  assert.equal(single({ known_at: "2024-02-28T23:00:00-10:00" }).status, "scored");
  assert.equal(single({ known_at: "2024-02-29T23:00:00+14:00" }).status, "scored");
  assert.equal(single({ known_at: "2024-02-29T11:30:00+02:30" }).status, "scored");
});

test("invalid dates, offsets, local times and excess precision are refused", () => {
  for (const value of ["2023-02-29T00:00:00Z", "2024-04-31T00:00:00Z", "2024-01-01T00:00:00",
    "2024-02-29T24:00:00Z", "2024-02-29T09:00:00-00:00", "2024-02-29T10:00:00+14:01",
    "2024-02-29T09:00:00.0003Z", "2024-02-29T08:61:00Z", "not a date", 0, null]) {
    assert.deepEqual(single({ known_at: value }).issues, ["BAD_KNOWN_AT"]);
  }
});

test("every conflicting copy is rejected regardless of ordering, offset or validity", () => {
  const copies = [base, row({ issued_at: "2024-02-29T12:00:00+03:00", prediction: 10 }),
    row({ series: " ALPHA ", prediction: "?" })];
  for (const list of [copies, copies.slice().reverse()]) {
    const r = audit(list);
    assert.equal(r.counts.rejected, 3);
    assert.equal(r.issueCounts.DUPLICATE, 3);
    assert.equal(r.metrics, null);
  }
});

test("separate series and horizons do not collide", () => {
  const r = audit([base, row({ series: "BETA" }), row({ target_at: "2024-02-29T09:30:00Z" })]);
  assert.equal(r.counts.scored, 3);
});

test("the two outcome fields must be absent together", () => {
  assert.equal(single({ actual: null, observed_at: "" }).status, "pending");
  assert.deepEqual(single({ actual: "" }).issues, ["INCOMPLETE_OUTCOME"]);
  assert.deepEqual(single({ observed_at: null, actual: 0 }).issues, ["INCOMPLETE_OUTCOME"]);
  assert.deepEqual(single({ observed_at: "x" }).issues, ["BAD_OBSERVED_AT"]);
});

test("empty or unsafe series labels fail validation", () => {
  for (const series of ["", "  ", null, "A\nB"]) assert.ok(single({ series }).issues.includes("BAD_SERIES"));
});

test("blank, non-finite, underflowing and implicit numeric conversions are rejected", () => {
  for (const prediction of ["", " ", false, [], "0x10", "Infinity", NaN, 1e101, "1e-500", "8%"]) {
    assert.deepEqual(single({ prediction }).issues, ["BAD_PREDICTION"]);
  }
  assert.equal(single({ prediction: "-2.2e-3", actual: "0" }).absError, 0.0022);
  assert.equal(audit([row({prediction: 1e-200, actual: 0})]).metrics.rmse, 1e-200);
});

test("input objects remain unchanged and extra application data stays out of reports", () => {
  const frozen = Object.freeze(row({ note: "private-annotation" }));
  const output = audit(Object.freeze([frozen]));
  assert.ok(!JSON.stringify(output).includes("private-annotation"));
  assert.equal(frozen.series, "ALPHA");
});

test("BOM, blank lines, CRLF, quoted commas and escaped quotes", () => {
  const csv = "\uFEFF" + header + "\r\n\r\n" + example.split(/\r?\n/)[1].replace("ALPHA", '"A, ""B"""');
  assert.equal(auditCsv(csv).rows[0].series, 'A, "B"');
  assert.deepEqual(auditCsv("\n" + example.replaceAll(",", ";")).counts, auditCsv(example).counts);
});

test("quoted newlines never move data into another record", () => {
  const parsed = parseCsv(example.replace("ALPHA", '"A\nB"'));
  assert.equal(parsed.length, 12);
  assert.equal(parsed[0].series, "A\nB");
  assert.equal(audit(parsed).rows[0].status, "rejected");
});

test("CSV accepts reordered columns and an absent baseline", () => {
  const keys = Object.keys(base).reverse();
  const csv = keys.join(",") + "\n" + keys.map(k => base[k]).join(",");
  assert.deepEqual(auditCsv(csv), audit([base]));
});

test("malformed CSV fails as a whole", () => {
  fails(() => auditCsv(""), "EMPTY_FILE");
  fails(() => auditCsv(header), "NO_RECORDS");
  fails(() => auditCsv(example.replace("actual", "series")), "BAD_HEADER");
  fails(() => auditCsv(example.replace("baseline", "other")), "BAD_HEADER");
  fails(() => auditCsv(header + "\nA,1"), "WRONG_WIDTH");
  fails(() => auditCsv(example.replace("ALPHA", '"oops')), "BAD_QUOTES");
  fails(() => auditCsv(example.replace("ALPHA", '"A"x')), "BAD_QUOTES");
  fails(() => auditCsv(example.replace("ALPHA", 'A"B')), "BAD_QUOTES");
  fails(() => auditCsv(null), "EXPECTED_TEXT");
  fails(() => audit([null]), "BAD_RECORD");
  fails(() => audit([]), "NO_RECORDS");
});

test("many shuffled forecasts keep the same partition and aggregate scores", () => {
  const records = Array.from({length: 1000}, (_, i) => row({
    series: "s" + i, prediction: i % 19, actual: i % 23,
    known_at: i % 7 ? base.known_at : base.target_at
  }));
  const forward = audit(records);
  const backward = audit(records.reverse());
  assert.deepEqual(forward.counts, backward.counts);
  assert.equal(forward.counts.rejected, 143);
  assert.equal(forward.metrics.mae, backward.metrics.mae);
  close(forward.metrics.rmse, backward.metrics.rmse);
});

function run(args, input) {
  return spawnSync(process.execPath, [path.join(__dirname, "../cli.js"), ...args], {input, encoding: "utf8"});
}
test("CLI JSON over stdin and strict exit codes", () => {
  const r = run(["-", "--strict", "--json"], example);
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout), auditCsv(example));
  assert.equal(run(["-", "--strict"], example.split(/\r?\n/).slice(0, 2).join("\n")).status, 0);
  assert.equal(run(["-"], example).status, 0);
  assert.equal(run(["-"], "bad input").status, 2);
  assert.equal(run(["-"], Buffer.from([255, 255])).status, 2);
  assert.equal(run(["--nonsense"]).status, 2);
});
