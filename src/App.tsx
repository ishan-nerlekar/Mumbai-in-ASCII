import { useEffect, useRef, useState } from 'react'
import { Engine, LOOKS } from './engine/renderer'
import { DEFAULT_STEP_SEC, goTo, setAuto, step } from './engine/rotation'
import { SEASONS } from './scene/seasons'

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  // React state changes only on user input or once per season — never per frame.
  const [season, setSeason] = useState(0)
  const [auto, setAutoMode] = useState(true)
  const [paused, setPaused] = useState(false)
  const [stepSec, setStepSec] = useState(DEFAULT_STEP_SEC)
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [look, setLook] = useState(1)
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const e = new Engine(canvas.current!)
      e.onSeason = setSeason
      engine.current = e
      e.start()
      return () => e.stop()
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err))
    }
  }, [])

  useEffect(() => {
    const e = engine.current
    if (!e) return
    setAuto(e.rot, auto)
    e.rot.paused = paused
    e.rot.stepSec = stepSec
    e.reduced = reduced
    e.look = look
  }, [auto, paused, stepSec, reduced, look])

  const s = SEASONS[season]
  const status = !auto ? 'MANUAL' : paused ? 'PAUSED' : 'RUNNING'

  return (
    <div className="app" style={{ '--accent': s.accent } as React.CSSProperties}>
      <header className="bar">
        <span>
          MUMBAI.EXE <span className="dim">[{status}]</span> <span key={s.id} className="clock">{s.time}</span>
        </span>
        <nav className="seasons" aria-label="Season">
          {SEASONS.map((x, i) => (
            <button key={x.id} aria-current={i === season} style={{ '--c': x.accent } as React.CSSProperties} onClick={() => engine.current && goTo(engine.current.rot, i)}>
              {x.name}
              <small>| {x.temp} |</small>
            </button>
          ))}
        </nav>
        <span className="dim">SAME CITY. DIFFERENT SEASONS.</span>
      </header>

      <main className="stage">
        <canvas ref={canvas} role="img" aria-label={`ASCII art of the Mumbai waterfront, Gateway of India and Bandra–Worli Sea Link in ${s.name.toLowerCase()}, ${s.time}`} />
        {error && <p className="error">{error}</p>}
        <a className="credit" href="https://github.com/ishan-nerlekar" target="_blank" rel="noreferrer">
          BY ISHAN NERLEKAR
        </a>
      </main>

      <footer className="bar">
        <span className="prompt">
          <b>mumbai@terminal:~$</b> seasons --city mumbai<span className="cursor" />
        </span>
        <span className="pan-hint">&larr; SWIPE THE CITY &rarr;</span>
        <div className="controls" role="group" aria-label="Season cycle controls">
          <button aria-pressed={auto} onClick={() => setAutoMode(!auto)} title="Automatic / manual mode">
            [{auto ? 'AUTO' : 'MANUAL'}]
          </button>
          <button disabled={!auto} onClick={() => setPaused(!paused)}>
            [{paused ? 'RESUME' : 'PAUSE'}]
          </button>
          <button aria-label="Previous season" onClick={() => engine.current && step(engine.current.rot, -1)}>
            [&lt;]
          </button>
          <button aria-label="Next season" onClick={() => engine.current && step(engine.current.rot, 1)}>
            [&gt;]
          </button>
          <label>
            STEP
            <input type="range" min={4} max={40} step={1} value={stepSec} onChange={(e) => setStepSec(Number(e.target.value))} aria-label="Seconds per season" />
          </label>
          <button onClick={() => setLook((look + 1) % LOOKS.length)} title="How the grid is drawn: SOFT adds glow and smoother motion, CRISP is plain glyphs.">
            [LOOK:{LOOKS[look]}]
          </button>
          <button aria-pressed={reduced} onClick={() => setReduced(!reduced)} title="Reduced motion">
            [MOTION:{reduced ? 'LOW' : 'FULL'}]
          </button>
        </div>
        <span className="dim">MUMBAI, INDIA | ARABIAN SEA | SEASONAL CYCLE: {stepSec.toFixed(1)}s</span>
      </footer>
    </div>
  )
}
