# What happens to accuracy when the price stays flat?

[Forecast Audit](../../README.md) · [Русская версия](README.ru.md) · [Counts](counts.json) · [Scoring code](score.js)

Suppose a forecast says “no rise” and the price ends where it started. That forecast answers “Did the price rise?” correctly. It tells us nothing about how well the model distinguishes rises from falls on intervals with a price change.

At One More Bit we scored the same forecasts both ways. In the one-minute sample, unchanged prices accounted for **9,196 of the 18,740 correct answers**. This explains why a single headline accuracy can be hard to interpret.

## Reproduce the result

From the repository root with Node.js 22 or newer, run these commands. They require no installation of packages or access to a data feed.

```sh
node studies/flat-outcomes/score.js
node --test tests/flat-outcomes.test.js
```

The [two records](counts.json) summarize a portion of one trading session. Each forecast has equal weight within its horizon.

| Horizon | Issued | Known | Excluded | Unchanged | Correct on unchanged | Correct on moves |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 min | 29,673 | 28,784 | 889 | 9,234 | 9,196 | 9,544 |
| 5 min | 28,003 | 25,999 | 2,004 | 2,833 | 2,392 | 11,485 |

| Horizon | Coverage | Unchanged / known | All known outcomes | Moves only | Difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 min | 97.00% | 32.08% | 18,740 / 28,784 = 65.11% | 9,544 / 19,550 = 48.82% | 16.29 pp |
| 5 min | 92.84% | 10.90% | 13,877 / 25,999 = 53.38% | 11,485 / 23,166 = 49.58% | 3.80 pp |

## How to count

1. Count each issued forecast once. Exclude missing or invalid outcomes from both accuracy calculations. Coverage is the fraction of issued forecasts with a usable outcome.
2. Compare the reference price at the end of the horizon with its starting value. Equal values count as flat, even if the price moved in between. For this check, a probability of a rise of at least 0.5 counts as `up`. Lower values count as `not_up`.
3. **All known outcomes.** An `up` forecast is correct on a rise. A `not_up` forecast is correct on a fall or a flat interval. Divide the total correct by the number of known outcomes.
4. **Moves only.** Remove flat intervals from both the numerator and the denominator. Divide correct calls on moves by the number of moves.
5. Subtract the second accuracy from the first before rounding. The difference is in percentage points (pp). A score with an empty denominator is undefined.

The all-outcome score is a weighted average of accuracy on moves and accuracy on flats. Including flats can raise or lower it. How often prices stay flat and how the model classifies them both matter.

## Try your own labels locally

Pass already classified forecasts for a single horizon to `tally`. This small example uses invented labels.

```js
const { tally, score } = require("./studies/flat-outcomes/score.js");
const counts = tally(1, [
  { forecast: "not_up", outcome: "flat" },
  { forecast: "up",     outcome: "down" },
  { forecast: "up",     outcome: "up" },
  { forecast: "not_up", outcome: null }
]);
const result = score(counts);
console.log(result.coverage);              // 0.75
console.log(result.all_observed_accuracy); // 2 / 3
console.log(result.moving_only_accuracy);  // 0.5
```

To compare horizons, save one array of counts in the [example format](counts.json) and run `node studies/flat-outcomes/score.js path/to/counts.json`. Rates in the JavaScript API are fractions. The CLI displays percentages. A missing outcome is `null`, a recorded tie is `"flat"`.

## What can be verified?

The counts let anyone check the arithmetic. They omit individual forecasts, prices, timestamps, instrument identifiers and model details. Readers cannot independently reconstruct the source records or check their timing from these totals. The [browser demo](../../README.md) shows timing checks on separate synthetic data.

The windows overlap, outcomes may be correlated and missing cases may differ from observed ones. We know which intervals moved only after the fact. These figures cannot establish future accuracy, an advantage over a baseline or profitability. When comparing models, agree on the outcome definition in advance and report coverage and the share of flat intervals alongside accuracy.
