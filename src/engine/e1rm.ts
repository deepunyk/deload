// Estimated one-rep max.

/** Above this many reps, rep-max formulas get unreliable, so the set is not used as a strength estimate. */
export const MAX_E1RM_REPS = 12

/**
 * Epley estimate: weight * (1 + reps / 30), with 1 rep returning the weight itself.
 * With an RPE, reps-in-reserve are added: effective reps = reps + (10 - rpe).
 * Returns null for reps > 12, reps < 1, non-positive weight or an RPE outside 1-10.
 */
export function e1rm(weightKg: number, reps: number, rpe?: number): number | null {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null
  if (!Number.isFinite(reps) || reps < 1 || reps > MAX_E1RM_REPS) return null
  let effective = reps
  if (rpe !== undefined) {
    if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10) return null
    effective = reps + (10 - rpe)
  }
  if (effective <= 1) return weightKg
  return weightKg * (1 + effective / 30)
}
