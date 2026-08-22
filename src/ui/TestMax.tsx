import type { ModelParams } from '../engine'
import { Forecast } from './Forecast'

/** When to test a max after the planned block. */
export function TestMax({ params, history }: { params: ModelParams; history: number[] }) {
  return (
    <section id="test-max" className="section">
      <div className="section-head">
        <span className="kicker">02 · When to test a max</span>
        <h2>Peak after the block</h2>
        <p className="muted">
          Starting the morning after the last week of your plan above (missed weeks included), three ways to spend the next three
          weeks. Fatigue hides fitness; easing off lets it show.
        </p>
      </div>
      <Forecast params={params} history={history} startLabel="the end of the block" />
    </section>
  )
}
