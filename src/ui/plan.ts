import { buildSchedule, missedWeekImpact, simulate } from '../engine'
import type { DayState, MissedWeekImpact, ModelParams, ProgramSpec } from '../engine'

export type Reason = 'on-call' | 'travel' | 'sick'
export const REASONS: Reason[] = ['on-call', 'travel', 'sick']
export type MissedMap = Record<number, Reason>

export interface Run {
  /** First missed week (0-based). */
  start: number
  /** Week after the run (exclusive). */
  end: number
  reason: Reason | 'mixed'
}

export interface Plan {
  days: number
  missedWeeks: number[]
  runs: Run[]
  states: DayState[]
  ghost: DayState[] | null
  impact: MissedWeekImpact | null
  loads: number[]
  /** Weeks whose session load drops versus the week before (program deloads). */
  deloadWeeks: number[]
}

/** Contiguous runs of missed weeks. */
export function runsOf(missed: MissedMap, weeks: number): Run[] {
  const ws = Object.keys(missed).map(Number).filter((w) => w < weeks).sort((a, b) => a - b)
  const runs: Run[] = []
  for (const w of ws) {
    const last = runs[runs.length - 1]
    if (last && last.end === w) {
      last.end = w + 1
      if (last.reason !== missed[w]) last.reason = 'mixed'
    } else runs.push({ start: w, end: w + 1, reason: missed[w] })
  }
  return runs
}

export function programDeloads(program: ProgramSpec, weeks: number): number[] {
  const out: number[] = []
  for (let w = 1; w < weeks; w++) if (program.sessionLoad(w) < program.sessionLoad(w - 1) * 0.8) out.push(w)
  return out
}

export function computePlan(params: ModelParams, program: ProgramSpec, weeks: number, missed: MissedMap): Plan {
  const days = weeks * 7
  const runs = runsOf(missed, weeks)
  const missedWeeks = runs.flatMap((r) => Array.from({ length: r.end - r.start }, (_, i) => r.start + i))
  const states = simulate(params, buildSchedule(program, { weeks, missedWeeks }), days)
  const ghost = missedWeeks.length ? simulate(params, buildSchedule(program, { weeks }), days) : null
  const impact = missedWeeks.length ? missedWeekImpact(params, program, weeks, missedWeeks) : null
  return { days, missedWeeks, runs, states, ghost, impact, loads: states.map((s) => s.load), deloadWeeks: programDeloads(program, weeks) }
}
