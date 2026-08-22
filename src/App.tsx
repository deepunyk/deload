import { useMemo, useState } from 'react'
import { DEFAULT_PARAMS, PROGRAMS } from './engine'
import type { ModelParams } from './engine'
import { About } from './ui/About'
import { Planner } from './ui/Planner'
import { TestMax } from './ui/TestMax'
import { YourLog } from './ui/YourLog'
import { computePlan } from './ui/plan'
import type { MissedMap } from './ui/plan'
import './App.css'

export default function App() {
  const [params, setParams] = useState<ModelParams>(DEFAULT_PARAMS)
  const [programId, setProgramId] = useState('deload4')
  const [weeks, setWeeks] = useState(12)
  const [missed, setMissed] = useState<MissedMap>({ 5: 'on-call' })

  const program = PROGRAMS.find((p) => p.id === programId) ?? PROGRAMS[0]
  const plan = useMemo(() => computePlan(params, program, weeks, missed), [params, program, weeks, missed])

  return (
    <div className="page">
      <header className="masthead">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="2" y="14.5" width="28" height="3" rx="1.2" />
            <rect x="6" y="7" width="4.5" height="18" rx="1.2" className="plate" />
            <rect x="21.5" y="7" width="4.5" height="18" rx="1.2" className="plate" />
          </svg>
          <h1>Deload</h1>
        </div>
        <p className="pitch">What a missed week at the gym really costs.</p>
        <p className="lede">
          On-call, a release crunch, a work trip, a cold: a desk job eats a training week now and then. Deload runs the
          classic fitness-fatigue model over your plan to show what the gap costs, how long it takes to win back, and when
          you'd be strongest for a max attempt. Fit it to your own Strong or Hevy export, right here in the browser.
        </p>
        <nav className="toc" aria-label="Sections">
          <a href="#planner">Planner</a>
          <a href="#test-max">When to test a max</a>
          <a href="#your-log">Your log</a>
          <a href="#how">How it works</a>
        </nav>
      </header>

      <Planner
        params={params}
        setParams={setParams}
        program={program}
        setProgramId={setProgramId}
        weeks={weeks}
        setWeeks={setWeeks}
        missed={missed}
        setMissed={setMissed}
        plan={plan}
      />
      <TestMax params={params} history={plan.loads} />
      <YourLog />
      <About />
      <footer className="footer">
        <span>Deload. Runs entirely in your browser.</span>
        <span>
          <a href="https://github.com/deepunyk/deload">Source on GitHub</a> · <a href="https://www.deepaknayak.online/">Deepak Nayak</a>
        </span>
      </footer>
    </div>
  )
}
