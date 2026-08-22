import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, halfLife, peakDay, predictSeries, simulate, taperForecast } from './model'
import { PROGRAMS, buildSchedule } from './programs'
import { createRng } from './rng'
import type { ModelParams, Session } from './types'

/** Direct sum-of-exponentials definition from types.ts, O(days * sessions). */
function bruteForce(p: ModelParams, sessions: Session[], day: number) {
  let fitness = 0
  let fatigue = 0
  for (const s of sessions) {
    if (s.day >= day) continue
    fitness += s.load * Math.exp(-(day - s.day) / p.tau1)
    fatigue += s.load * Math.exp(-(day - s.day) / p.tau2)
  }
  return { fitness, fatigue, performance: p.p0 + p.k1 * fitness - p.k2 * fatigue }
}

describe('simulate', () => {
  it('matches the brute-force sum of exponentials', () => {
    const rng = createRng(11)
    const sessions: Session[] = []
    for (let d = 0; d < 200; d++) if (rng.next() < 0.45) sessions.push({ day: d, load: 1 + rng.next() * 6 })
    sessions.push({ day: 50, load: 2 }) // two sessions on one day add up
    const p: ModelParams = { p0: 80, k1: 0.5, k2: 1.3, tau1: 37, tau2: 5.5 }
    const states = simulate(p, sessions, 220)
    expect(states).toHaveLength(220)
    for (const s of states) {
      const b = bruteForce(p, sessions, s.day)
      expect(s.fitness).toBeCloseTo(b.fitness, 9)
      expect(s.fatigue).toBeCloseTo(b.fatigue, 9)
      expect(s.performance).toBeCloseTo(b.performance, 9)
    }
  })

  it('reports morning-of performance: a session changes the next day, not its own', () => {
    const s = simulate(DEFAULT_PARAMS, [{ day: 3, load: 4 }], 6)
    expect(s[3].performance).toBe(DEFAULT_PARAMS.p0)
    expect(s[3].load).toBe(4)
    expect(s[4].performance).toBeLessThan(DEFAULT_PARAMS.p0)
  })

  it('predictSeries equals simulate on the same daily loads', () => {
    const loads = [4, 0, 4, 0, 4, 0, 0, 5, 0, 5]
    const a = predictSeries(DEFAULT_PARAMS, loads)
    const b = simulate(DEFAULT_PARAMS, loads.map((load, day) => ({ day, load })), loads.length)
    expect(a).toEqual(b)
  })
})

describe('DEFAULT_PARAMS', () => {
  it('a steady 3x/week program of 4 units adds 8-15% over 12 weeks', () => {
    const steady = PROGRAMS.find((p) => p.id === 'steady')!
    const s = simulate(DEFAULT_PARAMS, buildSchedule(steady, { weeks: 12 }), 85)
    const gain = s[84].performance / DEFAULT_PARAMS.p0 - 1
    expect(gain).toBeGreaterThan(0.08)
    expect(gain).toBeLessThan(0.15)
  })

  it('one session costs performance for about a week before it pays off', () => {
    const s = simulate(DEFAULT_PARAMS, [{ day: 0, load: 4 }], 30)
    const firstPositive = s.findIndex((x) => x.day > 0 && x.performance > DEFAULT_PARAMS.p0)
    const { k1, k2, tau1, tau2 } = DEFAULT_PARAMS
    expect(firstPositive).toBe(Math.ceil(Math.log(k2 / k1) / (1 / tau2 - 1 / tau1)))
    expect(firstPositive).toBeGreaterThanOrEqual(6)
    expect(firstPositive).toBeLessThanOrEqual(10)
  })

  it('halfLife is tau * ln 2', () => {
    expect(halfLife(42)).toBeCloseTo(29.11, 2)
    expect(halfLife(7)).toBeCloseTo(4.85, 2)
  })
})

describe('peakDay', () => {
  it('finds the best day inside the window, earliest on ties', () => {
    const states = predictSeries({ p0: 0, k1: 0, k2: 0, tau1: 2, tau2: 1 }, new Array(10).fill(0)).map((s, i) => ({
      ...s,
      performance: [1, 5, 3, 9, 2, 9, 1, 0, 0, 20][i],
    }))
    expect(peakDay(states, 0, 8).day).toBe(3)
    expect(peakDay(states, 4, 8).day).toBe(5)
    expect(peakDay(states, 0, 9).day).toBe(9)
    expect(() => peakDay(states, 20, 30)).toThrow()
  })
})

describe('taperForecast', () => {
  const steady = PROGRAMS.find((p) => p.id === 'steady')!
  const history = Array.from(simulate(DEFAULT_PARAMS, buildSchedule(steady, { weeks: 8 }), 56), (s) => s.load)

  it('continues from the end of the history', () => {
    const keep = taperForecast(DEFAULT_PARAMS, history, 21, 'keep-training')
    expect(keep).toHaveLength(21)
    expect(keep[0].day).toBe(56)
    // keep-training repeats the last week's Mon/Wed/Fri pattern
    expect(keep.slice(0, 7).map((s) => s.load)).toEqual(history.slice(49, 56))
    const full = simulate(DEFAULT_PARAMS, buildSchedule(steady, { weeks: 11 }), 77)
    expect(keep[20].performance).toBeCloseTo(full[76].performance, 9)
  })

  it('resting or tapering peaks above where training straight through would be', () => {
    const keep = taperForecast(DEFAULT_PARAMS, history, 28, 'keep-training')
    const rest = taperForecast(DEFAULT_PARAMS, history, 28, 'rest')
    const taper = taperForecast(DEFAULT_PARAMS, history, 28, 'taper')
    const restPeak = peakDay(rest, 56, 83)
    const taperPeak = peakDay(taper, 56, 83)
    expect(restPeak.performance).toBeGreaterThan(peakDay(keep, 56, 69).performance)
    expect(taperPeak.performance).toBeGreaterThan(peakDay(keep, 56, 69).performance)
    // The rest peak comes after fatigue has mostly cleared but before fitness has decayed much.
    expect(restPeak.day - 56).toBeGreaterThan(5)
    expect(restPeak.day - 56).toBeLessThan(21)
    expect(taper.every((s) => s.load === 0 || Math.abs(s.load - 4 * 0.4) < 1e-12)).toBe(true)
  })
})
