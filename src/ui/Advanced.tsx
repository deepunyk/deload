import { DEFAULT_PARAMS, halfLife } from '../engine'
import type { ModelParams } from '../engine'
import { fmt, fmtDays } from './format'

interface Slider {
  key: 'tau1' | 'tau2' | 'k1' | 'k2'
  label: string
  min: number
  max: number
  step: number
  note: (p: ModelParams) => string
}

const kStep = (k: number) => +(k / 40).toPrecision(1)

/** Model parameter sliders behind a disclosure. */
export function Advanced({ params, setParams }: { params: ModelParams; setParams: (p: ModelParams) => void }) {
  const d = DEFAULT_PARAMS
  const sliders: Slider[] = [
    { key: 'tau1', label: 'Fitness time constant τ1', min: 10, max: 90, step: 1, note: (p) => `${fmt(p.tau1, 0)} d · half-life ${fmtDays(halfLife(p.tau1))} d` },
    { key: 'tau2', label: 'Fatigue time constant τ2', min: 1, max: 30, step: 0.5, note: (p) => `${fmt(p.tau2, 1)} d · half-life ${fmtDays(halfLife(p.tau2))} d` },
    { key: 'k1', label: 'Fitness gain k1', min: kStep(d.k1), max: +(d.k1 * 3).toPrecision(2), step: kStep(d.k1), note: (p) => `${+p.k1.toPrecision(3)} kg per load unit` },
    { key: 'k2', label: 'Fatigue gain k2', min: kStep(d.k2), max: +(d.k2 * 3).toPrecision(2), step: kStep(d.k2), note: (p) => `${+p.k2.toPrecision(3)} · ${fmt(p.k2 / p.k1, 1)}× k1` },
  ]
  const changed = sliders.some((s) => params[s.key] !== d[s.key])
  return (
    <details className="advanced panel">
      <summary>Advanced: model parameters</summary>
      <p className="muted">
        Fitness and fatigue each decay exponentially. τ is the time constant; the half-life (τ·ln 2) is the number of days for
        half of it to fade. The model only works when fatigue clears faster than fitness (τ2 &lt; τ1).
      </p>
      <div className="sliders">
        {sliders.map((s) => (
          <label key={s.key} className="slider">
            <span className="slider-top">
              <span>{s.label}</span>
              <span className="num muted">{s.note(params)}</span>
            </span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={params[s.key]}
              onChange={(e) => setParams({ ...params, [s.key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {params.tau2 >= params.tau1 && <p className="warn">Fatigue now lasts longer than fitness, so training only ever makes you weaker in this model.</p>}
      <button type="button" className="btn ghost-btn" onClick={() => setParams(d)} disabled={!changed}>
        Reset to defaults
      </button>
    </details>
  )
}
