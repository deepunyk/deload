import { useState } from 'react'
import { PROGRAMS } from '../engine'
import type { ModelParams, ProgramSpec } from '../engine'
import { Advanced } from './Advanced'
import { fmt, fmtPctSigned, fmtSigned, plural, WEEKDAYS } from './format'
import type { MissedMap, Plan } from './plan'
import { TimeChart } from './TimeChart'
import type { ChartBand, ChartMarker } from './TimeChart'
import { WeekStrip } from './WeekStrip'

interface Props {
  params: ModelParams
  setParams: (p: ModelParams) => void
  program: ProgramSpec
  setProgramId: (id: string) => void
  weeks: number
  setWeeks: (w: number) => void
  missed: MissedMap
  setMissed: (m: MissedMap) => void
  plan: Plan
}

/** Mini bar sparkline of a program's per-week session load. */
function ProgramShape({ program }: { program: ProgramSpec }) {
  const w = 8
  const loads = Array.from({ length: w }, (_, i) => program.sessionLoad(i) * program.trainingDays.length)
  const max = Math.max(...loads, 1e-9)
  return (
    <svg className="program-shape" viewBox={`0 0 ${w * 7} 20`} aria-hidden="true" preserveAspectRatio="none">
      {loads.map((v, i) => (
        <rect key={i} x={i * 7 + 1} y={20 - (v / max) * 18} width={5} height={(v / max) * 18} />
      ))}
    </svg>
  )
}

export function Planner({ params, setParams, program, setProgramId, weeks, setWeeks, missed, setMissed, plan }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const { states, ghost, impact, runs, days } = plan
  const perf = states.map((s) => s.performance)
  const fitC = states.map((s) => params.k1 * s.fitness)
  const fatC = states.map((s) => params.k2 * s.fatigue)

  // Same window the engine uses: from the first missed week to the Monday after the last one.
  const firstRun = runs[0]
  const breakStart = firstRun ? firstRun.start * 7 : -1
  const returnDay = firstRun ? Math.min(runs[runs.length - 1].end * 7, days) : -1

  const bands: ChartBand[] = [
    ...plan.deloadWeeks.filter((w) => !(w in missed)).map((w) => ({ from: w * 7, to: w * 7 + 7, className: 'band-deload', label: 'deload' })),
    ...runs.map((r) => ({ from: r.start * 7, to: r.end * 7, className: 'band-missed', label: r.reason === 'mixed' ? 'missed' : r.reason })),
  ]

  // Story points for the first break: the rested bump, the trough, and the day you're back to where you were.
  const markers: ChartMarker[] = []
  let bump: { day: number; value: number } | null = null
  let troughDay = -1
  if (impact && firstRun) {
    for (let d = breakStart; d < Math.min(days, returnDay + 3); d++) {
      if (!bump || perf[d] > bump.value) bump = { day: d, value: perf[d] }
    }
    if (bump && bump.value <= impact.before + 0.05) bump = null
    troughDay = breakStart
    for (let d = breakStart; d < Math.min(days, returnDay + 29); d++) if (perf[d] < perf[troughDay]) troughDay = d
    if (bump) markers.push({ x: bump.day, y: bump.value, className: 'mk-bump', label: `${fmtSigned(bump.value - impact.before)} rested` })
    if (troughDay >= 0 && impact.trough < impact.before - 0.05) {
      markers.push({ x: troughDay, y: impact.trough, className: 'mk-trough', label: `low ${fmtSigned(impact.trough - impact.before)}`, place: 'below' })
    }
    if (impact.daysToRecover && returnDay + impact.daysToRecover < days) {
      const d = returnDay + impact.daysToRecover
      markers.push({ x: d, y: perf[d], className: 'mk-back', label: 'back', place: 'below' })
    }
  }

  const tickStep = weeks > 12 ? 4 : 2
  const xTicks = Array.from({ length: Math.ceil(weeks / tickStep) }, (_, i) => ({ x: i * tickStep * 7, label: `W${i * tickStep + 1}` }))

  const tip = (() => {
    if (hover == null || !states[hover]) return null
    const s = states[hover]
    const w = Math.floor(hover / 7)
    const reason = missed[w]
    const g = ghost?.[hover]
    return (
      <>
        <div className="tip-head">Week {w + 1} · {WEEKDAYS[hover % 7]} <span className="muted">day {hover + 1}</span></div>
        <div className="tip-sub">{reason ? `Missed (${reason})` : s.load > 0 ? `Trained, load ${fmt(s.load)}` : 'Rest day'}</div>
        <div className="tip-row perf"><span>Performance</span><b>{fmt(s.performance)}</b></div>
        {g && <div className="tip-row ghost"><span>No-break plan</span><b>{fmt(g.performance)} <small>({fmtSigned(s.performance - g.performance)})</small></b></div>}
        <div className="tip-row fit"><span>Fitness</span><b>+{fmt(params.k1 * s.fitness)}</b></div>
        <div className="tip-row fat"><span>Fatigue</span><b>{fmtSigned(-params.k2 * s.fatigue)}</b></div>
      </>
    )
  })()

  return (
    <section id="planner" className="section">
      <div className="section-head">
        <span className="kicker">01 · Planner</span>
        <h2>Mark the weeks work ate</h2>
        <p className="muted">Pick a program and block length, then click the weeks you'll miss. The model is a typical intermediate lifter (baseline {fmt(params.p0, 0)} kg e1RM) unless you change it under Advanced.</p>
      </div>

      <div className="programs" role="radiogroup" aria-label="Program">
        {PROGRAMS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === program.id}
            className={`program ${p.id === program.id ? 'on' : ''}`}
            onClick={() => setProgramId(p.id)}
          >
            <span className="program-top">
              <span className="program-name">{p.name}</span>
              <ProgramShape program={p} />
            </span>
            <span className="program-desc">{p.description}</span>
          </button>
        ))}
      </div>

      <div className="block-length">
        <label htmlFor="weeks">Block length</label>
        <input id="weeks" type="range" min={8} max={24} step={1} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} />
        <output htmlFor="weeks" className="num">{weeks} weeks</output>
      </div>

      <WeekStrip weeks={weeks} program={program} missed={missed} setMissed={setMissed} deloadWeeks={plan.deloadWeeks} />

      <div className="panel chart-panel">
        <div className="legend" aria-hidden="true">
          <span className="lg perf">Performance (e1RM, kg)</span>
          {ghost && <span className="lg ghost">Same plan, no missed weeks</span>}
          <span className="lg missed">Missed</span>
          {plan.deloadWeeks.length > 0 && <span className="lg deload">Program deload</span>}
        </div>
        <TimeChart
          n={days}
          height={280}
          lines={[
            ...(ghost ? [{ id: 'ghost', values: ghost.map((s) => s.performance), className: 's-ghost' }] : []),
            { id: 'perf', values: perf, className: 's-perf' },
          ]}
          bands={bands}
          markers={markers}
          refLine={impact ? { y: impact.before, label: `pre-break ${fmt(impact.before)}` } : undefined}
          xTicks={xTicks}
          yFormat={(v) => fmt(v, 0)}
          hover={hover}
          onHover={setHover}
          tooltip={tip}
          ariaLabel={`Modelled performance over ${weeks} weeks of ${program.name}${runs.length ? ` with ${plural(plan.missedWeeks.length, 'missed week')}` : ''}. Use arrow keys to step through days.`}
        />
        <div className="legend legend-sub" aria-hidden="true">
          <span className="lg fit">Fitness: adds, fades slowly</span>
          <span className="lg fat">Fatigue: subtracts, clears fast</span>
          <span className="muted lg-note">Performance = baseline + fitness − fatigue</span>
        </div>
        <TimeChart
          n={days}
          height={150}
          className="sub-chart"
          lines={[
            { id: 'fit', values: fitC, className: 's-fit', area: true },
            { id: 'fat', values: fatC, className: 's-fat', area: true },
          ]}
          bands={bands.map((b) => ({ ...b, label: undefined }))}
          domain={[0, Math.max(1, ...fitC, ...fatC) * 1.08]}
          xTicks={xTicks}
          yFormat={(v) => fmt(v, 0)}
          hover={hover}
          onHover={setHover}
          ariaLabel="Fitness and fatigue contributions to performance, in kg"
        />
      </div>

      <ImpactTiles plan={plan} bump={bump} params={params} />

      <Advanced params={params} setParams={setParams} />
    </section>
  )
}

function ImpactTiles({ plan, bump, params }: { plan: Plan; bump: { day: number; value: number } | null; params: ModelParams }) {
  const { impact } = plan
  if (!impact) {
    return (
      <div className="tiles empty">
        <p className="muted">Mark at least one week as missed to see what it costs.</p>
      </div>
    )
  }
  const rel = (v: number) => (v - impact.before) / impact.before
  const firstBack = impact.firstDayBack - impact.before
  const len = plan.missedWeeks.length
  return (
    <>
      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Lowest point</span>
          <span className={`tile-value num ${impact.trough < impact.before ? 'neg' : ''}`}>{fmtSigned(impact.trough - impact.before)} <small>kg</small></span>
          <span className="tile-sub num">{fmtPctSigned(rel(impact.trough))} vs the day before the break ({fmt(impact.before)})</span>
        </div>
        <div className="tile">
          <span className="tile-label">First day back</span>
          <span className={`tile-value num ${firstBack > 0 ? 'pos' : firstBack < 0 ? 'neg' : ''}`}>{fmtSigned(firstBack)} <small>kg</small></span>
          <span className="tile-sub">{firstBack > 0 ? 'Fresher than before: fatigue cleared' : 'Below where you left off'}</span>
        </div>
        <div className="tile">
          <span className="tile-label">Back to pre-break</span>
          <span className="tile-value num">{impact.daysToRecover == null ? 'not in block' : impact.daysToRecover === 0 ? 'no dip' : <>{impact.daysToRecover} <small>days</small></>}</span>
          <span className="tile-sub">{impact.daysToRecover == null ? 'Still below by the end of the block' : impact.daysToRecover === 0 ? 'Never dropped below where you left off' : 'of training after you return'}</span>
        </div>
        <div className="tile">
          <span className="tile-label">End of block vs no break</span>
          <span className={`tile-value num ${impact.endGap < -0.05 ? 'neg' : ''}`}>{fmtSigned(impact.endGap)} <small>kg</small></span>
          <span className="tile-sub">{Math.abs(impact.endGap) < 0.5 ? 'Close to fully caught up' : 'Gap left on the last day'}</span>
        </div>
      </div>
      <p className="story">
        {bump ? (
          <>
            <strong>The break helps at first.</strong> {len === 1 ? 'During the missed week' : `Over the ${len} missed weeks`} performance
            climbs to <b className="num">{fmtSigned(bump.value - impact.before)} kg</b> above where you left off, because fatigue clears
            faster than fitness fades. That's why a few days off can make a heavy single feel easy.{' '}
            {impact.trough < impact.before - 0.05
              ? <>Then the fitness loss catches up: the low point is {fmtSigned(impact.trough - impact.before)} kg. </>
              : null}
          </>
        ) : (
          <>
            <strong>No rested bump this time.</strong> The break is long enough, or the block light enough, that lost fitness outweighs the
            fatigue that cleared. With these settings fatigue needs about {Math.round(params.tau2 * 3)} days to mostly clear.{' '}
          </>
        )}
        {Math.abs(impact.endGap) < 0.5
          ? 'By the end of the block you are back in line with the uninterrupted plan.'
          : <>By the end of the block you finish <b className="num">{fmtSigned(impact.endGap)} kg</b> against the same plan with no missed weeks.</>}
      </p>
    </>
  )
}
