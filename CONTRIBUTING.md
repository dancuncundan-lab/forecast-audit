# Contributing

Start with a small reproducible case. A useful issue describes the forecast times, the expected status and the result you saw. Include the browser or Node.js version and the language you used.

Make up a few rows that reproduce the issue. Leave out private logs, customer names, account numbers, access tokens and proprietary model details. The public sample is a good starting point.

## Testing a change

1. Run `node --test` on Node.js 22 or newer. There are no packages to install.
2. For a scoring change, include a regression test with a hand-calculated answer. Check the score denominator and the rejected rows.
3. For an interface change, open `index.html` directly from disk, test English and Russian, and try a small screen and keyboard navigation.
4. When changing the public CSV, update its embedded copy in `index.html` and the expected counts in the docs. A test checks that both samples match.

Keep the browser demo offline. Add no external fonts, tracking scripts or network requests.
