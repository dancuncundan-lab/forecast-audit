"use strict";
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { auditCsv } = require("..");
const standalone = require("../scripts/standalone.js");
const read = file => readFileSync(join(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");

test("HTML example and downloadable sample have the same contents", () => {
  const sample = read("index.html").match(/id="sample">([\s\S]+?)<\/script>/)[1];
  assert.equal(sample, read("examples/demo.csv").trim());
});

test("browser and CommonJS exports agree", () => {
  const context = vm.createContext({});
  vm.runInContext(read("forecast-audit.js"), context);
  const csv = read("examples/demo.csv");
  assert.deepEqual(JSON.parse(JSON.stringify(context.ForecastAudit.auditCsv(csv))), auditCsv(csv));
});

test("the standalone page carries both scripts, the icon, styles and license", () => {
  const html = standalone();
  assert.ok(html.includes(read("report.js")) && html.includes(read("forecast-audit.js")));
  assert.ok(html.includes(read("report.css")) && html.includes(read("LICENSE")));
  assert.equal((html.match(/'sha256-/g) || []).length, 2);
  assert.doesNotMatch(html, /<script[^>]*\ssrc=|<link[^>]*stylesheet/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /data:image\/svg\+xml;base64/);
});
