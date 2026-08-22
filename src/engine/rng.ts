// Small seeded PRNG plus the distributions the simulation needs. No dependencies.

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number
  /** Exponential with the given mean. */
  exponential(mean: number): number
  /** Standard normal (Box-Muller). */
  normal(): number
  /** Lognormal with the given mean and coefficient of variation (stddev / mean). */
  lognormal(mean: number, cv: number): number
}

/** mulberry32: 32-bit state, fast, good enough statistical quality for simulation. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0
  let spareNormal: number | null = null

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const normal = (): number => {
    if (spareNormal !== null) {
      const z = spareNormal
      spareNormal = null
      return z
    }
    // 1 - next() is in (0, 1], so the log is finite.
    const r = Math.sqrt(-2 * Math.log(1 - next()))
    const theta = 2 * Math.PI * next()
    spareNormal = r * Math.sin(theta)
    return r * Math.cos(theta)
  }

  return {
    next,
    normal,
    exponential: (mean) => -mean * Math.log(1 - next()),
    lognormal: (mean, cv) => {
      // For lognormal(mu, sigma): mean = exp(mu + sigma^2/2), cv^2 = exp(sigma^2) - 1.
      const sigma2 = Math.log(1 + cv * cv)
      const mu = Math.log(mean) - sigma2 / 2
      return Math.exp(mu + Math.sqrt(sigma2) * normal())
    },
  }
}
