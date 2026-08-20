// Engine contract for Deload. Pure TypeScript, no DOM or React.
//
// Model: Banister impulse-response (fitness-fatigue).
//   performance(t) = p0 + k1 * fitness(t) - k2 * fatigue(t)
//   fitness(t) = sum over sessions s < t of load(s) * exp(-(t - s) / tau1)
//   fatigue(t) = sum over sessions s < t of load(s) * exp(-(t - s) / tau2)
// Time is in whole days (day 0 = first day of the plan or log).
// "load" is a training impulse in arbitrary units; Deload uses
// "hard-set equivalents": sum over working sets of reps * (weight / e1RM) / 5, roughly
// one hard set of 5 near a true 5RM counts as ~0.86 units.

export interface ModelParams {
  /** Baseline performance with no training history (e.g. e1RM in kg). */
  p0: number
  /** Gain of the fitness component (performance units per load unit). */
  k1: number
  /** Gain of the fatigue component. */
  k2: number
  /** Fitness decay time constant in days (slow). */
  tau1: number
  /** Fatigue decay time constant in days (fast). */
  tau2: number
}

export interface Session {
  day: number
  load: number
}

export interface DayState {
  day: number
  /** Load trained on this day (0 for rest days). */
  load: number
  fitness: number
  fatigue: number
  /** Model performance on the morning of this day, before that day's training. */
  performance: number
}

/** A training program template the simulator can lay out on a calendar. */
export interface ProgramSpec {
  id: string
  name: string
  description: string
  /** Training days within a 7-day week, 0 = Monday. */
  trainingDays: number[]
  /** Load of one session in a given week (0-based week index). Deloads live here. */
  sessionLoad: (week: number) => number
}

export interface ScheduleOptions {
  weeks: number
  /** 0-based week indexes with no training at all (on-call, travel, sick). */
  missedWeeks?: number[]
}

/** One logged working set, normalized from Strong / Hevy / plain CSV. */
export interface LoggedSet {
  /** ISO date, YYYY-MM-DD (local date of the workout). */
  date: string
  exercise: string
  weightKg: number
  reps: number
  rpe?: number
}

export interface ParseResult {
  sets: LoggedSet[]
  format: 'strong' | 'hevy' | 'simple'
  /** Rows skipped (warmups, cardio, bodyweight-only, malformed), with reasons. */
  skipped: { row: number; reason: string }[]
}

/** Daily series for one lift built from a log, ready for fitting. */
export interface LiftSeries {
  exercise: string
  startDate: string
  /** Training load per day, index = day since startDate. */
  loads: number[]
  /** Observed best e1RM on days the lift was trained (day, value). */
  observations: { day: number; e1rm: number }[]
}

export interface FitResult {
  params: ModelParams
  /** Root-mean-square error of the fit, in performance units. */
  rmse: number
  /** Coefficient of determination on the observations. */
  r2: number
  /** Number of observations used. */
  n: number
}

export interface MissedWeekImpact {
  /** Performance the day before the break. */
  before: number
  /** Lowest performance during or right after the break. */
  trough: number
  /** Performance on the first day back. */
  firstDayBack: number
  /** Days after returning until performance is back to `before` (null if never in horizon). */
  daysToRecover: number | null
  /** Performance difference at the end of the horizon vs. a plan with no missed weeks. */
  endGap: number
}
