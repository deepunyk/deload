import { useMemo, useState } from 'react'
import { peakDay, taperForecast } from '../engine'
import type { DayState, ModelParams } from '../engine'
import { fmt, fmtSigned } from './format'
import { TimeChart } from './TimeChart'
import type { ChartMarker } from './TimeChart'

type Mode = 'keep-training' | 'rest' | 'taper'

const MODES: { mode: Mode; label: string; cls: string; desc: string }[] = [
  { mode: 'taper', label: 'Taper', cls: 's-taper', desc: 'same days, ~40% of the work' },
  { mode: 'rest', label: 'Rest', cls: 's-rest', desc: 'no training at all' },
  { mode: 'keep-training', label: 'Keep training', cls: 's-keep', desc: 'repeat your last week' },
]

const inDays = (n: number) => (n === 1 ? 'tomorrow' : `in ${n} days`)

interface Props {
  params: ModelParams
  history: number[]
  horizon?: number
  /** What day 1 of the forecast is, for the copy: "after the block", "after your last logged day". */
  startLabel: string
  /** Turns a forecast offset (1 = first forecast day) into a tooltip heading. */
  dayLabel?: (offset: number) => string
}

/** Keep training vs rest vs taper from the end of a load history, with the best test day for each. */
export function Forecast({ params, history, horizon = 21, startLabel, dayLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const data = useMemo(() => {
    const n = history.length
    return MODES.map((m) => {
      const states: DayState[] = taperForecast(params, history, horizon, m.mode)
      const peak = peakDay(states, n, n + horizon - 1)
      return { ...m, states, peak, offset: peak.day - n + 1 }
    })
  }, [params, history, horizon])

  const today = data[0].states[0]?.performance ?? params.p0
  const taper = data[0]
  const rest = data[1]
  const keep = data[2]
  const best = [...data].sort((a, b) => b.peak.performance - a.peak.performance)[0]

  const markers: ChartMarker[] = data.map((d) => ({
    x: d.offset - 1,
    y: d.peak.performance,
    className: `mk-${d.mode}`,
    label: d === best ? `peak ${fmt(d.peak.performance)}` : undefined,
  }))
  const xTicks = [0, 6, 13, 20].filter((x) => x < horizon).map((x) => ({ x, label: `+${x + 1}d` }))

  return (
    <div className="forecast">
      <p className="headline">
        Peak <b>{inDays(taper.offset)}</b> if you taper, at <b className="num">{fmt(taper.peak.performance)} kg</b>{' '}
        <span className="muted num">({fmtSigned(taper.peak.performance - today)} vs {startLabel})</span>.
        {best !== taper && (
          <span className="headline-note muted">
            {' '}In this model {best.label.toLowerCase()} edges it: {fmt(best.peak.performance)} kg {inDays(best.offset)}.
          </span>
        )}
      </p>
      <div className="mode-cards">
        {data.map((d) => (
          <div key={d.mode} className={`mode-card ${d === best ? 'best' : ''}`}>
            <span className={`swatch ${d.cls}`} aria-hidden="true" />
            <span className="mode-name">{d.label}</span>
            <span className="mode-desc muted">{d.desc}</span>
            <span className="mode-peak num">{fmt(d.peak.performance)} <small>kg</small></span>
            <span className="mode-when muted">peak {inDays(d.offset)}</span>
          </div>
        ))}
      </div>
      <div className="panel chart-panel">
        <TimeChart
          n={horizon}
          height={230}
          lines={data.map((d) => ({ id: d.mode, values: d.states.map((s) => s.performance), className: d.cls }))}
          markers={markers}
          refLine={{ y: today, label: `start ${fmt(today)}` }}
          xTicks={xTicks}
          yFormat={(v) => fmt(v, 0)}
          hover={hover}
          onHover={setHover}
          tooltip={
            hover != null && (
              <>
                <div className="tip-head">{dayLabel ? dayLabel(hover + 1) : `Day +${hover + 1}`}</div>
                {data.map((d) => (
                  <div key={d.mode} className={`tip-row ${d.cls}`}>
                    <span>{d.label}</span>
                    <b>{fmt(d.states[hover].performance)}</b>
                  </div>
                ))}
              </>
            )
          }
          ariaLabel={`Forecast for ${horizon} days. Taper peaks ${inDays(taper.offset)} at ${fmt(taper.peak.performance)} kg, rest peaks ${inDays(rest.offset)} at ${fmt(rest.peak.performance)}, keep training peaks ${inDays(keep.offset)} at ${fmt(keep.peak.performance)}.`}
        />
      </div>
    </div>
  )
}
