import { rememberScenario } from './scenarioStorage'
import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Check,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react'
import { simulationApi } from '../../services/api'
import { useSimulationStore } from '../../store/simulationStore'
import RecoveryMap from './RecoveryMap'
import type {
  DisruptionKind,
  RecoveryConfig,
  RecoveryPolicy,
  SandboxFrame,
  SandboxResult,
  SandboxMetrics,
} from './types'
import './SimulationRecovery.css'

const DEFAULT_CONFIG: RecoveryConfig = {
  selected: ['crane', 'rail'],
  durations: {
    crane: 18,
    truck: 12,
    rail: 20,
    yard: 15,
  },
  policy: 'reassign_reroute',
}

const disruptions: {
  id: DisruptionKind
  label: string
}[] = [
  { id: 'crane', label: 'Crane outage' },
  { id: 'truck', label: 'Truck outage' },
  { id: 'rail', label: 'Rail delay' },
  { id: 'yard', label: 'Yard congestion' },
  { id: 'priority', label: 'Priority vessel' },
]

function clock(seconds: number, full = false) {
  const value = 8 * 3600 + 12 * 60 + seconds

  const h = String(
    Math.floor(value / 3600) % 24,
  ).padStart(2, '0')

  const m = String(
    Math.floor(value / 60) % 60,
  ).padStart(2, '0')

  const s = String(value % 60).padStart(2, '0')

  return full ? `${h}:${m}:${s}` : `${h}:${m}`
}

function fmt(value: number) {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(1)
}

function ComparisonPane({
  frame,
  optimized,
}: {
  frame: SandboxFrame
  optimized: boolean
}) {
  const waiting = frame.waiting.length

  return (
    <section className="sr-comparison">
      <div className="sr-panel-heading">
        <h3>
          {optimized
            ? 'With PortSync'
            : 'Without recovery'}
        </h3>

        <span className={
          waiting ? 'sr-red' : 'sr-teal'
        }>
          {waiting
            ? 'Queue forming'
            : optimized
              ? 'Recovery active'
              : 'Channel clear'}
        </span>
      </div>

      <RecoveryMap frame={frame} />

      <div className="sr-map-metrics">
        <div>
          <span>Vessels waiting</span>
          <strong className={
            waiting ? 'sr-red' : 'sr-teal'
          }>
            {waiting}
          </strong>
        </div>

        <div>
          <span>Containers dispatched</span>
          <strong>
            {frame.dispatched} / {frame.total}
          </strong>
        </div>
      </div>

      <div className={`sr-map-note ${
        waiting ? 'sr-red' : 'sr-teal'
      }`}>
        {waiting && !optimized ? (
          <>
            <AlertTriangle size={14} />
            <span>
              {frame.waiting[0].name} waiting for berth
            </span>
          </>
        ) : (
          <>
            <ArrowRight size={14} />
            <span>
              {optimized && frame.action
                ? frame.action
                : 'Monitoring terminal operations'}
            </span>
          </>
        )}
      </div>
    </section>
  )
}

function ImpactRow({
  title,
  healthy,
  without,
  optimized,
  unit = '',
  lowerIsBetter = false,
}: {
  title: string
  healthy: number
  without: number
  optimized: number
  unit?: string
  lowerIsBetter?: boolean
}) {
  const max = Math.max(
    healthy, without, optimized, 1,
  )

  return (
    <div className="sr-impact-row">
      <div>
        <h3>{title}</h3>
        <p>
          Healthy reference: {fmt(healthy)}{unit}
        </p>
      </div>

      <div className="sr-bar-group">
        {[
          { label: 'Without', value: without },
          { label: 'PortSync', value: optimized },
        ].map((item, index) => (
          <div
            key={item.label}
            className="sr-bar-row"
          >
            <span>{item.label}</span>

            <div className="sr-bar-track">
              <div
                className={`sr-bar ${
                  index === 0
                    ? lowerIsBetter
                      ? 'sr-bar-red'
                      : 'sr-bar-neutral'
                    : 'sr-bar-teal'
                }`}
                style={{
                  width: `${item.value / max * 100}%`,
                }}
              />
            </div>

            <strong>{fmt(item.value)}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function SimulationRecovery() {
  const [config, setConfig] = useState<RecoveryConfig>(
    DEFAULT_CONFIG,
  )
  const [applied, setApplied] = useState<RecoveryConfig>(
    DEFAULT_CONFIG,
  )

  const [result, setResult] =
    useState<SandboxResult | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [durationsOpen, setDurationsOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [approved, setApproved] = useState(false)
  const [showActions, setShowActions] = useState(false)

  const last = Math.max(
    0,
    (result?.without.frames.length ?? 1) - 1,
  )

  const running = playing && index < last

  const dirty =
    JSON.stringify(config) !== JSON.stringify(applied)

  // Suspend live playback while using the isolated lab.
  useEffect(() => {
    const store = useSimulationStore.getState()
    const wasPlaying = store.playing

    store.setPlaying(false)

    return () => {
      useSimulationStore.getState().setPlaying(wasPlaying)
    }
  }, [])

  // Calculate the initial scenario from the backend.
  useEffect(() => {
    const controller = new AbortController()

    simulationApi.recoverySandbox(
      DEFAULT_CONFIG,
      controller.signal,
    )
      .then(data => {
        if (controller.signal.aborted) return

        setResult(data)
        rememberScenario(DEFAULT_CONFIG)
        setIndex(0)
        setPlaying(true)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return

        setError(
          reason instanceof Error
            ? reason.message
            : 'Unable to calculate scenario.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!running || loading) return

    const timer = window.setInterval(() => {
      setIndex(previous =>
        Math.min(previous + 1, last),
      )
    }, 350)

    return () => window.clearInterval(timer)
  }, [running, last, loading])

  function toggleDisruption(id: DisruptionKind) {
    setConfig(previous => ({
      ...previous,
      selected: previous.selected.includes(id)
        ? previous.selected.filter(item => item !== id)
        : [...previous.selected, id],
    }))
  }

  async function runScenario() {
    if (loading) return

    setLoading(true)
    setPlaying(false)
    setError('')
    setApproved(false)

    try {
      const data =
        await simulationApi.recoverySandbox(config)

      setResult(data)
      setApplied(config)
      rememberScenario(config)
      setIndex(0)
      setPlaying(true)
      setDurationsOpen(false)
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to calculate scenario.',
      )
    } finally {
      setLoading(false)
    }
  }

  function togglePlayback() {
    if (index >= last) {
      setIndex(0)
      setPlaying(true)
    } else {
      setPlaying(!playing)
    }
  }

  const baseline = result?.without.frames[index]
  const optimized = result?.optimized.frames[index]

  const currentTime = baseline?.time_s ?? 0

  useEffect(() => {
    const topbar = document.querySelector('.topbar')

    topbar?.setAttribute(
      'data-sandbox-clock',
      `Isolated sandbox · ${clock(currentTime, true)}`,
    )

    return () => {
      topbar?.removeAttribute('data-sandbox-clock')
    }
  }, [currentTime])

  useEffect(() => {
    if (!reviewOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setReviewOpen(false)
      }
    }

    window.addEventListener('keydown', closeOnEscape)

    return () => {
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [reviewOpen])


  const saved = result
    ? Math.round(
        (
          result.without.metrics.waiting_minutes -
          result.optimized.metrics.waiting_minutes
        ) * 10,
      ) / 10
    : 0

  const metrics: {
    title: string
    key: keyof SandboxMetrics
    unit?: string
    lower?: boolean
  }[] = [
    {
      title: 'Vessel waiting time',
      key: 'waiting_minutes',
      unit: ' min',
      lower: true,
    },
    {
      title: 'Dispatched by 30 min',
      key: 'dispatched_30',
    },
    {
      title: 'Rail deadline misses',
      key: 'rail_deadline_misses',
      lower: true,
    },
  ]

  return (
    <div className="sr-page">
      <header className="sr-header">
        <div className="sr-title">
          <h1>Simulation &amp; recovery</h1>
          <p>
            See what fails, then watch PortSync recover
            {' · '}60-minute scenario · No live changes
          </p>
        </div>

        <section className="sr-test">
          <div className="sr-panel-heading">
            <h2>Test disruptions</h2>
            <span>{config.selected.length} selected</span>
          </div>

          <div className="sr-duration-anchor">
            <button
              className="sr-text-button"
              onClick={() =>
                setDurationsOpen(!durationsOpen)
              }
              aria-expanded={durationsOpen}
            >
              {durationsOpen
                ? <ChevronDown size={13} />
                : <ChevronRight size={13} />}
              Configure disruption durations
            </button>

            {durationsOpen && (
              <div className="sr-duration-menu">
                {disruptions
                  .filter(item => item.id !== 'priority')
                  .map(item => (
                    <label key={item.id}>
                      {item.label}
                      <span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={config.durations[item.id]}
                          onChange={event => {
                            const value = Number(
                              event.target.value,
                            )

                            setConfig(previous => ({
                              ...previous,
                              durations: {
                                ...previous.durations,
                                [item.id]: Math.min(
                                  30,
                                  Math.max(1, value),
                                ),
                              },
                            }))
                          }}
                        />
                        min
                      </span>
                    </label>
                  ))}
              </div>
            )}
          </div>

          <div className="sr-test-controls">
            <div className="sr-checkboxes">
              {disruptions.map(item => (
                <label key={item.id}>
                  <input
                    type="checkbox"
                    checked={config.selected.includes(
                      item.id,
                    )}
                    onChange={() =>
                      toggleDisruption(item.id)
                    }
                  />
                  {item.label}
                </label>
              ))}
            </div>

            <button
              className="sr-primary"
              disabled={loading}
              onClick={() => void runScenario()}
            >
              {loading
                ? 'Calculating…'
                : 'Run scenario'}
            </button>
          </div>
        </section>
      </header>

      {error && (
        <div role="alert" className="sr-error">
          {error}
        </div>
      )}

      <div className="sr-workspace">
        <section className="sr-replay">
          <header className="sr-replay-heading">
            <div>
              <h2>Same disruption. Two outcomes.</h2>
              <p>Synchronized replay · same arrivals</p>
            </div>

            <time>{clock(currentTime)}</time>
          </header>

          {baseline && optimized ? (
            <div className="sr-comparison-grid">
              <ComparisonPane
                frame={baseline}
                optimized={false}
              />

              <ComparisonPane
                frame={optimized}
                optimized
              />
            </div>
          ) : (
            <div className="sr-empty">
              {loading
                ? 'Calculating synchronized scenarios…'
                : 'Run a scenario to begin the comparison.'}
            </div>
          )}

          <div className="sr-playback">
            <div className="sr-playback-row">
              <button
                className="sr-outline"
                disabled={!result || loading}
                onClick={togglePlayback}
              >
                {running
                  ? <Pause size={14} />
                  : <Play size={14} />}
                {running ? 'Pause' : 'Play'}
              </button>

              <div className="sr-timeline">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, last)}
                  value={index}
                  disabled={!result || loading}
                  aria-label="Simulation timeline"
                  onChange={event => {
                    setPlaying(false)
                    setIndex(Number(event.target.value))
                  }}
                  style={{
                    background: `linear-gradient(to right,
                      #3F626E ${last ? index / last * 100 : 0}%,
                      #DEDDD7 ${last ? index / last * 100 : 0}%)`,
                  }}
                />

                <div className="sr-timeline-labels">
                  {[0, 900, 1800, 2700, 3600].map(time => (
                    <span key={time}>
                      {clock(time)}
                    </span>
                  ))}
                </div>
              </div>

              <button
                className="sr-outline"
                disabled={!result || loading}
                onClick={() => {
                  setIndex(0)
                  setPlaying(true)
                }}
              >
                <RotateCcw size={14} />
                Restart
              </button>
            </div>

            <div className="sr-playback-caption">
              <span>
                Slate = operating · Terracotta =
                waiting / blocked
              </span>

              <span>
                {dirty
                  ? 'Settings changed · Run scenario'
                  : result
                    ? `Scenario calculated · ${result.vessels_total} vessels`
                    : 'Awaiting calculation'}
              </span>
            </div>
          </div>
        </section>

        <aside className="sr-impact">
          <section className="sr-impact-top">
            <header className="sr-impact-heading">
              <div>
                <h2>Projected impact</h2>
                <p>Same 60-minute scenario</p>
              </div>

              <div className="sr-saving">
                <strong className={
                  saved < 0 ? 'sr-red' : 'sr-teal'
                }>
                  {result
                    ? saved >= 0
                      ? `${fmt(saved)} min saved`
                      : `${fmt(Math.abs(saved))} min added`
                    : '—'}
                </strong>
                <p>Total vessel waiting time</p>
              </div>
            </header>

            {result ? (
              <div className="sr-impact-metrics">
                {metrics.map(metric => (
                  <ImpactRow
                    key={metric.key}
                    title={metric.title}
                    healthy={
                      result.healthy[metric.key]
                    }
                    without={
                      result.without.metrics[metric.key]
                    }
                    optimized={
                      result.optimized.metrics[metric.key]
                    }
                    unit={metric.unit}
                    lowerIsBetter={metric.lower}
                  />
                ))}
              </div>
            ) : (
              <div className="sr-empty">
                Awaiting impact calculation
              </div>
            )}
          </section>

          <section className="sr-policy">
            <div className="sr-panel-heading">
              <h2>Recovery policy</h2>
              <select
                value={config.policy}
                onChange={event =>
                  setConfig(previous => ({
                    ...previous,
                    policy: event.target
                      .value as RecoveryPolicy,
                  }))
                }
              >
                <option value="reassign_reroute">
                  Reassign + reroute
                </option>
                <option value="reassign">
                  Reassign only
                </option>
              </select>
            </div>

            <p className="sr-tradeoff">
              {result
                ? `${result.optimized.metrics.diversions} cargo diversions · ${result.optimized.metrics.model_cost_units} extra model cost units`
                : 'Recovery cost calculated with scenario'}
            </p>

            <button
              className="sr-text-button"
              onClick={() => setShowActions(!showActions)}
              aria-expanded={showActions}
            >
              {showActions
                ? <ChevronDown size={13} />
                : <ChevronRight size={13} />}
              Recovery actions, assumptions and trade-offs
            </button>

            {showActions && result && (
              <div className="sr-action-list">
                <p>
                  Rail deadlines use original planned
                  delivery times. Two illustrative cost
                  units are counted per road diversion.
                </p>

                <p>
                  {result.deadline_count} original rail
                  containers have a scheduled deadline.
                </p>

                {result.optimized.actions.length ? (
                  result.optimized.actions.map(
                    (action, i) => (
                      <div
                        key={`${action.time_s}-${i}`}
                        className="sr-action-item"
                      >
                        <time>{clock(action.time_s)}</time>
                        <span>{action.message}</span>
                      </div>
                    ),
                  )
                ) : (
                  <p>No feasible recovery action used.</p>
                )}
              </div>
            )}

            <button
              className="sr-primary sr-review-button"
              disabled={
                !result || loading || dirty || approved
              }
              onClick={() => {
                setPlaying(false)
                setReviewOpen(true)
              }}
            >
              {approved
                ? 'Recovery plan reviewed'
                : 'Review recovery plan'}
              {approved
                ? <Check size={14} />
                : null}
            </button>
          </section>
        </aside>
      </div>

      <footer className="sr-footer">
        <span>
          Demo terminal · Calculated from synthetic inputs
        </span>

        <span>
          {approved
            ? 'Sandbox plan approved · No live changes'
            : 'No plan approved'}
        </span>
      </footer>

      {reviewOpen && result && (
        <div
          className="sr-modal-backdrop"
          onClick={() => setReviewOpen(false)}
        >
          <section
            className="sr-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Review recovery plan"
            onClick={event => event.stopPropagation()}
          >
            <header className="sr-panel-heading">
              <h2>Review recovery plan</h2>

              <button
                className="sr-icon-button"
                aria-label="Close review"
                onClick={() => setReviewOpen(false)}
              >
                <X size={18} />
              </button>
            </header>

            <p>
              This approval applies only to this
              isolated experiment. Live terminal
              assignments will not change.
            </p>

            <div className="sr-review-summary">
              <span>Vessel waiting time</span>
              <strong>
                {fmt(
                  result.without.metrics.waiting_minutes,
                )} → {fmt(
                  result.optimized.metrics.waiting_minutes,
                )} min
              </strong>

              <span>Dispatched by 30 min</span>
              <strong>
                {result.without.metrics.dispatched_30}
                {' → '}
                {result.optimized.metrics.dispatched_30}
              </strong>

              <span>Cargo diversions</span>
              <strong>
                {result.optimized.metrics.diversions}
              </strong>
            </div>

            <div className="sr-modal-actions">
              <button
                className="sr-outline"
                onClick={() => setReviewOpen(false)}
              >
                Cancel
              </button>

              <button
                className="sr-primary"
                onClick={() => {
                  setApproved(true)
                  setReviewOpen(false)
                }}
              >
                Approve sandbox plan
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
