"use strict";

// Score already classified predictions. A missing outcome and a recorded flat
// price mean different things. Represent them as null and "flat", respectively.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const fields = ["horizon_minutes", "issued", "observed", "unchanged", "correct_moving", "correct_unchanged"];

function checkCounts(row) {
  if (row === null || typeof row !== "object" || Array.isArray(row))
    throw new TypeError("Expected an object with aggregate counts");
  for (const key of fields) {
    if (!Number.isSafeInteger(row[key]) || row[key] < 0) throw new RangeError("Invalid " + key);
  }
  if (row.horizon_minutes < 1) throw new RangeError("Horizon must be positive");
  if (row.observed > row.issued || row.unchanged > row.observed ||
      row.correct_moving > row.observed - row.unchanged || row.correct_unchanged > row.unchanged)
    throw new RangeError("Inconsistent counts");
}

function tally(horizonMinutes, rows) {
  const totals = {
    horizon_minutes: horizonMinutes, issued: 0, observed: 0,
    unchanged: 0, correct_moving: 0, correct_unchanged: 0
  };
  for (const { forecast, outcome } of rows) {
    if (!["up", "not_up"].includes(forecast)) throw new TypeError("Invalid forecast");
    if (![null, "up", "down", "flat"].includes(outcome)) throw new TypeError("Invalid outcome");
    totals.issued++;
    if (outcome === null) continue;
    totals.observed++;
    if (outcome === "flat") {
      totals.unchanged++;
      if (forecast === "not_up") totals.correct_unchanged++;
    } else if ((forecast === "up") === (outcome === "up")) {
      totals.correct_moving++;
    }
  }
  checkCounts(totals);
  return totals;
}

function score(row) {
  checkCounts(row);
  const ratio = (num, den) => den === 0 ? null : num / den;
  const moving = row.observed - row.unchanged;
  const correct = row.correct_moving + row.correct_unchanged;
  const all = ratio(correct, row.observed);
  const moves = ratio(row.correct_moving, moving);
  return {
    horizon_minutes: row.horizon_minutes,
    missing: row.issued - row.observed,
    coverage: ratio(row.observed, row.issued),
    flat_share: ratio(row.unchanged, row.observed),
    correct, moving,
    all_observed_accuracy: all,
    moving_only_accuracy: moves,
    gap_pp: all === null || moves === null ? null : 100 * (all - moves)
  };
}

function report(counts) {
  if (!Array.isArray(counts) || counts.length === 0) throw new TypeError("Expected at least one row");
  const scores = counts.map(score);
  const horizons = scores.map(x => x.horizon_minutes);
  if (new Set(horizons).size !== horizons.length) throw new RangeError("Duplicate horizon");
  return scores;
}

if (require.main === module) {
  try {
    const file = process.argv[2] || join(__dirname, "counts.json");
    const results = report(JSON.parse(readFileSync(file, "utf8")));
    const percent = x => x === null ? "n/a" : (100 * x).toFixed(2) + "%";
    console.log("Horizon | Coverage | Flat share | All observed | Moving only | Difference (pp)");
    for (const r of results) {
      console.log([r.horizon_minutes + " min", percent(r.coverage), percent(r.flat_share),
        percent(r.all_observed_accuracy), percent(r.moving_only_accuracy),
        r.gap_pp === null ? "n/a" : r.gap_pp.toFixed(2)].join(" | "));
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
module.exports = { tally, score, report };
