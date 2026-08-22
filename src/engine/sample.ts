// Synthetic Hevy export for one lifter, generated from known model parameters.
//
// 26 weeks from Monday 2026-02-02, sessions Mon/Wed/Fri:
//   Mon: squat + bench, Wed: deadlift + bench, Fri: squat + bench.
// 4-week rhythm: three building weeks, then an easy week (fewer, lighter sets).
// Weeks 16-17 (late August, month 4) are a two-week break, noted in the workout descriptions.
//
// Each day, the lifter's true e1RM is the model's morning-of performance under SAMPLE_TRUE_PARAMS,
// driven by the loads of the sets actually written (computed exactly as buildLiftSeries does), plus
// day-to-day readiness noise. The top set is logged with RPE; back-off sets are not. Warmups are
// included (set_type "warmup") so importers must skip them.

import { createRng } from './rng'
import { addDays, sessionLoad } from './series'
import type { ModelParams } from './types'

export const SAMPLE_LIFTS = ['Squat (Barbell)', 'Bench Press (Barbell)', 'Deadlift (Barbell)'] as const

/** True parameters behind sampleLogCsv, per exercise title. */
export const SAMPLE_TRUE_PARAMS: Record<string, ModelParams> = {
  'Squat (Barbell)': { p0: 140, k1: 0.6, k2: 1.5, tau1: 45, tau2: 8 },
  'Bench Press (Barbell)': { p0: 95, k1: 0.3, k2: 0.75, tau1: 38, tau2: 6 },
  'Deadlift (Barbell)': { p0: 170, k1: 0.9, k2: 2.2, tau1: 50, tau2: 9 },
}

export const SAMPLE_START_DATE = '2026-02-02'
export const SAMPLE_WEEKS = 26
export const SAMPLE_BREAK_WEEKS = [16, 17]
/** Day-to-day readiness noise on the true e1RM (standard deviation as a fraction). */
export const SAMPLE_NOISE = 0.015

const DAY_PLAN: Record<number, { title: string; lifts: string[] }> = {
  0: { title: 'Full Body A', lifts: ['Squat (Barbell)', 'Bench Press (Barbell)'] },
  2: { title: 'Full Body B', lifts: ['Deadlift (Barbell)', 'Bench Press (Barbell)'] },
  4: { title: 'Full Body C', lifts: ['Squat (Barbell)', 'Bench Press (Barbell)'] },
}

const round25 = (x: number) => Math.round(x / 2.5) * 2.5
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const hevyTime = (iso: string, hh: number, mm: number) =>
  `${+iso.slice(8, 10)} ${MONTH_NAMES[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

interface LiftState {
  params: ModelParams
  fitness: number
  fatigue: number
  lastDay: number
}

/** A ~6-month Hevy CSV for squat, bench and deadlift. Deterministic per seed. */
export function sampleLogCsv(seed = 7, noise = SAMPLE_NOISE): string {
  const rng = createRng(seed)
  const header = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe'
  const lines = [header]
  const state = new Map<string, LiftState>(
    SAMPLE_LIFTS.map((l) => [l, { params: SAMPLE_TRUE_PARAMS[l], fitness: 0, fatigue: 0, lastDay: 0 }]),
  )

  for (let week = 0; week < SAMPLE_WEEKS; week++) {
    if (SAMPLE_BREAK_WEEKS.includes(week)) continue
    const phase = week % 4
    const easy = phase === 3
    // Target load per lift-session in hard-set equivalents; each block starts a little higher.
    const target = easy ? 1.8 : (3.2 + 0.4 * phase) * (1 + 0.04 * Math.floor(week / 4))
    for (const [dowStr, plan] of Object.entries(DAY_PLAN)) {
      const day = week * 7 + Number(dowStr)
      const date = addDays(SAMPLE_START_DATE, day)
      const startH = 18 + Math.floor(rng.next() * 2)
      const startM = Math.floor(rng.next() * 12) * 5
      const start = hevyTime(date, startH, startM)
      const end = hevyTime(date, startH + 1, startM)
      let description = ''
      if (week === SAMPLE_BREAK_WEEKS[0] - 1 && Number(dowStr) === 4) description = 'Last one before two weeks off: release crunch, then travel'
      if (week === SAMPLE_BREAK_WEEKS[SAMPLE_BREAK_WEEKS.length - 1] + 1 && Number(dowStr) === 0) description = 'Back after a two-week break'
      if (easy && Number(dowStr) === 0) description = description || 'Deload week'

      for (const lift of plan.lifts) {
        const s = state.get(lift)!
        // Advance the true model to this morning.
        const gap = day - s.lastDay
        s.fitness *= Math.exp(-gap / s.params.tau1)
        s.fatigue *= Math.exp(-gap / s.params.tau2)
        s.lastDay = day
        const truth = s.params.p0 + s.params.k1 * s.fitness - s.params.k2 * s.fatigue
        const today = truth * (1 + noise * rng.normal())

        const reps = 3 + Math.floor(rng.next() * 6)
        const rpe = easy ? 6 : 7 + Math.floor(rng.next() * 3) * 0.5 + (phase === 2 ? 0.5 : 0)
        const top = round25(today / (1 + (reps + 10 - rpe) / 30))
        const backoff = round25(top * 0.9)
        const topLoad = (reps * (top / today)) / 5
        const backoffLoad = (reps * (backoff / today)) / 5
        const nBackoff = Math.max(1, Math.min(6, Math.round((target - topLoad) / backoffLoad)))

        const rows: { type: string; w: number; r: number; rpe?: number }[] = [
          { type: 'warmup', w: round25(top * 0.5), r: 8 },
          { type: 'warmup', w: round25(top * 0.75), r: 3 },
          { type: 'normal', w: top, r: reps, rpe },
        ]
        for (let k = 0; k < nBackoff; k++) rows.push({ type: 'normal', w: backoff, r: reps })
        rows.forEach((row, idx) => {
          lines.push(
            [plan.title, start, end, description, lift, '', '', String(idx), row.type, String(row.w), String(row.r), '', '', row.rpe === undefined ? '' : String(row.rpe)]
              .map(quote)
              .join(','),
          )
        })

        // Apply today's load exactly as the importer will measure it.
        const { load } = sessionLoad(rows.filter((r) => r.type === 'normal').map((r) => ({ weightKg: r.w, reps: r.r, rpe: r.rpe })))
        s.fitness += load
        s.fatigue += load
      }
    }
  }
  return lines.join('\n') + '\n'
}
