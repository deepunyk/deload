// Program templates, calendar layout and the missed-week comparison.

import { simulate } from './model'
import type { DayState, MissedWeekImpact, ModelParams, ProgramSpec, ScheduleOptions, Session } from './types'

/** Load of a normal session in hard-set equivalents (about 4-5 hard working sets). */
const BASE_LOAD = 4

export const PROGRAMS: ProgramSpec[] = [
  {
    id: 'steady',
    name: 'Steady 3x/week',
    description: 'Three sessions a week (Mon, Wed, Fri), the same work every week, never a planned easy week.',
    trainingDays: [0, 2, 4],
    sessionLoad: () => BASE_LOAD,
  },
  {
    id: 'deload4',
    name: '3 weeks on, 1 easy',
    description:
      'Three sessions a week. Add about 8% more work each week for three weeks, then do half the work for a week. ' +
      'Each new 4-week block starts 5% above the last one.',
    trainingDays: [0, 2, 4],
    sessionLoad: (week) => {
      const blockBase = BASE_LOAD * (1 + 0.05 * Math.floor(week / 4))
      const phase = week % 4
      return phase === 3 ? blockBase * 0.5 : blockBase * 1.08 ** phase
    },
  },
  {
    id: 'ramp-no-deload',
    name: 'Always add more',
    description: 'Three sessions a week, about 5% more work every single week, no easy weeks.',
    trainingDays: [0, 2, 4],
    sessionLoad: (week) => BASE_LOAD * 1.05 ** week,
  },
  {
    id: 'twice-a-week',
    name: 'Twice a week',
    description: 'Two slightly longer sessions a week (Tue, Fri), the same work every week. Realistic when work is busy.',
    trainingDays: [1, 4],
    sessionLoad: () => BASE_LOAD * 1.25,
  },
]

/** Lays a program out on a calendar: day = week * 7 + training day. Missed weeks have no sessions. */
export function buildSchedule(program: ProgramSpec, opts: ScheduleOptions): Session[] {
  const missed = new Set(opts.missedWeeks ?? [])
  const sessions: Session[] = []
  for (let week = 0; week < opts.weeks; week++) {
    if (missed.has(week)) continue
    const load = program.sessionLoad(week)
    for (const d of [...program.trainingDays].sort((a, b) => a - b)) sessions.push({ day: week * 7 + d, load })
  }
  return sessions
}

/** Extra detail returned with the impact, for charts. */
export interface MissedWeekDetail extends MissedWeekImpact {
  /** First day of the break (Monday of the first missed week). */
  breakStartDay: number
  /** First day back (Monday after the last missed week). */
  returnDay: number
  troughDay: number
  /** States with the missed weeks, days 0..weeks*7 (the last entry is the morning after the plan). */
  missed: DayState[]
  /** Same plan with no missed weeks. */
  baseline: DayState[]
}

/** How many days after the break the trough is searched for. */
const TROUGH_WINDOW_AFTER_RETURN = 28

/**
 * Compares a plan with missed weeks against the same plan without them.
 *
 * Weeks are calendar weeks: the program does not pause, so week 6 is still week 6 of the plan after a
 * missed week 5. Definitions:
 * - before: performance on the morning the break starts (after all pre-break training).
 * - trough: lowest performance from the start of the break to 4 weeks after returning.
 * - firstDayBack: morning of the first day back, before training.
 * - daysToRecover: days from returnDay until performance is back to `before`, counted from the trough
 *   (0 if it never dropped below `before`, null if not within the plan).
 * - endGap: performance at the end of the plan minus the no-miss plan's (negative = lost).
 */
export function missedWeekImpact(params: ModelParams, program: ProgramSpec, weeks: number, missedWeeks: number[]): MissedWeekDetail {
  const days = weeks * 7 + 1
  const missedList = missedWeeks.filter((w) => w >= 0 && w < weeks)
  const baseline = simulate(params, buildSchedule(program, { weeks }), days)
  const missed = simulate(params, buildSchedule(program, { weeks, missedWeeks: missedList }), days)
  const end = days - 1
  if (missedList.length === 0) {
    const p = baseline[end].performance
    return { before: p, trough: p, firstDayBack: p, daysToRecover: 0, endGap: 0, breakStartDay: end, returnDay: end, troughDay: end, missed, baseline }
  }
  const breakStartDay = Math.min(...missedList) * 7
  const returnDay = Math.min((Math.max(...missedList) + 1) * 7, end)
  const before = missed[breakStartDay].performance
  const windowEnd = Math.min(returnDay + TROUGH_WINDOW_AFTER_RETURN, end)
  let troughDay = breakStartDay
  for (let d = breakStartDay; d <= windowEnd; d++) if (missed[d].performance < missed[troughDay].performance) troughDay = d
  const trough = missed[troughDay].performance
  let daysToRecover: number | null = 0
  if (trough < before) {
    daysToRecover = null
    for (let d = troughDay; d <= end; d++) {
      if (missed[d].performance >= before) {
        daysToRecover = d - returnDay
        break
      }
    }
  }
  return {
    before,
    trough,
    firstDayBack: missed[returnDay].performance,
    daysToRecover,
    endGap: missed[end].performance - baseline[end].performance,
    breakStartDay,
    returnDay,
    troughDay,
    missed,
    baseline,
  }
}
