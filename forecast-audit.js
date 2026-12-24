/* Forecast Audit · MIT · One More Bit contributors
 * One implementation for Node.js and browsers, including local file:// pages.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ForecastAudit = api;
})(globalThis, function () {
  "use strict";

  const REQUIRED = ["series", "known_at", "issued_at", "target_at", "observed_at", "prediction", "actual"];
  const COLUMNS = REQUIRED.concat("baseline");
  const CLOCK = /^([1-9]\d{3})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,3}))?(Z|[+-]\d\d:\d\d)$/;
  const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  class InputError extends Error {
    constructor(code, record = null) {
      super(code + (record === null ? "" : " @ record " + record));
      this.name = "InputError";
      this.code = code;
      this.record = record;
    }
  }

  // Strict calendar validation prevents e.g. February 30 rolling into March.
  // Explicit offsets keep the audit independent of the computer's time zone.
  function instant(text) {
    if (typeof text !== "string") return null;
    const parts = CLOCK.exec(text.trim());
    if (!parts) return null;
    const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
    const ms = Number((parts[7] || "").padEnd(3, "0"));
    const time = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    if (new Date(time).getUTCDate() !== day) return null;
    const zone = parts[8];
    if (zone === "Z") return time;
    const hours = Number(zone.slice(1, 3));
    const minutes = Number(zone.slice(4, 6));
    if (minutes > 59 || hours > 14 || (hours === 14 && minutes !== 0) || zone === "-00:00") return null;
    return time - (zone[0] === "-" ? -1 : 1) * (hours * 60 + minutes) * 60000;
  }

  function empty(value) {
    return value == null || (typeof value === "string" && !value.trim());
  }

  function number(value) {
    if (typeof value === "string") {
      value = value.trim();
      if (!DECIMAL.test(value)) return null;
      const parsed = Number(value);
      if (parsed === 0 && /[1-9]/.test(value.split(/[eE]/)[0])) return null;
      value = parsed;
    }
    return Number.isFinite(value) && Math.abs(value) <= 1e100 ? value : null;
  }

  // CSV rows are counted as logical records, including the header. Quoted
  // newlines belong to the current record. Skip only completely blank lines.
  function parseCsv(text) {
    if (typeof text !== "string") throw new InputError("EXPECTED_TEXT");
    text = text.replace(/^\uFEFF/, "");
    const separator = text.match(/[^\r\n]+/)?.[0].includes(";") ? ";" : ",";
    const rows = [];
    let row = [], field = "", state = "start";
    function finishField() {
      row.push(field.trim());
      field = "";
      state = "start";
    }
    for (let i = 0; i <= text.length; i++) {
      const ch = text[i];
      if (state === "quoted") {
        if (ch === undefined) throw new InputError("BAD_QUOTES", rows.length + 1);
        if (ch !== '"') field += ch;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else state = "closed";
      } else if (ch === separator) {
        finishField();
        if (row.length >= COLUMNS.length) throw new InputError("WRONG_WIDTH", rows.length + 1);
      } else if (ch === "\r" || ch === "\n" || ch === undefined) {
        if (row.length || state !== "start") {
          finishField();
          rows.push(row);
          row = [];
        }
        if (ch === "\r" && text[i + 1] === "\n") i++;
      } else if (state === "closed" || (ch === '"' && state !== "start")) {
        throw new InputError("BAD_QUOTES", rows.length + 1);
      } else if (ch === '"') {
        state = "quoted";
      } else {
        field += ch;
        state = "plain";
      }
    }
    if (!rows.length) throw new InputError("EMPTY_FILE");
    const [head, ...data] = rows;
    if (new Set(head).size !== head.length || head.some(h => !COLUMNS.includes(h))
        || REQUIRED.some(h => !head.includes(h))) throw new InputError("BAD_HEADER", 1);
    if (!data.length) throw new InputError("NO_RECORDS");
    return data.map((fields, i) => {
      if (fields.length !== head.length) throw new InputError("WRONG_WIDTH", i + 2);
      return Object.fromEntries(head.map((name, j) => [name, fields[j]]));
    });
  }

  function inspect(record, index, hasBaseline) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new InputError("BAD_RECORD", index + 1);
    }
    const issues = [];
    const series = typeof record.series === "string" ? record.series.trim() : "";
    if (!series || /[\x00-\x1f\x7f]/.test(series)) issues.push("BAD_SERIES");
    const known = instant(record.known_at);
    const issued = instant(record.issued_at);
    const target = instant(record.target_at);
    const observed = instant(record.observed_at);
    if (known === null) issues.push("BAD_KNOWN_AT");
    if (issued === null) issues.push("BAD_ISSUED_AT");
    if (target === null) issues.push("BAD_TARGET_AT");
    if (known !== null && issued !== null && known > issued) issues.push("LATE_INPUT");
    if (issued !== null && target !== null && issued >= target) issues.push("NON_FUTURE_TARGET");

    const prediction = number(record.prediction);
    const actual = number(record.actual);
    const baseline = hasBaseline ? number(record.baseline) : null;
    if (prediction === null) issues.push("BAD_PREDICTION");
    if (hasBaseline && baseline === null) issues.push("BAD_BASELINE");
    if (empty(record.actual) !== empty(record.observed_at)) issues.push("INCOMPLETE_OUTCOME");
    if (!empty(record.actual) && actual === null) issues.push("BAD_ACTUAL");
    if (!empty(record.observed_at) && observed === null) issues.push("BAD_OBSERVED_AT");
    if (observed !== null && target !== null && observed < target) issues.push("EARLY_OUTCOME");

    return { index, series, known, issued, target, observed, prediction, actual, baseline, issues };
  }

  function metrics(rows, hasBaseline) {
    let count = 0, absolute = 0, norm = 0, signed = 0, reference = 0;
    for (const r of rows) {
      if (r.status !== "scored") continue;
      count++;
      const error = r.prediction - r.actual;
      absolute += Math.abs(error);
      signed += error;
      norm = Math.hypot(norm, error);
      if (hasBaseline) reference += Math.abs(r.baseline - r.actual);
    }
    if (!count) return null;
    const ratio = reference > 0 ? absolute / reference : null;
    return {
      mae: absolute / count,
      rmse: norm / Math.sqrt(count),
      bias: signed / count,
      baselineMae: hasBaseline ? reference / count : null,
      skill: ratio !== null && Number.isFinite(ratio) ? 1 - ratio : null
    };
  }

  function audit(records) {
    if (!Array.isArray(records) || !records.length) throw new InputError("NO_RECORDS");
    const hasBaseline = records.some(r => r != null && Object.hasOwn(r, "baseline"));
    const rows = Array.from(records, (r, i) => inspect(r, i + 1, hasBaseline));
    // All copies are ambiguous, even when their predictions disagree or one
    // copy contains an invalid value. Never pick a winner using the outcome.
    const first = new Map();
    for (const row of rows) {
      if (!row.series || row.issued === null || row.target === null) continue;
      const key = JSON.stringify([row.series, row.issued, row.target]);
      const prior = first.get(key);
      if (!prior) first.set(key, row);
      else {
        if (!prior.issues.includes("DUPLICATE")) prior.issues.push("DUPLICATE");
        row.issues.push("DUPLICATE");
      }
    }
    const counts = { total: rows.length, scored: 0, rejected: 0, pending: 0 };
    const issueCounts = {};
    for (const row of rows) {
      row.status = row.issues.length ? "rejected" : row.actual === null ? "pending" : "scored";
      row.absError = row.status === "scored" ? Math.abs(row.prediction - row.actual) : null;
      counts[row.status]++;
      for (const code of row.issues) issueCounts[code] = (issueCounts[code] || 0) + 1;
    }
    return { counts, issueCounts, metrics: metrics(rows, hasBaseline), rows };
  }

  return Object.freeze({ InputError, parseCsv, audit, auditCsv: text => audit(parseCsv(text)) });
});
