# Deload

What a missed week at the gym really costs. A browser tool built on the Banister fitness-fatigue model: plan a training block, mark the weeks work will eat (on-call, travel, getting sick), and see the dip, the recovery and the gap at the end. You can also fit the model to your own Strong or Hevy export. The file never leaves the browser.

**Try it:** https://deepunyk.github.io/deload/ · **Write-up:** https://www.deepaknayak.online/blog/deload-what-a-missed-week-costs

![Planner with two on-call weeks missed in a 12-week block](docs/planner.png)

## What it does

- **Planner.** Four programs (steady 3x/week, 3 weeks on and 1 easy, always add more, twice a week), 8–24 week blocks, and a week strip where you click weeks to mark them missed. The chart shows performance against the same plan with no break, plus fitness and fatigue underneath.
- **When to test a max.** Forecasts the next three weeks if you keep training, rest, or taper to 40% volume, and marks the best day.
- **Your log.** Parses Strong (comma or semicolon, kg or lbs), Hevy (warmups skipped) or plain `date,exercise,weight,reps[,rpe]` CSV. It builds a daily load and e1RM series per lift, fits all five model parameters, and shows the fitted curve over your logged e1RMs, then forecasts from today.

## The model

```
performance(t) = p0 + k1 · fitness(t) − k2 · fatigue(t)
fitness(t)     = Σ load(s) · e^(−(t−s)/τ1)      slow, τ1 ≈ 42 days
fatigue(t)     = Σ load(s) · e^(−(t−s)/τ2)      fast, τ2 ≈ 7 days
```

Load is counted in "hard-set equivalents": reps × (weight / that day's best e1RM) / 5 per working set. e1RM is Epley, with reps in reserve added when RPE is logged.

Fitting uses the fact that for fixed τ1, τ2 the model is linear in p0, k1 and k2. Each candidate (τ1, τ2) is a closed-form least-squares solve, a grid search plus refinement finds the best pair, and a small ridge penalty scaled to the measured noise stops two huge, cancelling exponentials from "fitting" noise. About 20 ms for six months of data.

## Numbers

`npm run bench` prints the tables used in the write-up. Some of them, under the default parameters:

| Missed (mid-block) | First day back | Low point after return | Days to recover | End of block vs no miss |
| --- | --- | --- | --- | --- |
| 1 week | +2.6% | −0.6% | 6 | −1.3% |
| 2 weeks | +2.7% | −1.3% | 14 | −2.9% |
| 3 weeks | +2.0% | −2.1% | 21 | −3.7% |

Parameter recovery from a noisy synthetic log is the honest weak spot. Noise-free data recovers all five parameters exactly (tested). With 1.5% day-to-day noise and 2.5 kg rounding, only about a third of seeds get every parameter within 25%, and a lift trained once a week can't be fitted at all. The fitted *curve* is reliable; the individual parameters much less so. Full output is in `scripts/bench-results.json`.

## Caveats

It's a two-number model from 1975. It doesn't know about sleep, food, stress, technique or injury, it has no ceiling, and it rewards more work linearly, so "always add more" wins in it. That's a known limit of the basic model, not advice. Use it as a lens on your own log, not as a program.

## Develop

```sh
npm install
npm run dev     # http://localhost:5173/deload/
npm test        # engine tests, incl. brute-force check and parameter recovery
npm run bench   # benchmark tables
```

React 19 + Vite, hand-drawn SVG charts, no server. Deployed to GitHub Pages on push to `main`.
