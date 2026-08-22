// Headless benchmark: the numbers quoted in the Deload blog post.
// Prints Markdown tables and writes scripts/bench-results.json.
//
// Everything except section 4 is a deterministic model output under DEFAULT_PARAMS (3x/week unless noted).
// "%" values are relative to the stated reference. Days are whole days; "day 0" is the Monday of week 1,
// and performance is the morning-of value (before that day's training).

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_PARAMS,
  PROGRAMS,
  SAMPLE_TRUE_PARAMS,
  buildLiftSeries,
  buildSchedule,
  fitModel,
  missedWeekImpact,
  parseLog,
  peakDay,
  sampleLogCsv,
  simulate,
  taperForecast,
  type ModelParams,
} from '../src/engine/index.ts'

const P = DEFAULT_PARAMS
const pct = (x: number, ref: number) => (100 * (x - ref)) / ref
const f1 = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(1)
const f2 = (x: number) => x.toFixed(2)
const program = (id: string) => PROGRAMS.find((p) => p.id === id)!

function table(title: string, head: string[], rows: (string | number)[][]) {
  console.log(`\n### ${title}\n`)
  console.log(`| ${head.join(' | ')} |`)
  console.log(`| ${head.map(() => '---').join(' | ')} |`)
  for (const r of rows) console.log(`| ${r.join(' | ')} |`)
}

const results: Record<string, unknown> = { params: P }

// 1. Missed weeks in the middle of a 12-week deload4 block.
const MISSES = [[5], [5, 6], [5, 6, 7]]
const missed = MISSES.map((weeks) => {
  const r = missedWeekImpact(P, program('deload4'), 12, weeks)
  const baseEnd = r.baseline[r.baseline.length - 1].performance
  return {
    missedWeeks: weeks.map((w) => w + 1), // 1-based for humans
    before: r.before,
    firstDayBack: r.firstDayBack,
    firstDayBackPct: pct(r.firstDayBack, r.before),
    trough: r.trough,
    troughPct: pct(r.trough, r.before),
    troughDaysAfterReturn: r.troughDay - r.returnDay,
    daysToRecover: r.daysToRecover,
    endGapKg: r.endGap,
    endGapPct: (100 * r.endGap) / baseEnd,
    endWithMiss: r.missed[r.missed.length - 1].performance,
    endBaseline: baseEnd,
  }
})
results.missedWeeks = missed
table(
  '1. Missing weeks mid-block (deload4, 12 weeks, break starts week 6)',
  ['missed', 'before (kg)', 'first day back', 'trough', 'trough day (after return)', 'days to recover', 'end of block vs no miss'],
  missed.map((m) => [
    `${m.missedWeeks.length} wk (wk ${m.missedWeeks.join(',')})`,
    f2(m.before),
    `${f1(m.firstDayBackPct)}%`,
    `${f1(m.troughPct)}%`,
    `+${m.troughDaysAfterReturn}`,
    m.daysToRecover ?? 'not within block',
    `${f2(m.endGapKg)} kg (${f1(m.endGapPct)}%)`,
  ]),
)

// 2. Program comparison.
const programs = PROGRAMS.map((p) => {
  const sched = buildSchedule(p, { weeks: 16 })
  const s = simulate(P, sched, 16 * 7 + 1)
  const volume = (weeks: number) => sched.filter((x) => x.day < weeks * 7).reduce((a, x) => a + x.load, 0)
  return {
    id: p.id,
    week12Pct: pct(s[84].performance, P.p0),
    week16Pct: pct(s[112].performance, P.p0),
    volume12: volume(12),
    volume16: volume(16),
  }
})
results.programs = programs
table(
  '2. Performance at the end of week 12 and week 16 (% over p0)',
  ['program', 'week 12', 'week 16', 'total load wk 1-12', 'total load wk 1-16'],
  programs.map((p) => [p.id, `${f1(p.week12Pct)}%`, `${f1(p.week16Pct)}%`, p.volume12.toFixed(0), p.volume16.toFixed(0)]),
)

// 3. Taper after 8 weeks of steady training.
const HISTORY_DAYS = 56
const HORIZON = 28
const history = simulate(P, buildSchedule(program('steady'), { weeks: 8 }), HISTORY_DAYS).map((s) => s.load)
const startPerf = taperForecast(P, history, 1, 'rest')[0].performance // morning of day 56 (Monday)
const taper = (['keep-training', 'rest', 'taper'] as const).map((mode) => {
  const fc = taperForecast(P, history, HORIZON, mode)
  const best = peakDay(fc, HISTORY_DAYS, HISTORY_DAYS + HORIZON - 1)
  const best14 = peakDay(fc, HISTORY_DAYS, HISTORY_DAYS + 13)
  return {
    mode,
    bestDayAfterLastSession: best.day - 53, // last session is Friday, day 53
    bestPct: pct(best.performance, P.p0),
    bestVsStartPct: pct(best.performance, startPerf),
    best14DayAfterLastSession: best14.day - 53,
    best14VsStartPct: pct(best14.performance, startPerf),
  }
})
results.taper = { startPerformance: startPerf, startPct: pct(startPerf, P.p0), modes: taper }
table(
  `3. When to test a max after 8 weeks of steady 3x/week (Monday morning after week 8 = ${f1(pct(startPerf, P.p0))}% over p0)`,
  ['next 4 weeks', 'best day (days after last session)', '% over p0', 'vs that Monday', 'best within 2 weeks', 'vs that Monday'],
  taper.map((t) => [
    t.mode,
    t.bestDayAfterLastSession,
    `${f1(t.bestPct)}%`,
    `${f1(t.bestVsStartPct)}%`,
    `day ${t.best14DayAfterLastSession}`,
    `${f1(t.best14VsStartPct)}%`,
  ]),
)

// 4. Parameter recovery on the sample log.
const sets = parseLog(sampleLogCsv()).sets
const keys = ['p0', 'k1', 'k2', 'tau1', 'tau2'] as const
const recovery = Object.keys(SAMPLE_TRUE_PARAMS).map((lift) => {
  const series = buildLiftSeries(sets, lift)
  fitModel(series) // warm up
  const t = performance.now()
  const fit = fitModel(series)
  const ms = performance.now() - t
  return { lift, truth: SAMPLE_TRUE_PARAMS[lift], fit: fit.params, rmse: fit.rmse, r2: fit.r2, n: fit.n, ms }
})
results.recovery = recovery
const fmtP = (p: ModelParams) => `${p.p0.toFixed(1)} / ${p.k1.toFixed(2)} / ${p.k2.toFixed(2)} / ${p.tau1.toFixed(1)} / ${p.tau2.toFixed(1)}`
table(
  '4a. Fit on the sample log (seed 7): p0 / k1 / k2 / tau1 / tau2',
  ['lift', 'sessions', 'true', 'fitted', 'rmse (kg)', 'r2', 'fit time'],
  recovery.map((r) => [r.lift, r.n, fmtP(r.truth), fmtP(r.fit), f2(r.rmse), r.r2.toFixed(3), `${r.ms.toFixed(1)} ms`]),
)

// Spread across seeds, with and without the ridge.
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b)
  const i = (s.length - 1) * q
  return s[Math.floor(i)] + (s[Math.ceil(i)] - s[Math.floor(i)]) * (i - Math.floor(i))
}
const spread = []
const seedSets = SEEDS.map((seed) => parseLog(sampleLogCsv(seed)).sets)
for (const lift of Object.keys(SAMPLE_TRUE_PARAMS)) {
  for (const ridge of [0, undefined]) {
    const fits = seedSets.map((s) => fitModel(buildLiftSeries(s, lift), ridge === undefined ? {} : { ridge }).params)
    const truth = SAMPLE_TRUE_PARAMS[lift]
    const row: Record<string, unknown> = { lift, ridge: ridge ?? 'default' }
    for (const k of keys) {
      const ratio = fits.map((f) => f[k] / truth[k])
      row[k] = { median: quantile(ratio, 0.5), p10: quantile(ratio, 0.1), p90: quantile(ratio, 0.9) }
    }
    row.within25pct = fits.filter((f) => keys.slice(1).every((k) => Math.abs(f[k] / truth[k] - 1) <= 0.25)).length
    spread.push(row)
  }
}
results.recoverySpread = spread
table(
  `4b. Fitted / true across ${SEEDS.length} sample seeds: median [10th-90th percentile]`,
  ['lift', 'ridge', 'k1', 'k2', 'tau1', 'tau2', 'seeds with k1,k2,tau1,tau2 all within 25%'],
  spread.map((r) => {
    const c = (k: string) => {
      const v = r[k] as { median: number; p10: number; p90: number }
      return `${v.median.toFixed(2)} [${v.p10.toFixed(2)}-${v.p90.toFixed(2)}]`
    }
    return [String(r.lift), String(r.ridge), c('k1'), c('k2'), c('tau1'), c('tau2'), `${r.within25pct}/${SEEDS.length}`]
  }),
)

// 5. Sensitivity of the 2-week miss to tau1.
const sensitivity = [30, 42, 60].map((tau1) => {
  const params = { ...P, tau1 }
  const r = missedWeekImpact(params, program('deload4'), 12, [5, 6])
  const baseEnd = r.baseline[r.baseline.length - 1].performance
  return {
    tau1,
    halfLifeDays: tau1 * Math.LN2,
    firstDayBackPct: pct(r.firstDayBack, r.before),
    troughPct: pct(r.trough, r.before),
    daysToRecover: r.daysToRecover,
    endGapPct: (100 * r.endGap) / baseEnd,
    baselineEndPct: pct(baseEnd, P.p0),
  }
})
results.sensitivity = sensitivity
table(
  '5. Missing 2 weeks (deload4, weeks 6-7) under different fitness time constants',
  ['tau1 (half-life)', 'block gain with no miss', 'first day back', 'trough', 'days to recover', 'end of block vs no miss'],
  sensitivity.map((s) => [
    `${s.tau1} d (${s.halfLifeDays.toFixed(0)} d)`,
    `${f1(s.baselineEndPct)}%`,
    `${f1(s.firstDayBackPct)}%`,
    `${f1(s.troughPct)}%`,
    s.daysToRecover ?? 'not within block',
    `${f1(s.endGapPct)}%`,
  ]),
)

const out = fileURLToPath(new URL('./bench-results.json', import.meta.url))
writeFileSync(out, JSON.stringify(results, null, 2) + '\n')
console.log(`\nWrote ${out}`)
