// Turning logged sets into per-lift daily load and e1RM series.

import { e1rm } from './e1rm'
import type { LiftSeries, LoggedSet } from './types'

const MS_PER_DAY = 86_400_000

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY)
}

/** YYYY-MM-DD plus n days. */
export function addDays(iso: string, n: number): string {
  return new Date(toUtc(iso) + n * MS_PER_DAY).toISOString().slice(0, 10)
}

/** Lifts in a log, most-trained first. `sessions` counts distinct dates. */
export function listLifts(sets: LoggedSet[]): { exercise: string; sessions: number; firstDate: string; lastDate: string }[] {
  const byLift = new Map<string, { dates: Set<string>; first: string; last: string }>()
  for (const s of sets) {
    const cur = byLift.get(s.exercise)
    if (!cur) byLift.set(s.exercise, { dates: new Set([s.date]), first: s.date, last: s.date })
    else {
      cur.dates.add(s.date)
      if (s.date < cur.first) cur.first = s.date
      if (s.date > cur.last) cur.last = s.date
    }
  }
  return [...byLift.entries()]
    .map(([exercise, v]) => ({ exercise, sessions: v.dates.size, firstDate: v.first, lastDate: v.last }))
    .sort((a, b) => b.sessions - a.sessions || a.exercise.localeCompare(b.exercise))
}

/**
 * Load of one day's sets of a lift, in "hard-set equivalents":
 *   sum over sets of reps * (weight / bestE1rm) / 5
 * where bestE1rm is the day's best e1RM for that lift. A set of 5 at a true 5RM counts as about 0.86;
 * lighter or shorter sets count proportionally less. Returns the load and the best e1RM (null if no
 * set gives an estimate, e.g. all sets above 12 reps).
 */
export function sessionLoad(sets: Pick<LoggedSet, 'weightKg' | 'reps' | 'rpe'>[], fallbackE1rm?: number): { load: number; best: number | null } {
  let best: number | null = null
  for (const s of sets) {
    const e = e1rm(s.weightKg, s.reps, s.rpe)
    if (e !== null && (best === null || e > best)) best = e
  }
  const ref = best ?? fallbackE1rm
  if (ref === undefined) return { load: 0, best: null }
  let load = 0
  for (const s of sets) load += (s.reps * (s.weightKg / ref)) / 5
  return { load, best }
}

/**
 * Daily series for one lift, from its first logged day to its last. Load on a day is `sessionLoad`;
 * the observation is the best e1RM that day. Days with only high-rep sets use the last known e1RM as
 * the reference for load and add no observation.
 */
export function buildLiftSeries(sets: LoggedSet[], exercise: string): LiftSeries {
  const mine = sets.filter((s) => s.exercise === exercise)
  if (mine.length === 0) return { exercise, startDate: '', loads: [], observations: [] }
  const byDate = new Map<string, LoggedSet[]>()
  for (const s of mine) {
    const list = byDate.get(s.date)
    if (list) list.push(s)
    else byDate.set(s.date, [s])
  }
  const dates = [...byDate.keys()].sort()
  const startDate = dates[0]
  const loads = new Array<number>(daysBetween(startDate, dates[dates.length - 1]) + 1).fill(0)
  const observations: LiftSeries['observations'] = []
  let lastBest: number | undefined
  for (const date of dates) {
    const day = daysBetween(startDate, date)
    const { load, best } = sessionLoad(byDate.get(date)!, lastBest)
    loads[day] += load
    if (best !== null) {
      observations.push({ day, e1rm: best })
      lastBest = best
    }
  }
  return { exercise, startDate, loads, observations }
}
