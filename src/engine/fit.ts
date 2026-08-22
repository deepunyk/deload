// Fitting the Banister model to one lift's history.
//
// For fixed (tau1, tau2) the model  y = p0 + k1 * F(tau1) - k2 * G(tau2)  is linear in (p0, k1, k2),
// so those are solved exactly by least squares (3x3 normal equations, with k1, k2 >= 0 enforced by
// checking every active set). The time constants are found by a grid search over
// tau1 in [10, 80], tau2 in [2, 20] with tau2 < tau1, then refined with Nelder-Mead on the profiled error.

import type { FitResult, LiftSeries, ModelParams } from './types'

export const TAU1_RANGE: [number, number] = [10, 80]
export const TAU2_RANGE: [number, number] = [2, 20]
/** Minimum gap between tau1 and tau2, so the two components stay distinguishable. */
const MIN_TAU_GAP = 1
const MIN_OBSERVATIONS = 6

/** Morning-of impulse-response values on the given days: sum over s < day of load(s) * exp(-(day - s)/tau). */
function response(loads: number[], tau: number, days: number[]): Float64Array {
  const out = new Float64Array(days.length)
  const decay = Math.exp(-1 / tau)
  let acc = 0
  let j = 0
  const last = days.length ? days[days.length - 1] : -1
  for (let day = 0; day <= last && j < days.length; day++) {
    while (j < days.length && days[j] === day) out[j++] = acc
    acc = (acc + (day < loads.length ? loads[day] : 0)) * decay
  }
  return out
}

/** Solves A x = b (small dense system) by Gaussian elimination; null if singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    const scale = Math.max(1, Math.abs(M[c][c]), ...M[c].map(Math.abs))
    if (Math.abs(M[p][c]) < 1e-12 * scale) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n]
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]
    x[r] = s / M[r][r]
  }
  return x
}

interface Stats {
  n: number
  sy: number
  syy: number
  sF: number
  sFF: number
  sFy: number
  sG: number
  sGG: number
  sGy: number
  sFG: number
}

/** Columns 1, F, -G; coefficients p0, k1, k2. */
const ACTIVE_SETS = [[0, 1, 2], [0, 1], [0, 2], [0]]

/**
 * Strength of the noise-scaled ridge penalty on k1 and k2 (see fitModel). Without it, noisy data often
 * fits best with two huge, nearly identical exponentials that cancel (k1 ~ k2 ~ 10x the truth, tau2
 * pinned at its upper bound): a known failure of unconstrained Banister fits.
 */
export const DEFAULT_RIDGE = 5

/**
 * Least squares for (p0, k1, k2) with k1, k2 >= 0, from sufficient statistics, plus the penalty
 * ridge * n * (mean(F)^2 * k1^2 + mean(G)^2 * k2^2). `sse` is the data error, `obj` the penalized one.
 */
function linearFit(s: Stats, ridge: number): { coef: [number, number, number]; sse: number; obj: number } {
  const lam1 = (ridge * s.sF * s.sF) / s.n
  const lam2 = (ridge * s.sG * s.sG) / s.n
  const A = [
    [s.n, s.sF, -s.sG],
    [s.sF, s.sFF, -s.sFG],
    [-s.sG, -s.sFG, s.sGG],
  ]
  const P = [
    [s.n, s.sF, -s.sG],
    [s.sF, s.sFF + lam1, -s.sFG],
    [-s.sG, -s.sFG, s.sGG + lam2],
  ]
  const c = [s.sy, s.sFy, -s.sGy]
  let best: { coef: [number, number, number]; sse: number; obj: number } | null = null
  for (const set of ACTIVE_SETS) {
    const x = solve(
      set.map((i) => set.map((j) => P[i][j])),
      set.map((i) => c[i]),
    )
    if (!x) continue
    const coef: [number, number, number] = [0, 0, 0]
    set.forEach((i, k) => (coef[i] = x[k]))
    if (coef[1] < 0 || coef[2] < 0) continue
    let quad = 0
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) quad += coef[i] * A[i][j] * coef[j]
    const sse = Math.max(0, s.syy - 2 * (coef[0] * c[0] + coef[1] * c[1] + coef[2] * c[2]) + quad)
    const obj = sse + lam1 * coef[1] ** 2 + lam2 * coef[2] ** 2
    if (!best || obj < best.obj) best = { coef, sse, obj }
    // The unconstrained solution is optimal whenever it is feasible.
    if (set.length === 3) break
  }
  const flat = s.syy - (s.sy * s.sy) / s.n
  return best ?? { coef: [s.sy / s.n, 0, 0], sse: flat, obj: flat }
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
const sum = (a: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return s
}

const range = (lo: number, hi: number, step: number) => {
  const out: number[] = []
  for (let x = lo; x <= hi + 1e-9; x += step) out.push(+x.toFixed(6))
  return out
}

export interface FitOptions {
  /**
   * Ridge strength relative to the noise (default DEFAULT_RIDGE; 0 = plain least squares). The penalty
   * on k1, k2 is ridge * (sigma / mean(y))^2 * n * mean(F)^2 * k1^2 (same for k2 with G), where sigma is
   * the residual noise of an unpenalized first pass. So noise-free data is fit exactly, and the noisier
   * the data the harder the fit is pulled away from the cancelling-exponentials solution.
   */
  ridge?: number
}

/**
 * Fits p0, k1, k2, tau1, tau2 to a lift series. Throws if there are fewer than 6 observations.
 * Two passes of about 5,000 grid points plus a short Nelder-Mead; a year of data fits in tens of ms.
 */
export function fitModel(series: LiftSeries, opts: FitOptions = {}): FitResult {
  const obs = [...series.observations].sort((a, b) => a.day - b.day)
  if (obs.length < MIN_OBSERVATIONS) throw new Error(`Need at least ${MIN_OBSERVATIONS} days with an e1RM to fit, got ${obs.length}`)
  const days = obs.map((o) => o.day)
  const y = Float64Array.from(obs.map((o) => o.e1rm))
  const n = y.length
  const sy = sum(y)
  const syy = dot(y, y)

  const featureStats = (tau: number) => {
    const v = response(series.loads, tau, days)
    return { v, s: sum(v), ss: dot(v, v), sy: dot(v, y) }
  }
  const statsFor = (f: ReturnType<typeof featureStats>, g: ReturnType<typeof featureStats>): Stats => ({
    n,
    sy,
    syy,
    sF: f.s,
    sFF: f.ss,
    sFy: f.sy,
    sG: g.s,
    sGG: g.ss,
    sGy: g.sy,
    sFG: dot(f.v, g.v),
  })

  const tau1s = range(TAU1_RANGE[0], TAU1_RANGE[1], 1)
  const tau2s = range(TAU2_RANGE[0], TAU2_RANGE[1], 0.25)
  const F = tau1s.map(featureStats)
  const G = tau2s.map(featureStats)

  const search = (ridge: number) => {
    let best = { tau1: tau1s[0], tau2: tau2s[0], obj: Infinity }
    for (let i = 0; i < tau1s.length; i++) {
      for (let j = 0; j < tau2s.length; j++) {
        if (tau2s[j] > tau1s[i] - MIN_TAU_GAP) continue
        const { obj } = linearFit(statsFor(F[i], G[j]), ridge)
        if (obj < best.obj) best = { tau1: tau1s[i], tau2: tau2s[j], obj }
      }
    }
    // Nelder-Mead refinement on the profiled error.
    const objective = ([t1, t2]: number[]) => {
      if (t1 < TAU1_RANGE[0] || t1 > TAU1_RANGE[1] || t2 < TAU2_RANGE[0] || t2 > TAU2_RANGE[1] || t2 > t1 - MIN_TAU_GAP) return Infinity
      return linearFit(statsFor(featureStats(t1), featureStats(t2)), ridge).obj
    }
    const [tau1, tau2] = nelderMead(objective, [best.tau1, best.tau2], [0.5, 0.125])
    return { tau1, tau2, fit: linearFit(statsFor(featureStats(tau1), featureStats(tau2)), ridge) }
  }

  let result = search(0)
  const ridgeStrength = opts.ridge ?? DEFAULT_RIDGE
  if (ridgeStrength > 0) {
    const sigma2 = result.fit.sse / Math.max(1, n - 5)
    const ybar = sy / n
    const scaled = (ridgeStrength * sigma2) / (ybar * ybar)
    if (scaled > 0) result = search(scaled)
  }

  const { tau1, tau2, fit } = result
  const params: ModelParams = { p0: fit.coef[0], k1: fit.coef[1], k2: fit.coef[2], tau1, tau2 }
  const sst = syy - (sy * sy) / n
  return { params, rmse: Math.sqrt(fit.sse / n), r2: sst > 0 ? 1 - fit.sse / sst : 0, n }
}

/** Minimal Nelder-Mead for a handful of dimensions. */
function nelderMead(f: (x: number[]) => number, start: number[], step: number[], maxIter = 400, tol = 1e-7): number[] {
  const dim = start.length
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + step[i] : v)))].map((x) => ({ x, f: f(x) }))
  for (let iter = 0; iter < maxIter; iter++) {
    simplex.sort((a, b) => a.f - b.f)
    const size = Math.max(...simplex.slice(1).map((p) => Math.max(...p.x.map((v, i) => Math.abs(v - simplex[0].x[i])))))
    if (size < tol) break
    const centroid = start.map((_, i) => simplex.slice(0, dim).reduce((s, p) => s + p.x[i], 0) / dim)
    const worst = simplex[dim]
    const along = (t: number) => centroid.map((c, i) => c + t * (worst.x[i] - c))
    const r = along(-1)
    const fr = f(r)
    if (fr < simplex[0].f) {
      const e = along(-2)
      const fe = f(e)
      simplex[dim] = fe < fr ? { x: e, f: fe } : { x: r, f: fr }
    } else if (fr < simplex[dim - 1].f) {
      simplex[dim] = { x: r, f: fr }
    } else {
      const c = fr < worst.f ? along(-0.5) : along(0.5)
      const fc = f(c)
      if (fc < Math.min(fr, worst.f)) simplex[dim] = { x: c, f: fc }
      else {
        const b = simplex[0].x
        simplex = simplex.map((p, k) => (k === 0 ? p : { x: p.x.map((v, i) => b[i] + 0.5 * (v - b[i])), f: 0 })).map((p, k) => (k === 0 ? p : { x: p.x, f: f(p.x) }))
      }
    }
  }
  simplex.sort((a, b) => a.f - b.f)
  return simplex[0].x
}
