import { describe, expect, it } from 'vitest'
import { e1rm } from './e1rm'

describe('e1rm', () => {
  it('Epley known values', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.667, 3)
    expect(e1rm(100, 10)).toBeCloseTo(133.333, 3)
    expect(e1rm(140, 3)).toBeCloseTo(154, 6)
    expect(e1rm(100, 1)).toBe(100)
  })

  it('adds reps in reserve when RPE is given', () => {
    expect(e1rm(100, 5, 8)).toBeCloseTo(100 * (1 + 7 / 30), 6)
    expect(e1rm(100, 5, 10)).toBeCloseTo(e1rm(100, 5)!, 9)
    expect(e1rm(100, 1, 10)).toBe(100)
    expect(e1rm(100, 1, 9)).toBeCloseTo(100 * (1 + 2 / 30), 6)
  })

  it('rejects unreliable or bad input', () => {
    expect(e1rm(60, 13)).toBeNull()
    expect(e1rm(60, 0)).toBeNull()
    expect(e1rm(0, 5)).toBeNull()
    expect(e1rm(-20, 5)).toBeNull()
    expect(e1rm(Number.NaN, 5)).toBeNull()
    expect(e1rm(100, 5, 11)).toBeNull()
    expect(e1rm(100, 12)).toBeCloseTo(140, 6)
  })
})
