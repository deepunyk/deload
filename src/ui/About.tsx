/** How it works and what it can't tell you. */
export function About() {
  return (
    <section id="how" className="section about">
      <div className="section-head">
        <span className="kicker">04 · How it works</span>
        <h2>A two-number model from 1975</h2>
      </div>
      <div className="about-grid">
        <div>
          <h3>The model</h3>
          <p>
            Banister and colleagues (1975) described training as two responses to every session: <span className="c-fit">fitness</span>,
            which builds slowly and fades slowly, and <span className="c-fat">fatigue</span>, which builds fast and clears fast.
            Performance on a given morning is your baseline plus fitness minus fatigue. Each has a gain (how much one session moves it) and a
            time constant (how long it lasts). That's the whole model.
          </p>
          <p>
            It explains the odd things lifters notice: a short break can leave you stronger, a deload week is not wasted, and a max test
            goes best after a few easy days.
          </p>
        </div>
        <div>
          <h3>The inputs</h3>
          <p>
            Strength is estimated one-rep max (e1RM) from each working set using the Epley formula, weight × (1 + reps / 30), taking the
            best set of the day. If you log RPE, reps left in reserve are added first. Load is counted in <em>hard-set equivalents</em>: each working set counts by its reps and how close the
            weight is to your e1RM, so one hard set of five near your 5RM counts a bit under one unit.
          </p>
          <p>Fitting tries thousands of time constants and solves the gains exactly for each, then refines the best.</p>
        </div>
        <div>
          <h3>Caveats</h3>
          <ul>
            <li>It's a lens, not a prescription. Use it to reason about a plan, not to write one.</li>
            <li>It doesn't know your sleep, food, stress, or that you were on call at 3 a.m.</li>
            <li>Parameters vary a lot from person to person and lift to lift. That's why it fits your own log.</li>
            <li>Real e1RMs are noisy. A few months of consistent logging fits far better than a few weeks.</li>
          </ul>
        </div>
      </div>
      <p className="links">
        Code and issues: <a href="https://github.com/deepunyk/deload">github.com/deepunyk/deload</a> · Made by{' '}
        <a href="https://www.deepaknayak.online/">Deepak Nayak</a>
      </p>
    </section>
  )
}
