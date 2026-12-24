"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { tally, score, report } = require("../studies/flat-outcomes/score.js");
const counts = require("../studies/flat-outcomes/counts.json");

test("the published fractions can be recomputed from the archived counts", () => {
  const [one, five] = report(counts);
  assert.equal(one.all_observed_accuracy, 18740 / 28784);
  assert.equal(one.moving_only_accuracy, 9544 / 19550);
  assert.equal(one.missing, 889);
  assert.equal(one.gap_pp.toFixed(2), "16.29");
  assert.equal(five.all_observed_accuracy, 13877 / 25999);
  assert.equal(five.moving_only_accuracy, 11485 / 23166);
  assert.equal(five.missing, 2004);
  assert.equal(five.gap_pp.toFixed(2), "3.80");
  assert.equal(counts.reduce((n, r) => n + r.observed, 0), 54783);
});

test("missing, unchanged and falling are three different outcomes", () => {
  const rows = [
    {forecast: "up", outcome: "up"},
    {forecast: "not_up", outcome: "down"},
    {forecast: "up", outcome: "down"},
    {forecast: "not_up", outcome: "flat"},
    {forecast: "up", outcome: "flat"},
    {forecast: "up", outcome: null}
  ];
  const totals = tally(5, rows);
  assert.deepEqual(totals, { horizon_minutes: 5, issued: 6, observed: 5, unchanged: 2,
    correct_moving: 2, correct_unchanged: 1 });
  assert.equal(score(totals).coverage, 5 / 6);
  assert.equal(score(totals).all_observed_accuracy, 3 / 5);
  assert.equal(score(totals).moving_only_accuracy, 2 / 3);
  assert.ok(score(totals).gap_pp < 0);
  assert.deepEqual(tally(5, rows.slice().reverse()), totals);
});

test("with no flats both questions give the same score", () => {
  const result = score(tally(1, [{forecast: "not_up", outcome: "down"}]));
  assert.equal(result.gap_pp, 0);
  assert.equal(result.moving_only_accuracy, 1);
});

test("a zero denominator has no score", () => {
  const empty = score(tally(1, []));
  assert.equal(empty.coverage, null);
  assert.equal(empty.gap_pp, null);
  const missing = score(tally(1, [{forecast: "up", outcome: null}]));
  assert.equal(missing.coverage, 0);
  assert.equal(missing.all_observed_accuracy, null);
  const flat = score(tally(1, [{forecast: "up", outcome: "flat"}]));
  assert.equal(flat.all_observed_accuracy, 0);
  assert.equal(flat.moving_only_accuracy, null);
  assert.equal(flat.gap_pp, null);
});

test("invalid labels, ambiguous horizons and impossible counts fail explicitly", () => {
  assert.throws(() => tally(1, [{forecast: "up"}]), /outcome/);
  assert.throws(() => tally(1, [{forecast: "maybe", outcome: null}]), /forecast/);
  assert.throws(() => tally(0, []), /Horizon/);
  assert.throws(() => report([]), /at least one/);
  assert.throws(() => report([counts[0], counts[0]]), /Duplicate/);
  for (const patch of [{issued: 0}, {unchanged: 80000}, {correct_moving: 25000},
                       {correct_unchanged: 10000}, {observed: 1.5}, {issued: -1},
                       {correct_moving: 2 ** 53}, {correct_unchanged: "5"}]) {
    assert.throws(() => score({...counts[0], ...patch}), RangeError);
  }
});
