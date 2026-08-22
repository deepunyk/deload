// Banister impulse-response model: simulation, forecasting and peak finding.

import type { DayState, ModelParams, Session } from './types'

/**
 * Illustrative strength defaults, not measured constants.
 *
 * - tau1 = 42 d and tau2 = 7 d sit in the range Banister and Busso report for fitness and fatigue
 *   time constants (roughly 30-60 d and 5-15 d). Half-lives: about 29 d and 5 d.
 * - k2 / k1 = 2.5, so one session leaves you net slower for about a week
 *   (crossover at ln(k2/k1) / (1/tau2 - 1/tau1) = 7.7 d), which is the "fatigue dominates in the
 *   short term" behaviour the literature describes.
 * - k1 is calibrated so a steady 3x/week program of 4 hard-set-equivalents per session adds about
 *   12% e1RM over 12 weeks from p0 = 100 kg (see model.test.ts). That is a believable rate for an
 *   intermediate lifter, not a fitted value.
 */
export const DEFAULT_PARAMS: ModelParams = {
  p0: 100,
  k1: 0.33,
  k2: 0.825,
  tau1: 42,
  tau2: 7,
}

/** Time for a component to halve, in days: tau * ln 2. */
export function halfLife(tau: number): number {
  return tau * Math.LN2
}

/**
 * Runs the model over a daily load array. States are morning-of values (before that day's load).
 * Loads past the end of `loads` are treated as rest.
 */
export function runLoads(params: ModelParams, loads: ArrayLike<number>, days: number): DayState[] {
  const d1 = Math.exp(-1 / params.tau1)
  const d2 = Math.exp(-1 / params.tau2)
  const out: DayState[] = []
  let fitness = 0
  let fatigue = 0
  for (let day = 0; day < days; day++) {
    const load = day < loads.length ? loads[day] : 0
    out.push({ day, load, fitness, fatigue, performance: params.p0 + params.k1 * fitness - params.k2 * fatigue })
    // fitness(t+1) = sum over s <= t of load(s) * exp(-(t+1-s)/tau1)
    fitness = (fitness + load) * d1
    fatigue = (fatigue + load) * d2
  }
  return out
}

/** Sums sessions into a daily load array of length `days` (sessions outside the range are dropped). */
export function dailyLoads(sessions: Session[], days: number): Float64Array {
  const loads = new Float64Array(Math.max(0, days))
  for (const s of sessions) {
    if (Number.isInteger(s.day) && s.day >= 0 && s.day < days && Number.isFinite(s.load)) loads[s.day] += s.load
  }
  return loads
}

/** Day-by-day model states for days 0..days-1. Performance is the morning-of value. O(days). */
export function simulate(params: ModelParams, sessions: Session[], days: number): DayState[] {
  return runLoads(params, dailyLoads(sessions, days), days)
}

/** Convenience: simulate from a daily load array (one state per entry). */
export function predictSeries(params: ModelParams, loads: number[]): DayState[] {
  return runLoads(params, loads, loads.length)
}

/** Day with the highest performance in [fromDay, toDay] (inclusive, by `state.day`). Ties go to the earliest. */
export function peakDay(states: DayState[], fromDay: number, toDay: number): DayState {
  let best: DayState | null = null
  for (const s of states) {
    if (s.day < fromDay || s.day > toDay) continue
    if (best === null || s.performance > best.performance) best = s
  }
  if (best === null) throw new Error(`peakDay: no states between day ${fromDay} and ${toDay}`)
  return best
}

export type TaperMode = 'keep-training' | 'rest' | 'taper'

/** Share of normal session load kept during a taper. */
export const TAPER_FRACTION = 0.4

/**
 * Forecast from the end of a daily load history. Returns `horizonDays` states numbered from
 * `history.length` (the morning after the last logged day).
 *
 * - keep-training: repeats the last 7 days of the history.
 * - taper: the same weekly pattern at TAPER_FRACTION of the load.
 * - rest: no training.
 */
export function taperForecast(params: ModelParams, history: number[], horizonDays: number, mode: TaperMode): DayState[] {
  const n = history.length
  const scale = mode === 'rest' ? 0 : mode === 'taper' ? TAPER_FRACTION : 1
  const loads = history.slice()
  for (let i = 0; i < horizonDays; i++) {
    const src = n - 7 + (i % 7)
    loads.push(src >= 0 ? history[src] * scale : 0)
  }
  return runLoads(params, loads, n + horizonDays).slice(n)
}
