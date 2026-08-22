import { describe, expect, it } from 'vitest'
import { parseDate, parseLog, splitCsv } from './parse'
import { buildLiftSeries, listLifts } from './series'

describe('splitCsv', () => {
  it('handles quotes, escaped quotes, embedded delimiters and newlines, CRLF and BOM', () => {
    const rows = splitCsv('﻿a,"b,c","say ""hi""","line1\nline2"\r\n1,2,3,4\n', ',')
    expect(rows).toEqual([
      ['a', 'b,c', 'say "hi"', 'line1\nline2'],
      ['1', '2', '3', '4'],
    ])
  })
})

describe('parseDate', () => {
  it('reads ISO, Strong, Hevy and US-style dates', () => {
    expect(parseDate('2026-09-12')).toBe('2026-09-12')
    expect(parseDate('2026-09-12 18:05:00')).toBe('2026-09-12')
    expect(parseDate('2026-09-12T23:30:00Z')).toBe('2026-09-12')
    expect(parseDate('12 Sep 2026, 18:05')).toBe('2026-09-12')
    expect(parseDate('3 March 2026')).toBe('2026-03-03')
    expect(parseDate('Sep 12, 2026')).toBe('2026-09-12')
    expect(parseDate('2026-02-30')).toBeNull()
    expect(parseDate('yesterday')).toBeNull()
  })
})

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2026-09-01 18:05:00,"Push, heavy",1h 2m,Bench Press (Barbell),W,40,10,0,0,,,
2026-09-01 18:05:00,"Push, heavy",1h 2m,Bench Press (Barbell),1,80,5,0,0,"felt ""easy""",,8
2026-09-01 18:05:00,"Push, heavy",1h 2m,Bench Press (Barbell),2,80,5,0,0,,,
2026-09-01 18:05:00,"Push, heavy",1h 2m,Pull Up,1,0,8,0,0,,,
2026-09-01 18:05:00,"Push, heavy",1h 2m,Running,1,0,0,3.2,1200,,,
2026-09-03 18:00:00,Legs,55m,Squat (Barbell),1,100,5,0,0,,,
2026-09-03 18:00:00,Legs,55m,Squat (Barbell),2,100,5,0,0,,,
2026-09-03 18:00:00,Legs,55m,Squat (Barbell),Rest Timer,0,0,0,90,,,
`

describe('parseLog: Strong', () => {
  it('comma-separated, with warmups, bodyweight, cardio and rest-timer rows skipped', () => {
    const r = parseLog(STRONG)
    expect(r.format).toBe('strong')
    expect(r.sets).toEqual([
      { date: '2026-09-01', exercise: 'Bench Press (Barbell)', weightKg: 80, reps: 5, rpe: 8 },
      { date: '2026-09-01', exercise: 'Bench Press (Barbell)', weightKg: 80, reps: 5 },
      { date: '2026-09-03', exercise: 'Squat (Barbell)', weightKg: 100, reps: 5 },
      { date: '2026-09-03', exercise: 'Squat (Barbell)', weightKg: 100, reps: 5 },
    ])
    expect(r.skipped.map((s) => s.row)).toEqual([2, 5, 6, 9])
    expect(r.skipped[0].reason).toMatch(/warmup/)
    expect(r.skipped[1].reason).toMatch(/bodyweight/)
    expect(r.skipped[2].reason).toMatch(/cardio/)
  })

  it('semicolon-separated with decimal commas', () => {
    const csv = `"Date";"Workout Name";"Duration";"Exercise Name";"Set Order";"Weight";"Reps";"Distance";"Seconds";"Notes";"Workout Notes";"RPE"
"2026-09-01 18:05:00";"Push; heavy";"62m";"Bench Press (Barbell)";"1";"82,5";"5";"0";"0";"";"";"7,5"
"2026-09-01 18:05:00";"Push; heavy";"62m";"Bench Press (Barbell)";"W";"40";"10";"0";"0";"";"";""
`
    const r = parseLog(csv)
    expect(r.format).toBe('strong')
    expect(r.sets).toEqual([{ date: '2026-09-01', exercise: 'Bench Press (Barbell)', weightKg: 82.5, reps: 5, rpe: 7.5 }])
    expect(r.skipped).toHaveLength(1)
  })

  it('converts pounds when a Weight Unit column says so', () => {
    const csv = `Date,Workout Name,Exercise Name,Set Order,Weight,Weight Unit,Reps,RPE
2026-09-01 18:05:00,A,Deadlift (Barbell),1,315,lbs,3,
`
    expect(parseLog(csv).sets[0].weightKg).toBeCloseTo(142.88, 2)
  })
})

describe('parseLog: Hevy', () => {
  it('skips warmups and reads "12 Sep 2026, 18:05" dates', () => {
    const csv = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Full Body A","12 Sep 2026, 18:05","12 Sep 2026, 19:10","","Squat (Barbell)",,"",0,"warmup",60,8,,,
"Full Body A","12 Sep 2026, 18:05","12 Sep 2026, 19:10","","Squat (Barbell)",,"",1,"normal",120,5,,,8.5
"Full Body A","12 Sep 2026, 18:05","12 Sep 2026, 19:10","","Squat (Barbell)",,"",2,"dropset",100,8,,,
"Full Body A","12 Sep 2026, 18:05","12 Sep 2026, 19:10","","Plank",,"",0,"normal",,,,60,
"Full Body A","2026-09-14T18:05:00Z","","","Bench Press (Barbell)",,"",0,"failure",80,6,,,
`
    const r = parseLog(csv)
    expect(r.format).toBe('hevy')
    expect(r.sets).toEqual([
      { date: '2026-09-12', exercise: 'Squat (Barbell)', weightKg: 120, reps: 5, rpe: 8.5 },
      { date: '2026-09-12', exercise: 'Squat (Barbell)', weightKg: 100, reps: 8 },
      { date: '2026-09-14', exercise: 'Bench Press (Barbell)', weightKg: 80, reps: 6 },
    ])
    expect(r.skipped).toEqual([
      { row: 2, reason: 'warmup set' },
      { row: 5, reason: 'cardio or timed set' },
    ])
  })
})

describe('parseLog: simple', () => {
  it('with a header and optional RPE', () => {
    const r = parseLog('date,exercise,weight,reps,rpe\n2026-01-05,Squat,100,5,8\n2026-01-07,Squat,102.5,5,\nbad,Squat,100,5,\n')
    expect(r.format).toBe('simple')
    expect(r.sets).toEqual([
      { date: '2026-01-05', exercise: 'Squat', weightKg: 100, reps: 5, rpe: 8 },
      { date: '2026-01-07', exercise: 'Squat', weightKg: 102.5, reps: 5 },
    ])
    expect(r.skipped).toEqual([{ row: 4, reason: 'unreadable date "bad"' }])
  })

  it('without a header', () => {
    const r = parseLog('2026-01-05,Squat,100,5\n2026-01-07,Bench,70,8,9\n')
    expect(r.sets).toHaveLength(2)
    expect(r.sets[1].rpe).toBe(9)
  })

  it('unrecognised files return a reason instead of throwing', () => {
    const r = parseLog('foo,bar\n1,2\n')
    expect(r.sets).toEqual([])
    expect(r.skipped[0].reason).toMatch(/unrecognised/)
    expect(parseLog('').sets).toEqual([])
  })
})

describe('listLifts and buildLiftSeries', () => {
  const sets = parseLog(
    'date,exercise,weight,reps,rpe\n2026-01-05,Squat,100,5,10\n2026-01-05,Squat,90,5,\n2026-01-08,Squat,100,5,10\n2026-01-06,Bench,70,5,\n2026-01-07,Squat,40,15,\n',
  ).sets

  it('lists lifts by distinct session days', () => {
    expect(listLifts(sets)).toEqual([
      { exercise: 'Squat', sessions: 3, firstDate: '2026-01-05', lastDate: '2026-01-08' },
      { exercise: 'Bench', sessions: 1, firstDate: '2026-01-06', lastDate: '2026-01-06' },
    ])
  })

  it('builds daily hard-set-equivalent loads and best-e1RM observations', () => {
    const s = buildLiftSeries(sets, 'Squat')
    const best = 100 * (1 + 5 / 30)
    expect(s.startDate).toBe('2026-01-05')
    expect(s.loads).toHaveLength(4)
    expect(s.loads[0]).toBeCloseTo((5 * (100 / best)) / 5 + (5 * (90 / best)) / 5, 9)
    expect(s.loads[1]).toBe(0)
    // 15-rep day: no observation, load uses the last known e1RM
    expect(s.loads[2]).toBeCloseTo((15 * (40 / best)) / 5, 9)
    expect(s.observations).toEqual([
      { day: 0, e1rm: best },
      { day: 3, e1rm: best },
    ])
  })
})
