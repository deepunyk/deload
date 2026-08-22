import { useState } from 'react'
import type { ProgramSpec } from '../engine'
import { REASONS } from './plan'
import type { MissedMap, Reason } from './plan'

interface Props {
  weeks: number
  program: ProgramSpec
  missed: MissedMap
  setMissed: (m: MissedMap) => void
  deloadWeeks: number[]
}

/** One button per week; pressing it toggles the week as missed with the chosen reason. */
export function WeekStrip({ weeks, program, missed, setMissed, deloadWeeks }: Props) {
  const [reason, setReason] = useState<Reason>('on-call')
  const loads = Array.from({ length: weeks }, (_, w) => program.sessionLoad(w) * program.trainingDays.length)
  const max = Math.max(...loads, 1e-9)
  const count = Object.keys(missed).filter((w) => Number(w) < weeks).length

  const toggle = (w: number) => {
    const next = { ...missed }
    if (w in next) delete next[w]
    else next[w] = reason
    setMissed(next)
  }

  return (
    <div className="weekstrip">
      <div className="weekstrip-bar">
        <span className="muted" id="reason-label">Mark missed weeks as</span>
        <div className="seg" role="radiogroup" aria-labelledby="reason-label">
          {REASONS.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} className={reason === r ? 'on' : ''} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <button type="button" className="link-btn" onClick={() => setMissed({})} disabled={count === 0}>
          Clear
        </button>
      </div>
      <ol className="weeks" aria-label="Weeks in the block" style={{ ['--n' as string]: weeks }}>
        {loads.map((v, w) => {
          const m = missed[w]
          const deload = deloadWeeks.includes(w)
          return (
            <li key={w}>
              <button
                type="button"
                className={`week ${m ? 'missed' : ''} ${deload ? 'deload' : ''}`}
                aria-pressed={!!m}
                aria-label={`Week ${w + 1}${deload ? ', program deload' : ''}${m ? `, missed (${m})` : ''}`}
                onClick={() => toggle(w)}
              >
                <span className="week-n">W{w + 1}</span>
                <span className="week-load" aria-hidden="true">
                  <span style={{ height: `${m ? 0 : (v / max) * 100}%` }} />
                </span>
                <span className="week-tag">{m ?? (deload ? 'deload' : '')}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
