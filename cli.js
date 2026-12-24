#!/usr/bin/env node
"use strict";

const { readFileSync } = require("node:fs");
const { auditCsv, InputError } = require("./forecast-audit.js");

const usage = "Usage: node cli.js <file.csv | -> [--json] [--strict]";
const args = process.argv.slice(2);
const json = args.includes("--json");
const strict = args.includes("--strict");
const paths = args.filter(a => a !== "--json" && a !== "--strict");
if (args.length === 1 && args[0] === "--help") {
  console.log(usage + "\n--strict exits 1 for rejected rows. Input errors exit 2.");
} else if (paths.length !== 1 || paths[0].startsWith("--")) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const bytes = readFileSync(paths[0] === "-" ? 0 : paths[0]);
    const report = auditCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const { counts, metrics } = report;
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(Object.entries(counts).map(([k, n]) => k + " " + n).join("  |  "));
      if (metrics) {
        for (const [key, value] of Object.entries(metrics)) {
          console.log(key + " " + (value === null ? "n/a" : value.toFixed(6)));
        }
      } else console.log("No completed, valid forecasts to score.");
      for (const r of report.rows) {
        if (r.issues.length) console.log("Forecast #" + r.index + "  " + r.issues.join(", "));
      }
    }
    if (strict && counts.rejected) process.exitCode = 1;
  } catch (error) {
    const reason = error instanceof InputError ? error.message : error.code || "INVALID_INPUT";
    console.error("Forecast Audit: " + reason);
    process.exitCode = 2;
  }
}
