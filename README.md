# Forecast Audit

[Русская версия](README.ru.md) · [Example CSV](examples/demo.csv) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

A forecast made at 09:00 matches the actual value exactly. Its last input became available at 09:04. Would you count that as a perfect prediction?

Forecast Audit flags timing mistakes, conflicting copies and incomplete outcomes before calculating errors. Run it in your browser, in a Node.js script or as a command-line check. It needs no account, server, package installation or model code.

## What if the price stays flat?

We built Forecast Audit at One More Bit to check which forecasts belong in a score. In one partial trading session, the same one-minute forecasts scored **65.11%** on the question “Did the price rise?” and **48.82%** on direction when the price moved. The difference comes from how we count unchanged prices.

| Horizon | Known outcomes | Unchanged | All known outcomes | Moves only | Difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 min | 28,784 | 32.08% | 65.11% | 48.82% | 16.29 pp |
| 5 min | 25,999 | 10.90% | 53.38% | 49.58% | 3.80 pp |

[Read the study](studies/flat-outcomes/README.md) or run `node studies/flat-outcomes/score.js` to reproduce the table from [two aggregate records](studies/flat-outcomes/counts.json). The study illustrates a scoring choice. It cannot establish trading performance.

## Try the browser demo

The browser demo below uses a separate, fictional CSV to show how the timing checks work.

![The synthetic example shows seven scored forecasts, four rejected records and one pending outcome. The expanded forecast uses an input that arrived four minutes late.](preview.png)

1. Download the repository as a ZIP and extract it.
2. Open `index.html` in your browser. Choose **EN** or **RU**.
3. Select **Rejected** and expand row 2. The inputs arrived four minutes after the issue time.
4. Download the example CSV. Change the second forecast's `known_at` from `09:04:00Z` to `08:59:00Z` in the example only, then reopen the file. Eight forecasts now qualify instead of seven.

The example uses fictional series and values. Change real timestamps only when you have evidence of a logging error.

**Privacy.** The demo runs locally. No telemetry, external libraries or network requests. JSON exports include row-level values, timestamps and series identifiers. Keep private exports and inputs out of version control and public bug reports.

## Command line

With Node.js 22 or newer, run the following commands from the extracted directory.

```sh
node cli.js examples/demo.csv
node cli.js examples/demo.csv --json
node cli.js examples/demo.csv --strict
node --test
node scripts/standalone.js forecast-audit.html
```

Pass `-` as the filename to read UTF-8 CSV from standard input. Exit status is 0 for a completed audit, 1 for rejected records with `--strict`, or 2 for invalid input or command syntax. Pending outcomes alone do not fail strict mode. The included example intentionally returns 1 with `--strict`. The final command creates a single portable HTML demo and refuses to overwrite an existing file.

## JavaScript library

```js
const { readFileSync } = require("node:fs");
const { auditCsv } = require("./forecast-audit.js");
const report = auditCsv(readFileSync("examples/demo.csv", "utf8"));

console.log(report.counts);
// { total: 12, scored: 7, rejected: 4, pending: 1 }
console.log(report.rows[1].issues);
// [ 'LATE_INPUT' ]
console.log(report.metrics.mae.toFixed(3));
// 0.314
```

The browser build exposes the same functions on `globalThis.ForecastAudit`.

- `parseCsv(text)` returns trimmed string fields. A malformed CSV file throws `InputError` with a code and, where applicable, a logical record number counting the header as 1.
- `audit(records)` accepts an array of objects with the fields below. It returns `counts`, `issueCounts`, `metrics` and `rows`. Extra object properties stay out of the report.
- `auditCsv(text)` runs both steps. Each result row has a one-based forecast index excluding the header, normalized timestamps in Unix milliseconds, numeric values, a status, issue codes and an absolute error. Unavailable numeric values are `null`.

## Data contract

Use UTF-8 with a comma or semicolon delimiter, a decimal point, a header and one row per forecast. The browser accepts files up to 8 MiB. The CLI processes the whole file in memory. Labels must be unique and match this table, in any order.

| Column | Meaning |
| --- | --- |
| `series` | Case-sensitive series identifier. Include a model ID if you mix multiple models. |
| `known_at` | Latest time at which any input used by the forecast or baseline became available. |
| `issued_at` | When the prediction was issued. |
| `target_at` | Time of the event or end of the predicted interval. |
| `observed_at` | When the outcome became available. Leave empty with `actual` while pending. |
| `prediction` | Forecast in the same units as the outcome. |
| `actual` | Realized value. Zero is a valid outcome. |
| `baseline` | Optional reference forecast. Omit the column entirely or provide a value in every row. |

Use timestamps like `2026-02-03T09:00:00Z` or `2026-02-03T12:00:00.125+03:00`. Supply seconds and an explicit offset. Years 1000–9999, up to three fractional digits and offsets up to ±14:00 are accepted. Unknown offsets (`-00:00`) and local dates are rejected. Numbers must be finite, with absolute value at most 1e100. Use a decimal point or scientific notation.

## How rows are scored

A complete row must satisfy `known_at ≤ issued_at < target_at ≤ observed_at`. A pending row must satisfy the first two comparisons. Every conflicting copy of the same series, issue instant and target instant is excluded, even when the values differ. All checks use instants normalized to UTC.

| Code | Reason |
| --- | --- |
| `LATE_INPUT` | An input arrived after the forecast was issued. |
| `NON_FUTURE_TARGET` | Target time was at or before issue time. |
| `EARLY_OUTCOME` | The result was available before the target. |
| `DUPLICATE` | Several forecasts share the same key. |
| `INCOMPLETE_OUTCOME` | Exactly one of the two outcome fields is missing. |
| `BAD_…` | The named field failed validation. |

Every record gets one status. Invalid rows are **rejected** and may have several issue codes. Valid rows with no outcome yet are **pending**. Only **scored** rows contribute to the metrics, each with equal weight.

For error `e = prediction − actual`, the report calculates MAE as the mean of `|e|`, RMSE as the square root of the mean of `e²`, and bias as the mean of `e`. Skill equals `1 − MAE / baselineMAE` on the same rows. A positive skill indicates lower absolute error than the reference. Skill is null if the reference is absent, perfect or the ratio is unrepresentable. Metrics are null when no rows qualify.

**Limits.** Use comparable units and horizons when interpreting pooled scores. The audit checks the timestamps supplied by the caller. It cannot verify how the training set was assembled, whether inputs were revised later, or whether records were omitted. Review rejected rows and coverage alongside every score.
