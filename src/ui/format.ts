const MINUS = '−'

/** A number with a fixed number of decimals and a real minus sign. */
export function fmt(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '–'
  const s = Math.abs(n).toFixed(digits)
  return n < 0 && Number(s) !== 0 ? `${MINUS}${s}` : s
}

/** Signed difference: "+2.3", "−1.0", "±0.0". */
export function fmtSigned(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '–'
  const s = Math.abs(n).toFixed(digits)
  if (Number(s) === 0) return `±${s}`
  return `${n > 0 ? '+' : MINUS}${s}`
}

export function fmtPctSigned(x: number, digits = 1): string {
  return `${fmtSigned(x * 100, digits)}%`
}

/** Half-life in days, readable: "3.5" below 10 days, whole days above. */
export function fmtDays(d: number): string {
  if (!Number.isFinite(d)) return '–'
  return d < 10 ? d.toFixed(1) : String(Math.round(d))
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

const DAY_MS = 86_400_000
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const monthYearFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })

function isoToMs(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

export function addDays(iso: string, n: number): Date {
  return new Date(isoToMs(iso) + n * DAY_MS)
}

export const fmtDate = (d: Date) => dateFmt.format(d)

/** Month ticks for a day-indexed series that starts on `startIso`. */
export function monthTicks(startIso: string, n: number, maxTicks: number): { x: number; label: string }[] {
  const start = isoToMs(startIso)
  const ticks: { x: number; label: string }[] = []
  for (let i = 0; i < n; i++) {
    const d = new Date(start + i * DAY_MS)
    if (d.getUTCDate() === 1) ticks.push({ x: i, label: d.getUTCMonth() === 0 ? monthYearFmt.format(d) : monthFmt.format(d) })
  }
  if (ticks.length <= maxTicks) return ticks
  const step = Math.ceil(ticks.length / maxTicks)
  return ticks.filter((_, i) => i % step === 0)
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
