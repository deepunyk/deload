import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, simulate } from './model'
import { PROGRAMS, buildSchedule, missedWeekImpact } from './programs'

const program = (id: string) => PROGRAMS.find((p) => p.id === id)!

describe('PROGRAMS', () => {
  it('has the required programs with plain-language descriptions', () => {
    for (const id of ['steady', 'deload4', 'ramp-no-deload', 'twice-a-week']) {
      const p = program(id)
      expect(p.description.length).toBeGreaterThan(20)
    }
    expect(program('twice-a-week').trainingDays).toHaveLength(2)
  })

  it('deload4 builds ~8% a week for three weeks, then halves', () => {
    const p = program('deload4')
    expect(p.sessionLoad(1) / p.sessionLoad(0)).toBeCloseTo(1.08, 6)
    expect(p.sessionLoad(2) / p.sessionLoad(1)).toBeCloseTo(1.08, 6)
    expect(p.sessionLoad(3) / p.sessionLoad(0)).toBeCloseTo(0.5, 6)
    expect(p.sessionLoad(4)).toBeGreaterThan(p.sessionLoad(0))
  })
})

describe('buildSchedule', () => {
  it('lays sessions on training days and skips missed weeks', () => {
    const s = buildSchedule(program('steady'), { weeks: 3, missedWeeks: [1] })
    expect(s.map((x) => x.day)).toEqual([0, 2, 4, 14, 16, 18])
  })
})

describe('program comparison under DEFAULT_PARAMS', () => {
  const at = (id: string, day: number) => simulate(DEFAULT_PARAMS, buildSchedule(program(id), { weeks: 16 }), day + 1)[day].performance

  it('every program beats doing nothing; more weekly work wins long-term', () => {
    for (const p of PROGRAMS) expect(at(p.id, 84)).toBeGreaterThan(DEFAULT_PARAMS.p0)
    expect(at('steady', 84)).toBeGreaterThan(at('twice-a-week', 84))
  })

  it('deload4 beats steady at the end of week 12 (it ends on a deload week)', () => {
    expect(at('deload4', 84)).toBeGreaterThan(at('steady', 84))
  })

  it('honest limitation: ramp-no-deload beats deload4, because the model has no ceiling on load', () => {
    // The Banister model is linear in load: more total work always means more long-term fitness, and
    // nothing in it punishes an ever-growing load. So under these defaults "always add more" wins even
    // at the end of deload4's easy week.
    expect(at('ramp-no-deload', 84)).toBeGreaterThan(at('deload4', 84))
    expect(at('ramp-no-deload', 112)).toBeGreaterThan(at('deload4', 112))
  })
})

describe('missedWeekImpact', () => {
  const deload4 = program('deload4')

  it('a 1-week miss mid-block: fresher on return, then a dip, then recovery', () => {
    const r = missedWeekImpact(DEFAULT_PARAMS, deload4, 12, [5])
    expect(r.breakStartDay).toBe(35)
    expect(r.returnDay).toBe(42)
    // The model sheds fatigue faster than fitness, so the first day back is above "before"...
    expect(r.firstDayBack).toBeGreaterThan(r.before)
    // ...but once training resumes, fatigue returns on top of lost fitness.
    expect(r.trough).toBeLessThan(r.before)
    expect(r.troughDay).toBeGreaterThan(r.returnDay)
    expect(r.daysToRecover).not.toBeNull()
    expect(r.daysToRecover!).toBeGreaterThan(0)
    expect(r.daysToRecover!).toBeLessThan(6 * 7)
    expect(r.endGap).toBeLessThan(0)
    expect(r.missed).toHaveLength(85)
    expect(r.baseline).toHaveLength(85)
  })

  it('missing more weeks costs more by the end of the block', () => {
    const gaps = [[5], [5, 6], [5, 6, 7]].map((w) => missedWeekImpact(DEFAULT_PARAMS, deload4, 12, w).endGap)
    expect(gaps[1]).toBeLessThan(gaps[0])
    expect(gaps[2]).toBeLessThan(gaps[1])
  })

  it('no missed weeks means no impact', () => {
    const r = missedWeekImpact(DEFAULT_PARAMS, deload4, 12, [])
    expect(r.endGap).toBe(0)
    expect(r.daysToRecover).toBe(0)
  })
})
