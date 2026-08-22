import { useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { buildLiftSeries, fitModel, halfLife, listLifts, parseLog, predictSeries, SAMPLE_TRUE_PARAMS, sampleLogCsv } from '../engine'
import type { FitResult, LiftSeries, ModelParams } from '../engine'
import { Forecast } from './Forecast'
import { addDays, fmt, fmtDate, fmtDays, monthTicks, plural } from './format'
import { TimeChart } from './TimeChart'

interface Source {
  csv: string
  name: string
  sample: boolean
}

const FORMAT_NAMES = { strong: 'Strong export', hevy: 'Hevy export', simple: 'Simple CSV (date, exercise, weight, reps, rpe)' }

/** Load a CSV log, pick a lift, fit the model to it. */
export function YourLog() {
  const [source, setSource] = useState<Source | null>(null)
  const [lift, setLift] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [paste, setPaste] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const load = (csv: string, name: string, sample = false) => {
    setSource({ csv, name, sample })
    setLift(null)
  }
  const readFile = async (f: File | undefined) => {
    if (f) load(await f.text(), f.name)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    void readFile(e.dataTransfer.files[0])
  }

  const parsed = useMemo(() => (source ? parseLog(source.csv) : null), [source])
  const lifts = useMemo(() => (parsed ? listLifts(parsed.sets).sort((a, b) => b.sessions - a.sessions) : []), [parsed])
  const chosen = lift ?? lifts[0]?.exercise ?? null

  return (
    <section id="your-log" className="section">
      <div className="section-head">
        <span className="kicker">03 · Your log</span>
        <h2>Fit the model to your own lifting</h2>
        <p className="muted">
          The defaults above are a guess about a typical lifter. Your log can tell you your own numbers. Export from Strong or Hevy
          (or any CSV with date, exercise, weight, reps and optional RPE) and drop it here.{' '}
          <strong className="private">Your file never leaves this browser tab: nothing is uploaded or stored.</strong>
        </p>
      </div>

      <div
        className={`dropzone ${dragging ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p className="drop-title">Drop a CSV export here</p>
        <div className="drop-actions">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Choose file</button>
          <button type="button" className="btn primary" onClick={() => load(sampleLogCsv(), 'sample log', true)}>Try a sample log</button>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => void readFile(e.target.files?.[0])} />
        <details className="paste">
          <summary>or paste CSV text</summary>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder="date,exercise,weight,reps,rpe&#10;2026-03-02,Squat,120,5,8" spellCheck={false} />
          <button type="button" className="btn" disabled={!paste.trim()} onClick={() => load(paste, 'pasted text')}>Use pasted text</button>
        </details>
      </div>

      {parsed && source && (
        <div className="parse-summary panel">
          <div className="facts">
            <span><span className="muted">Source</span> {source.name}</span>
            <span><span className="muted">Format</span> {FORMAT_NAMES[parsed.format]}</span>
            <span><span className="muted">Working sets</span> <b className="num">{parsed.sets.length}</b></span>
            <span><span className="muted">Skipped rows</span> <b className="num">{parsed.skipped.length}</b></span>
          </div>
          {parsed.skipped.length > 0 && (
            <details className="skipped">
              <summary>Why rows were skipped</summary>
              <ul>
                {summarizeSkips(parsed.skipped).map(([reason, count]) => <li key={reason}><span className="num">{count}×</span> {reason}</li>)}
              </ul>
            </details>
          )}
          {lifts.length > 0 ? (
            <label className="lift-pick">
              <span>Lift</span>
              <select value={chosen ?? ''} onChange={(e) => setLift(e.target.value)}>
                {lifts.map((l) => (
                  <option key={l.exercise} value={l.exercise}>{l.exercise} ({plural(l.sessions, 'session')})</option>
                ))}
              </select>
            </label>
          ) : (
            <p className="warn">No usable working sets found in this file.</p>
          )}
        </div>
      )}

      {parsed && chosen && <LiftFit key={`${source?.name}-${chosen}`} sets={parsed.sets} exercise={chosen} sample={!!source?.sample} />}
    </section>
  )
}

function summarizeSkips(skipped: { reason: string }[]): [string, number][] {
  const m = new Map<string, number>()
  for (const s of skipped) {
    const key = s.reason.replace(/"[^"]*"/g, '"…"')
    m.set(key, (m.get(key) ?? 0) + 1)
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
}

function LiftFit({ sets, exercise, sample }: { sets: Parameters<typeof buildLiftSeries>[0]; exercise: string; sample: boolean }) {
  const [hover, setHover] = useState<number | null>(null)
  const result = useMemo((): { series: LiftSeries; fit: FitResult | null; error: string | null } => {
    const series = buildLiftSeries(sets, exercise)
    try {
      return { series, fit: fitModel(series), error: null }
    } catch (e) {
      return { series, fit: null, error: e instanceof Error ? e.message : String(e) }
    }
  }, [sets, exercise])
  const { series, fit, error } = result
  const predicted = useMemo(() => (fit ? predictSeries(fit.params, series.loads).map((s) => s.performance) : []), [fit, series])

  if (!fit) {
    return <p className="warn">Can't fit {exercise}: {error}. Pick a lift with more sessions.</p>
  }
  const n = series.loads.length
  const obsByDay = new Map(series.observations.map((o) => [o.day, o.e1rm]))
  const p = fit.params
  const lastDate = addDays(series.startDate, n - 1)
  const perWeek = fit.n / Math.max(1, n / 7)

  return (
    <div className="liftfit">
      <div className="panel chart-panel">
        <div className="legend" aria-hidden="true">
          <span className="lg obs">Best e1RM that day (Epley)</span>
          <span className="lg perf">Fitted model</span>
          <span className="lg load">Daily load</span>
        </div>
        <TimeChart
          n={n}
          height={320}
          lines={[{ id: 'model', values: predicted, className: 's-perf' }]}
          dots={series.observations.map((o) => ({ x: o.day, y: o.e1rm }))}
          bars={series.loads}
          barsLabel="load"
          xTicks={monthTicks(series.startDate, n, 7)}
          yFormat={(v) => fmt(v, 0)}
          hover={hover}
          onHover={setHover}
          tooltip={
            hover != null && (
              <>
                <div className="tip-head">{fmtDate(addDays(series.startDate, hover))}</div>
                {obsByDay.has(hover) && <div className="tip-row obs"><span>Logged e1RM</span><b>{fmt(obsByDay.get(hover)!)}</b></div>}
                <div className="tip-row perf"><span>Model</span><b>{fmt(predicted[hover])}</b></div>
                <div className="tip-row"><span>Load</span><b>{series.loads[hover] > 0 ? fmt(series.loads[hover]) : 'rest'}</b></div>
              </>
            )
          }
          ariaLabel={`${exercise}: ${fit.n} logged e1RM values and the fitted model over ${n} days.`}
        />
      </div>

      <div className="fit-explain">
        <div className="fit-text">
          <h3>What your log says</h3>
          {perWeek < 1.5 && (
            <p className="warn">
              You train {exercise} about {fmt(perWeek, 1)}× a week. Once a week is too sparse to see fatigue come and go, so treat the
              fatigue numbers below as a guess. The fitted curve is still worth reading; the parameters are not.
            </p>
          )}
          <p>
            Your fitness fades with a half-life of <b className="num">~{fmtDays(halfLife(p.tau1))} days</b>, fatigue{' '}
            <b className="num">~{fmtDays(halfLife(p.tau2))} days</b>. Your fatigue gain is <b className="num">{fmt(p.k2 / p.k1, 1)}×</b> your
            fitness gain, and your untrained baseline for {exercise} is about <b className="num">{fmt(p.p0, 0)} kg</b>.
          </p>
          <p className="muted">
            Fit error (RMSE) <b className="num">{fmt(fit.rmse, 1)} kg</b> · R² <b className="num">{fmt(fit.r2, 2)}</b> over{' '}
            {plural(fit.n, 'logged day')}.{' '}
            {fit.r2 < 0.3
              ? 'The model explains little of the day-to-day variation here, so read the numbers loosely.'
              : 'Day-to-day noise (sleep, food, a bad warm-up) is what the model leaves unexplained.'}
          </p>
        </div>
        {sample && SAMPLE_TRUE_PARAMS[exercise] && <TrueVsFitted truth={SAMPLE_TRUE_PARAMS[exercise]} fitted={p} />}
      </div>

      <h3 className="sub-head">Forecast from your last session ({fmtDate(lastDate)})</h3>
      <Forecast
        params={p}
        history={series.loads}
        startLabel="your last session"
        dayLabel={(o) => fmtDate(addDays(series.startDate, n - 1 + o))}
      />
    </div>
  )
}

function TrueVsFitted({ truth: t, fitted }: { truth: ModelParams; fitted: ModelParams }) {
  const rows: [string, string, string][] = [
    ['Baseline p0', `${fmt(t.p0, 1)} kg`, `${fmt(fitted.p0, 1)} kg`],
    ['Fitness gain k1', `${+t.k1.toPrecision(3)}`, `${+fitted.k1.toPrecision(3)}`],
    ['Fatigue gain k2', `${+t.k2.toPrecision(3)}`, `${+fitted.k2.toPrecision(3)}`],
    ['Fitness half-life', `${fmtDays(halfLife(t.tau1))} d`, `${fmtDays(halfLife(fitted.tau1))} d`],
    ['Fatigue half-life', `${fmtDays(halfLife(t.tau2))} d`, `${fmtDays(halfLife(fitted.tau2))} d`],
  ]
  return (
    <div className="truth panel">
      <h3>Sample check</h3>
      <p className="muted">The sample log was generated from known parameters for this lift, plus noise. A good fit should land near them.</p>
      <table>
        <thead>
          <tr><th scope="col" /><th scope="col">True</th><th scope="col">Fitted</th></tr>
        </thead>
        <tbody>
          {rows.map(([k, a, b]) => (
            <tr key={k}><th scope="row">{k}</th><td className="num">{a}</td><td className="num">{b}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
