import { useEffect, type CSSProperties } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  PanelsTopLeft, LayoutDashboard, Map, CalendarClock,
  Package, Truck, ShieldAlert, BarChart3, Play, Pause,
  RotateCcw, StepForward, MapPin, Ellipsis,
} from 'lucide-react'
import { useSimulationStore } from '../store/simulationStore'
import { simulationTime } from '../app/simulationTime'

const navigation = [
  { name: 'Command centre', path: '/', icon: LayoutDashboard },
  { name: 'Digital Twin', path: '/digital-twin', icon: Map },
  { name: 'Operations Planner', path: '/planner', icon: CalendarClock },
  { name: 'Cargo & Dispatch', path: '/cargo', icon: Package },
  { name: 'Resources', path: '/resources', icon: Truck },
  { name: 'Simulation & Recovery', path: '/recovery', icon: ShieldAlert },
  { name: 'Analytics', path: '/analytics', icon: BarChart3 },
]

export default function AppLayout() {
  const isDigitalTwin = useLocation().pathname === '/digital-twin'
  const replayClock = useSimulationStore(s => s.replayClock)
  const {
    data, loading, error, refresh, advance, reset,
    playing, setPlaying, speed, setSpeed,
  } = useSimulationStore()

  const connected = !!data && !error
  const stepMs = 30000 / speed

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (!playing || !connected) return

    const timer = window.setInterval(() => {
      void advance(30)
    }, stepMs)

    return () => window.clearInterval(timer)
  }, [playing, connected, advance, stepMs])

  return (
    <div
      className="app-shell"
      style={{
        '--asset-step-ms': `${playing ? stepMs : 0}ms`,
      } as CSSProperties}
    >
      <aside className="sidebar">
        <NavLink className="brand" to="/" aria-label="PortSync">
          <PanelsTopLeft size={23} strokeWidth={1.7} />
        </NavLink>

        <nav className="navigation" aria-label="Main navigation">
          {navigation.map(({ name, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              aria-label={name}
              title={name}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={21} strokeWidth={1.7} />
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">OP</div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="terminal-name">
            <MapPin size={19} strokeWidth={1.7} />
            <strong>Demo terminal</strong>
          </div>

          <div className="global-controls">
            <span className={`mode-label ${connected ? 'connected' : 'offline'}`}>
              <i />
              {error ? 'Disconnected' : connected ? (isDigitalTwin ? 'Simulation playback' : 'Simulation mode') : 'Connecting'}
            </span>

            <time className="simulation-clock">
              {data ? simulationTime(
                isDigitalTwin
                  ? replayClock ?? data.metrics.time_s
                  : data.metrics.time_s
              ) : '—:—:—'}
            </time>

            <button
              className="control-button"
              disabled={!connected}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
              {playing ? 'Pause' : 'Resume'}
            </button>

            <details className="simulation-options">
              <summary aria-label="Simulation controls">
                <Ellipsis size={20} />
              </summary>

              <div className="options-menu">
                <label>
                  Playback speed
                  <select
                    value={speed}
                    onChange={e => setSpeed(Number(e.target.value))}
                  >
                    {[1, 5, 10, 15, 20, 30, 60].map(v => (
                      <option key={v} value={v}>{v}×</option>
                    ))}
                  </select>
                </label>

                <button
                  disabled={loading || !connected}
                  onClick={() => {
                    setPlaying(false)
                    void advance(30)
                  }}
                >
                  <StepForward size={16} /> Step 30 seconds
                </button>

                <button
                  disabled={loading}
                  onClick={() => {
                    if (window.confirm('Reset the current simulation?')) {
                      void reset()
                    }
                  }}
                >
                  <RotateCcw size={16} /> Reset simulation
                </button>
              </div>
            </details>
          </div>
        </header>

        {error && (
          <div role="alert" className="error-banner">
            <span>{error}</span>
            <button onClick={() => void refresh()}>Reconnect</button>
          </div>
        )}

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
