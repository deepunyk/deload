import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { useWidth } from './useWidth'

export interface ChartLine {
  id: string
  values: (number | null)[]
  className: string
  /** Fill the area between the line and the bottom of the plot. */
  area?: boolean
}

export interface ChartBand {
  /** First day inside the band (inclusive). */
  from: number
  /** Day after the band (exclusive). */
  to: number
  className: string
  label?: string
}

export interface ChartMarker {
  x: number
  y: number
  className: string
  label?: string
  /** Label placement relative to the point. */
  place?: 'above' | 'below'
}

interface Props {
  /** Number of x positions (days 0..n-1). */
  n: number
  height: number
  lines: ChartLine[]
  bands?: ChartBand[]
  dots?: { x: number; y: number }[]
  /** Daily values drawn as bars in a strip under the plot. */
  bars?: number[]
  barsLabel?: string
  markers?: ChartMarker[]
  /** Horizontal reference line. */
  refLine?: { y: number; label: string }
  domain?: [number, number]
  yFormat?: (v: number) => string
  xTicks?: { x: number; label: string }[]
  xTitle?: string
  hover: number | null
  onHover: (i: number | null) => void
  tooltip?: ReactNode
  ariaLabel: string
  className?: string
}

const M = { l: 44, r: 12, t: 14, b: 26 }
const BAR_H = 34

/** A round step so that about `count` steps cover the span. */
function niceStep(span: number, count: number) {
  const raw = (span || 1) / count
  const p = 10 ** Math.floor(Math.log10(raw))
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= raw) return k * p
  return 10 * p
}

function autoDomain(lines: ChartLine[], dots: { y: number }[] = [], extra: number[] = []): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const l of lines) for (const v of l.values) if (v != null && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  for (const d of dots) { lo = Math.min(lo, d.y); hi = Math.max(hi, d.y) }
  for (const v of extra) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  if (!Number.isFinite(lo)) return [0, 1]
  if (hi - lo < 1e-6) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.08
  return [lo - pad, hi + pad]
}

/** Day-indexed SVG chart with hover/keyboard scrubbing. Draws at the container's pixel width. */
export function TimeChart(p: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const n = Math.max(2, p.n)
  const hasBars = !!p.bars?.length
  const plotBottom = p.height - M.b - (hasBars ? BAR_H + 6 : 0)
  const iw = width - M.l - M.r
  const ih = plotBottom - M.t
  const [lo, hi] = p.domain ?? autoDomain(p.lines, p.dots, p.refLine ? [p.refLine.y] : [])
  const sx = (i: number) => M.l + (i / (n - 1)) * iw
  const sy = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * ih
  const clampX = (x: number) => Math.min(M.l + iw, Math.max(M.l, x))
  const fmtY = p.yFormat ?? ((v: number) => String(+v.toFixed(1)))

  const step = niceStep(hi - lo, ih < 160 ? 3 : 4)
  const yTicks: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) yTicks.push(+v.toFixed(6))

  const pathOf = (values: (number | null)[]) => {
    let d = ''
    let pen = false
    values.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) { pen = false; return }
      d += `${pen ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`
      pen = true
    })
    return d
  }
  const areaOf = (values: (number | null)[]) => {
    const pts = values.map((v, i) => (v == null ? null : [sx(i), sy(v)] as const)).filter((q) => q !== null)
    if (pts.length < 2) return ''
    const base = M.t + ih
    return `M${pts[0][0]},${base}` + pts.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join('') + `L${pts[pts.length - 1][0]},${base}Z`
  }

  const barMax = hasBars ? Math.max(1e-9, ...p.bars!) : 1
  const barW = Math.max(1, Math.min(8, (iw / n) * 0.7))
  const barTop = plotBottom + 6

  const toIndex = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect()
    const i = Math.round(((clientX - r.left - M.l) / iw) * (n - 1))
    return Math.min(n - 1, Math.max(0, i))
  }
  const onMove = (e: PointerEvent<SVGSVGElement>) => p.onHover(toIndex(e.clientX, e.currentTarget))
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const cur = p.hover ?? 0
    const jump = e.shiftKey ? 7 : 1
    if (e.key === 'ArrowRight') p.onHover(Math.min(n - 1, cur + jump))
    else if (e.key === 'ArrowLeft') p.onHover(Math.max(0, cur - jump))
    else if (e.key === 'Home') p.onHover(0)
    else if (e.key === 'End') p.onHover(n - 1)
    else if (e.key === 'Escape') p.onHover(null)
    else return
    e.preventDefault()
  }

  const hx = p.hover != null ? sx(p.hover) : 0
  const tipRight = p.hover != null && hx > M.l + iw * 0.55

  return (
    <div ref={ref} className={`tchart ${p.className ?? ''}`}>
      <svg
        width={width}
        height={p.height}
        role="img"
        aria-label={p.ariaLabel}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') p.onHover(null) }}
        onKeyDown={onKey}
        onBlur={() => p.onHover(null)}
      >
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" className="hatch-line" />
          </pattern>
        </defs>
        {p.bands?.map((b, i) => {
          const x0 = clampX(sx(b.from - 0.5))
          const x1 = clampX(sx(b.to - 0.5))
          return (
            <g key={i}>
              <rect x={x0} y={M.t} width={Math.max(0, x1 - x0)} height={ih} className={b.className} />
              {b.label && x1 - x0 > 28 && (
                <text x={(x0 + x1) / 2} y={M.t + 12} textAnchor="middle" className="band-label">{b.label}</text>
              )}
            </g>
          )
        })}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={M.l + iw} y1={sy(v)} y2={sy(v)} className="grid" />
            <text x={M.l - 7} y={sy(v) + 4} textAnchor="end" className="tick">{fmtY(v)}</text>
          </g>
        ))}
        {p.xTicks?.map((t) => (
          <g key={`${t.x}-${t.label}`}>
            <line x1={sx(t.x)} x2={sx(t.x)} y1={M.t + ih} y2={M.t + ih + 4} className="axis" />
            <text x={sx(t.x)} y={p.height - M.b + 17} textAnchor="middle" className="tick">{t.label}</text>
          </g>
        ))}
        <line x1={M.l} x2={M.l + iw} y1={M.t + ih} y2={M.t + ih} className="axis" />
        {p.refLine && p.refLine.y >= lo && p.refLine.y <= hi && (
          <g>
            <line x1={M.l} x2={M.l + iw} y1={sy(p.refLine.y)} y2={sy(p.refLine.y)} className="refline" />
            <text x={M.l + iw - 4} y={sy(p.refLine.y) - 5} textAnchor="end" className="ref-label">{p.refLine.label}</text>
          </g>
        )}
        {p.lines.filter((l) => l.area).map((l) => <path key={`a-${l.id}`} d={areaOf(l.values)} className={`${l.className} area`} />)}
        {p.lines.map((l) => <path key={l.id} d={pathOf(l.values)} className={`${l.className} line`} />)}
        {p.dots?.map((d, i) => <circle key={i} cx={sx(d.x)} cy={sy(d.y)} r={2.6} className="dot" />)}
        {hasBars && (
          <g>
            {p.bars!.map((v, i) => v > 0 && (
              <rect key={i} x={sx(i) - barW / 2} y={barTop + BAR_H * (1 - v / barMax)} width={barW} height={BAR_H * (v / barMax)} className="bar" />
            ))}
            {p.barsLabel && <text x={M.l - 7} y={barTop + BAR_H / 2 + 4} textAnchor="end" className="tick">{p.barsLabel}</text>}
          </g>
        )}
        {p.markers?.map((m, i) => {
          const right = sx(m.x) > M.l + iw * 0.7
          const ly = m.place === 'below' ? sy(m.y) + 16 : sy(m.y) - 10
          return (
            <g key={i} className={m.className}>
              <circle cx={sx(m.x)} cy={sy(m.y)} r={4.5} className="marker" />
              {m.label && (
                <text x={sx(m.x) + (right ? -8 : 8)} y={Math.max(M.t + 10, Math.min(M.t + ih - 4, ly))} textAnchor={right ? 'end' : 'start'} className="marker-label">
                  {m.label}
                </text>
              )}
            </g>
          )
        })}
        {p.hover != null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={M.t} y2={M.t + ih} className="hover-line" />
            {p.lines.map((l) => {
              const v = l.values[p.hover!]
              return v != null && !l.area ? <circle key={l.id} cx={hx} cy={sy(v)} r={3.5} className={`${l.className} hover-dot`} /> : null
            })}
          </g>
        )}
        {p.xTitle && <text x={M.l + iw} y={p.height - 3} textAnchor="end" className="axis-title">{p.xTitle}</text>}
      </svg>
      {p.hover != null && p.tooltip && (
        <div
          className="tooltip"
          style={{ left: hx, top: M.t, transform: tipRight ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}
          role="status"
        >
          {p.tooltip}
        </div>
      )}
    </div>
  )
}
