import { describe, expect, it } from 'vitest'
import { fitModel } from './fit'
import { predictSeries } from './model'
import { parseLog } from './parse'
import { SAMPLE_TRUE_PARAMS, sampleLogCsv } from './sample'
import { buildLiftSeries, listLifts } from './series'
import type { LiftSeries, ModelParams } from './types'

const relErr = (a: number, b: number) => Math.abs(a - b) / Math.abs(b)

/** Observations equal to the true model on every training day of the series. */
function noiseFree(series: LiftSeries, truth: ModelParams): LiftSeries {
  const states = predictSeries(truth, series.loads)
  return { ...series, observations: series.observations.map((o) => ({ day: o.day, e1rm: states[o.day].performance })) }
}

describe('sampleLogCsv', () => {
  it('is deterministic per seed and parses as Hevy with warmups skipped', () => {
    expect(sampleLogCsv(3)).toBe(sampleLogCsv(3))
    expect(sampleLogCsv(3)).not.toBe(sampleLogCsv(4))
    const r = parseLog(sampleLogCsv())
    expect(r.format).toBe('hevy')
    expect(r.skipped.length).toBeGreaterThan(0)
    expect(r.skipped.every((s) => s.reason === 'warmup set')).toBe(true)
    const lifts = listLifts(r.sets)
    expect(lifts.map((l) => l.exercise)).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)', 'Deadlift (Barbell)'])
    for (const s of r.sets) {
      expect(s.reps).toBeGreaterThanOrEqual(3)
      expect(s.reps).toBeLessThanOrEqual(8)
      expect((s.weightKg / 2.5) % 1).toBe(0)
    }
  })

  it('has the two-week break in month 4', () => {
    const dates = [...new Set(parseLog(sampleLogCsv()).sets.map((s) => s.date))].sort()
    const gaps = dates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(dates[i])) / 86_400_000)
    const longest = Math.max(...gaps)
    expect(longest).toBe(17) // Fri before the break to Mon after
    expect(dates[gaps.indexOf(longest)]).toBe('2026-05-22')
  })
})

describe('fitModel', () => {
  const sets = parseLog(sampleLogCsv()).sets

  it('recovers parameters nearly exactly from noise-free data', () => {
    for (const lift of ['Squat (Barbell)', 'Bench Press (Barbell)', 'Deadlift (Barbell)']) {
      const truth = SAMPLE_TRUE_PARAMS[lift]
      const fit = fitModel(noiseFree(buildLiftSeries(sets, lift), truth))
      expect(fit.r2).toBeGreaterThan(0.9999)
      for (const key of ['p0', 'k1', 'k2', 'tau1', 'tau2'] as const) expect(relErr(fit.params[key], truth[key])).toBeLessThan(0.02)
    }
  })

  it('recovers parameters within tolerance from the noisy sample log (lifts trained 2-3x/week)', () => {
    for (const lift of ['Squat (Barbell)', 'Bench Press (Barbell)']) {
      const truth = SAMPLE_TRUE_PARAMS[lift]
      const series = buildLiftSeries(sets, lift)
      const fit = fitModel(series)
      expect(fit.r2).toBeGreaterThan(0.75)
      expect(relErr(fit.params.p0, truth.p0)).toBeLessThan(0.03)
      expect(relErr(fit.params.tau1, truth.tau1)).toBeLessThan(0.25)
      expect(relErr(fit.params.tau2, truth.tau2)).toBeLessThan(0.5)
      expect(relErr(fit.params.k1, truth.k1)).toBeLessThan(0.35)
      expect(relErr(fit.params.k2, truth.k2)).toBeLessThan(0.35)
      // What matters for the tool: the fitted curve tracks the true one far better than the noise.
      const fitted = predictSeries(fit.params, series.loads)
      const real = predictSeries(truth, series.loads)
      const curveRmse = Math.sqrt(fitted.reduce((a, s, i) => a + (s.performance - real[i].performance) ** 2, 0) / fitted.length)
      expect(curveRmse).toBeLessThan(fit.rmse / 2)
    }
  })

  it('across 20 seeds: the ridge prevents blow-ups, and the fitted curve tracks the truth', () => {
    // Individual parameters are only weakly identified by 6 months of noisy e1RMs (see scripts/bench.ts,
    // section 4b), so this checks what is robust: no runaway k values with the ridge, and a fitted
    // performance curve closer to the truth than the observation noise.
    const lift = 'Bench Press (Barbell)'
    const truth = SAMPLE_TRUE_PARAMS[lift]
    let blowUpsWithout = 0
    for (let seed = 1; seed <= 20; seed++) {
      const series = buildLiftSeries(parseLog(sampleLogCsv(seed)).sets, lift)
      const fit = fitModel(series)
      expect(fit.params.k1 / truth.k1).toBeLessThan(2)
      expect(fit.params.k2 / truth.k2).toBeLessThan(2)
      const fitted = predictSeries(fit.params, series.loads)
      const real = predictSeries(truth, series.loads)
      const curveRmse = Math.sqrt(fitted.reduce((a, s, i) => a + (s.performance - real[i].performance) ** 2, 0) / fitted.length)
      expect(curveRmse).toBeLessThan(fit.rmse)
      if (fitModel(series, { ridge: 0 }).params.k1 / truth.k1 > 3) blowUpsWithout++
    }
    expect(blowUpsWithout).toBeGreaterThan(0)
  })

  it('is fast enough for the browser on a year of daily data', () => {
    const loads = Array.from({ length: 365 }, (_, d) => ([0, 2, 4].includes(d % 7) ? 4 : 0))
    const truth: ModelParams = { p0: 100, k1: 0.33, k2: 0.825, tau1: 42, tau2: 7 }
    const states = predictSeries(truth, loads)
    const series: LiftSeries = {
      exercise: 'x',
      startDate: '2026-01-01',
      loads,
      observations: states.filter((s) => s.load > 0).map((s) => ({ day: s.day, e1rm: s.performance })),
    }
    fitModel(series) // warm up the JIT
    const t = performance.now()
    fitModel(series)
    expect(performance.now() - t).toBeLessThan(200)
  })

  it('keeps k1 and k2 non-negative and refuses tiny series', () => {
    const series: LiftSeries = {
      exercise: 'x',
      startDate: '2026-01-01',
      loads: Array.from({ length: 60 }, (_, d) => (d % 2 ? 0 : 3)),
      // performance falls with training: the unconstrained fit would want k1 < 0
      observations: Array.from({ length: 30 }, (_, i) => ({ day: 2 * i, e1rm: 100 - i * 0.5 })),
    }
    const fit = fitModel(series)
    expect(fit.params.k1).toBeGreaterThanOrEqual(0)
    expect(fit.params.k2).toBeGreaterThanOrEqual(0)
    expect(() => fitModel({ ...series, observations: series.observations.slice(0, 3) })).toThrow()
  })
})
