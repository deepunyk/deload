// CSV import for Strong, Hevy and a plain date,exercise,weight,reps[,rpe] format.

import type { LoggedSet, ParseResult } from './types'

const LB_TO_KG = 0.45359237

/** Picks the delimiter (comma, semicolon or tab) that appears most often outside quotes on the first line. */
export function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let inQuotes = false
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break
    else if (!inQuotes && ch in counts) counts[ch]++
  }
  let best = ','
  for (const d of [';', '\t']) if (counts[d] > counts[best]) best = d
  return best
}

/** RFC 4180-style split: quoted fields, "" escapes, delimiters and newlines inside quotes, CRLF, BOM. */
export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

function isoDate(y: number, m: number, d: number): string | null {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2200)) return null
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCMonth() !== m - 1) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * Local calendar date as YYYY-MM-DD. Accepts ISO dates and datetimes ("2026-09-12", "2026-09-12 18:05:00",
 * "2026-09-12T18:05:00Z"; the written date is kept, time zones are ignored), "12 Sep 2026, 18:05" (Hevy)
 * and "Sep 12, 2026". Returns null otherwise.
 */
export function parseDate(raw: string): string | null {
  const s = raw.trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (m) return isoDate(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/.exec(s)
  if (m) return MONTHS[m[2].slice(0, 3).toLowerCase()] ? isoDate(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]) : null
  m = /^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s)
  if (m) return MONTHS[m[1].slice(0, 3).toLowerCase()] ? isoDate(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]) : null
  return null
}

/** Number with either decimal point or decimal comma ("102,5"). Empty or invalid gives NaN. */
export function parseNumber(raw: string | undefined): number {
  if (raw === undefined) return NaN
  let s = raw.trim()
  if (s === '') return NaN
  if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.')
  return Number(s)
}

type Format = ParseResult['format']

interface Columns {
  format: Format
  date: number
  exercise: number
  weight: number
  reps: number
  rpe: number
  /** Strong "Set Order" or Hevy "set_type". */
  setKind: number
  distance: number
  duration: number
  /** Strong "Weight Unit" column, if any. */
  unit: number
  /** Weight column header says pounds. */
  weightInLbs: boolean
}

const norm = (h: string) => h.trim().toLowerCase()

function findColumns(header: string[]): Columns | null {
  const h = header.map(norm)
  const idx = (...names: string[]) => h.findIndex((x) => names.includes(x))
  const startsWith = (prefix: string) => h.findIndex((x) => x.startsWith(prefix))
  const base = { rpe: idx('rpe'), unit: -1, setKind: -1, distance: -1, duration: -1, weightInLbs: false }

  if (h.includes('exercise_title') && h.includes('start_time')) {
    const kg = idx('weight_kg')
    const lbs = idx('weight_lbs')
    return {
      ...base,
      format: 'hevy',
      date: idx('start_time'),
      exercise: idx('exercise_title'),
      weight: kg >= 0 ? kg : lbs,
      weightInLbs: kg < 0 && lbs >= 0,
      reps: idx('reps'),
      setKind: idx('set_type'),
      distance: idx('distance_km', 'distance_miles'),
      duration: idx('duration_seconds'),
    }
  }
  if (h.includes('exercise name') && (h.includes('set order') || h.includes('workout name'))) {
    const weight = h.findIndex((x) => x.startsWith('weight') && x !== 'weight unit')
    return {
      ...base,
      format: 'strong',
      date: idx('date'),
      exercise: idx('exercise name'),
      weight,
      weightInLbs: weight >= 0 && /lb/.test(h[weight]),
      reps: idx('reps'),
      setKind: idx('set order'),
      distance: startsWith('distance'),
      duration: idx('seconds', 'duration (s)'),
      unit: idx('weight unit'),
    }
  }
  const date = idx('date')
  const exercise = idx('exercise', 'exercise name', 'lift')
  const weight = h.findIndex((x) => x === 'weight' || x.startsWith('weight_') || x.startsWith('weight ('))
  const reps = idx('reps')
  if (date >= 0 && exercise >= 0 && weight >= 0 && reps >= 0) {
    return { ...base, format: 'simple', date, exercise, weight, reps, weightInLbs: /lb/.test(h[weight]) }
  }
  return null
}

/**
 * Parses a Strong, Hevy or simple CSV export into working sets.
 *
 * Weights are kg unless the export says pounds (a "Weight Unit" column, or a weight header naming lbs),
 * in which case they are converted. Warmup sets, cardio and timed rows, bodyweight-only rows (weight 0)
 * and malformed rows are skipped with a reason. Row numbers are 1-based file rows (header = row 1).
 * An unrecognised file returns no sets and one skipped entry explaining why; it never throws.
 */
export function parseLog(csv: string): ParseResult {
  const rows = splitCsv(csv, detectDelimiter(csv)).filter((r) => r.some((c) => c.trim() !== ''))
  const skipped: ParseResult['skipped'] = []
  if (rows.length === 0) return { sets: [], format: 'simple', skipped: [{ row: 1, reason: 'empty file' }] }

  let cols = findColumns(rows[0])
  let firstData = 1
  if (!cols && parseDate(rows[0][0] ?? '') !== null && rows[0].length >= 4) {
    // Headerless simple file: date,exercise,weight,reps[,rpe]
    cols = { format: 'simple', date: 0, exercise: 1, weight: 2, reps: 3, rpe: 4, setKind: -1, distance: -1, duration: -1, unit: -1, weightInLbs: false }
    firstData = 0
  }
  if (!cols) {
    return {
      sets: [],
      format: 'simple',
      skipped: [{ row: 1, reason: 'unrecognised header: expected a Strong or Hevy export, or date,exercise,weight,reps[,rpe]' }],
    }
  }

  const sets: LoggedSet[] = []
  for (let i = firstData; i < rows.length; i++) {
    const r = rows[i]
    const rowNo = i + 1
    const cell = (c: number) => (c >= 0 ? (r[c] ?? '').trim() : '')
    const skip = (reason: string) => skipped.push({ row: rowNo, reason })

    const kind = cell(cols.setKind).toLowerCase()
    if (kind === 'warmup' || kind === 'w') {
      skip('warmup set')
      continue
    }
    if (cols.format === 'strong' && kind !== '' && !/^\d+$/.test(kind) && kind !== 'd' && kind !== 'f') {
      skip(`not a working set (set order "${cell(cols.setKind)}")`)
      continue
    }
    const date = parseDate(cell(cols.date))
    if (!date) {
      skip(`unreadable date "${cell(cols.date)}"`)
      continue
    }
    const exercise = cell(cols.exercise)
    if (!exercise) {
      skip('missing exercise name')
      continue
    }
    const reps = parseNumber(cell(cols.reps))
    let weight = parseNumber(cell(cols.weight))
    if (!(reps > 0)) {
      const cardio = parseNumber(cell(cols.distance)) > 0 || parseNumber(cell(cols.duration)) > 0
      skip(cardio ? 'cardio or timed set' : 'no reps')
      continue
    }
    if (!Number.isInteger(reps)) {
      skip(`reps "${cell(cols.reps)}" is not a whole number`)
      continue
    }
    if (!(weight > 0)) {
      skip(Number.isNaN(weight) && cell(cols.weight) !== '' ? `unreadable weight "${cell(cols.weight)}"` : 'no weight (bodyweight-only)')
      continue
    }
    const unit = cell(cols.unit).toLowerCase()
    if (cols.weightInLbs || unit.startsWith('lb')) weight *= LB_TO_KG
    const rpe = parseNumber(cell(cols.rpe))
    const set: LoggedSet = { date, exercise, weightKg: weight, reps }
    if (rpe >= 1 && rpe <= 10) set.rpe = rpe
    sets.push(set)
  }
  return { sets, format: cols.format, skipped }
}
