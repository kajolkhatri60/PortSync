import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, Pause, Play, SlidersHorizontal, X,
} from 'lucide-react'
import { motion } from 'framer-motion'

import { useSimulationStore } from '../../store/simulationStore'
import { simulationTime } from '../../app/simulationTime'
import {
  forecastArrivals,
  remainingMoves,
  yardUsed,
} from '../command-center/selectors'

import TerminalViewport from './TerminalViewport'
import './DigitalTwin.css'

const readable = (status?: string) =>
  (status ?? 'unknown').replaceAll('_', ' ')

export default function DigitalTwin() {
  const {
    data, history, playing, speed, loading, error,
    setPlaying, setSpeed, advance, approveRecovery,
  } = useSimulationStore()

  const setReplayClock = useSimulationStore(s => s.setReplayClock)

  useEffect(() => {
    setReplayClock(null)
    setSpeed(10)
    setPlaying(true)

    return () => setReplayClock(null)
  }, [setPlaying, setSpeed, setReplayClock])

  const [selected, setSelected] = useState('C2')
  const [replayTime, setReplayTime] = useState<number | null>(null)
  const [preview, setPreview] = useState(false)

  const resumeAfterPreview = useRef(false)

  const recoveryDialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (preview) recoveryDialog.current?.showModal()
    else recoveryDialog.current?.close()
  }, [preview])

  if (!data) {
    return (
      <div className="dt-empty">
        {error ?? 'Connecting to terminal simulation…'}
      </div>
    )
  }

  const frames = history.length ? history : [data]

  const frame = replayTime === null
    ? data
    : frames.reduce((closest, candidate) =>
        Math.abs(candidate.metrics.time_s - replayTime) <
        Math.abs(closest.metrics.time_s - replayTime)
          ? candidate
          : closest,
      frames[0])

  const state = frame.state
  const now = frame.metrics.time_s
  const liveTime = data.metrics.time_s
  const replaying = replayTime !== null

  const cranes = state.cranes ?? []
  const vessels = state.vessels ?? []
  const berths = state.berths ?? []
  const yards = state.yards ?? []
  const trucks = state.trucks ?? []
  const trains = state.trains ?? []

  const activeDisruptions = (state.disruptions ?? [])
    .filter(d => d.status === 'active')

  const assets = [
    ...cranes.map(a => ({ id: a.id, name: `Crane ${a.id}`, type: 'QUAY CRANE' })),
    ...vessels.map(a => ({ id: a.id, name: a.name, type: 'VESSEL' })),
    ...berths.map(a => ({ id: a.id, name: `Berth ${a.id}`, type: 'BERTH' })),
    ...yards.map(a => ({ id: a.id, name: a.name, type: 'CONTAINER YARD' })),
    ...trucks.map(a => ({ id: a.id, name: a.id, type: 'TRUCK' })),
    ...trains.map(a => ({ id: a.id, name: a.id, type: 'RAIL SERVICE' })),
  ]

  const identity = assets.find(a => a.id === selected) ?? assets[0]

  const crane = cranes.find(a => a.id === identity?.id)
  const vessel = vessels.find(a => a.id === identity?.id)
  const berth = berths.find(a => a.id === identity?.id)
  const yard = yards.find(a => a.id === identity?.id)
  const truck = trucks.find(a => a.id === identity?.id)
  const train = trains.find(a => a.id === identity?.id)

  const asset = crane ?? vessel ?? berth ?? yard ?? truck ?? train

  const inspectedBerth = crane?.berth_id ?? berth?.id

  const associatedVessel = vessel ?? (
    inspectedBerth
      ? vessels.find(v => v.assigned_berth_id === inspectedBerth)
      : undefined
  )

  const failure = activeDisruptions.find(d =>
    d.resource_id === identity?.id ||
    (
      associatedVessel &&
      cranes.some(c =>
        c.id === d.resource_id &&
        c.berth_id === associatedVessel.assigned_berth_id
      )
    )
  )

  const metadata: [string, string][] = []

  if (crane || berth || vessel) {
    metadata.push(
      ['Assigned berth', crane?.berth_id ?? berth?.id ?? vessel?.assigned_berth_id ?? '—'],
      ['Current vessel', associatedVessel?.name ?? 'Vacant'],
      ['Remaining moves', associatedVessel
        ? String(remainingMoves(state, associatedVessel.id))
        : '—'],
    )
  }


  if (vessel) {
    metadata.push(
      ['Arrival', simulationTime(vessel.arrival_time_s).slice(0, 5)],
      ['Length', `${vessel.length_m} m`],
      ['Draft', `${vessel.draft_m} m`],
    )
  }

  if (yard) {
    const used = yardUsed(state, yard.id)

    metadata.push(
      ['Occupied capacity', `${used} TEU`],
      ['Total capacity', `${yard.capacity_teu} TEU`],
      ['Utilization', `${Math.round(used / yard.capacity_teu * 100)}%`],
    )
  }

  if (truck) {
    metadata.push(
      ['Fuel remaining', `${truck.fuel_percent}%`],
      ['Driver', truck.driver_id ?? 'Unassigned'],
      ['Location', truck.location],
    )
  }

  if (train) {
    metadata.push(
      ['Capacity', `${train.capacity_teu} TEU`],
      ['Departure', simulationTime(train.departure_time_s).slice(0, 5)],
    )
  }

  if (failure) {
    metadata.push([
      'Fault detected',
      simulationTime(failure.start_time_s).slice(0, 5),
    ])
  }

  const riskArrivals = forecastArrivals(state, now)
    .filter(row => row.readiness !== 'Planned')

  const events = [...(state.events ?? [])]
    .filter(event =>
      event.event_type.includes('disruption') ||
      event.event_type.includes('recovery') ||
      event.event_type.includes('warning') ||
      event.event_type.includes('capacity') ||
      event.event_type === 'berth_allocated' ||
      event.event_type === 'vessel_arrived' ||
      event.event_type === 'vessel_departed'
    )
    .sort((a, b) => b.time_s - a.time_s)

  const firstTime = frames[0].metrics.time_s
  const horizon = Math.max(firstTime + 1, liveTime)
  const span = horizon - firstTime

  const sliderTime = Math.max(
    firstTime,
    Math.min(liveTime, replayTime ?? liveTime)
  )

  const percentage = (sliderTime - firstTime) / span * 100

  const replay = (time: number) => {
    setPlaying(false)

    const requested = Math.max(
      firstTime,
      Math.min(liveTime, time)
    )

    const nearest = frames.reduce((closest, candidate) =>
      Math.abs(candidate.metrics.time_s - requested) <
      Math.abs(closest.metrics.time_s - requested)
        ? candidate
        : closest,
      frames[0])

    if (requested >= liveTime) {
      setReplayTime(null)
      setReplayClock(null)
      return
    }

    setReplayTime(requested)
    setReplayClock(nearest.metrics.time_s)
  }

  const togglePlayback = () => {
    if (replaying) {
      setReplayTime(null)
      setReplayClock(null)
      setPlaying(true)
    } else {
      setPlaying(!playing)
    }
  }

  const openPreview = () => {
    resumeAfterPreview.current = playing && !replaying
    setPlaying(false)
    setPreview(true)
  }

  const closePreview = () => {
    setPreview(false)

    if (resumeAfterPreview.current) {
      setPlaying(true)
    }
  }

  return (
    <div className="dt-screen">
      <header className="dt-page-header">
        <div>
          <h1>Digital twin</h1>
          <p>Terminal operations · Shift A</p>
        </div>

        <div className={`dt-disruption-count ${activeDisruptions.length ? 'active' : ''}`}>
          <i />
          {activeDisruptions.length} active disruption
          {activeDisruptions.length !== 1 ? 's' : ''}
        </div>
      </header>

      <div className="dt-workspace">
        <div className="dt-left">
          <TerminalViewport
            state={state}
            playing={playing && !replaying}
            replaying={replaying}
            speed={speed}
            selected={identity?.id ?? ''}
            onSelect={setSelected}
          />

          <section className="dt-timeline">
            <header>
              <h2>Simulation timeline</h2>
              <time>{simulationTime(now).slice(0, 5)}</time>
            </header>

            <div className="dt-scrubber">
              <div className="dt-track">
                <div style={{ width: `${percentage}%` }} />

                {Array.from({ length: 16 }, (_, i) => (
                  <i key={i} style={{ left: `${i / 15 * 100}%` }} />
                ))}

                {(data.state.disruptions ?? [])
                  .filter(d =>
                    d.start_time_s >= firstTime &&
                    d.start_time_s <= liveTime
                  )
                  .map(d => (
                  <b
                    key={d.id}
                    style={{ left: `${(d.start_time_s - firstTime) / span * 100}%` }}
                    title={`Disruption at ${simulationTime(d.start_time_s)}`}
                  />
                ))}
              </div>

              <input
                aria-label="Simulation replay timeline"
                type="range"
                min={firstTime}
                max={horizon}
                step={1}
                value={sliderTime}
                disabled={frames.length < 2}
                aria-valuetext={simulationTime(now)}
                onChange={e => replay(Number(e.target.value))}
              />
            </div>

            <div className="dt-time-labels">
              {[
                firstTime,
                Math.round(firstTime + span / 3),
                Math.round(firstTime + span * 2 / 3),
                horizon
              ].map((value, index) => (
                <time key={index}>{simulationTime(value).slice(0, 5)}</time>
              ))}
            </div>

            <div className="dt-playback">
              <div className="dt-playback-buttons">
                <button className="dt-outline" onClick={togglePlayback}>
                  {playing && !replaying ? <Pause size={12} /> : <Play size={12} />}
                  {playing && !replaying ? 'Pause' : replaying ? 'Go live' : 'Resume'}
                </button>

                <button
                  className="dt-outline"
                  disabled={loading}
                  onClick={() => {
                    if (replaying) {
                      replay(sliderTime + 60)
                      return
                    }

                    setPlaying(false)
                    void advance(60)
                  }}
                >
                  +1 min
                </button>

                <select
                  aria-label="Simulation playback speed"
                  value={speed}
                  onChange={e => setSpeed(Number(e.target.value))}
                >
                  {[1, 5, 10, 15, 20, 30, 60].map(value => (
                    <option value={value} key={value}>{value / 10}×</option>
                  ))}
                </select>
              </div>

              <span>
                {replaying
                  ? `Recorded snapshot · ${simulationTime(now)}`
                  : 'Drag to rotate · Hover to inspect'}
              </span>
            </div>
          </section>

          <section className="dt-event-log">
            <header>
              <h2>Event log</h2>
              <span>Click event to replay</span>
            </header>

            <div className="dt-events">
              {events.map(event => {
                const disruption = event.event_type.includes('disruption')
                const warning =
                  event.event_type.includes('warning') ||
                  event.event_type.includes('capacity')

                return (
                  <button
                    className="dt-event-row"
                    key={event.id}
                    onClick={() => {
                      replay(event.time_s)
                      if (event.resource_id && assets.some(a => a.id === event.resource_id)) {
                        setSelected(event.resource_id)
                      }
                    }}
                    title="Replay the nearest recorded snapshot"
                  >
                    <time>{simulationTime(event.time_s).slice(0, 5)}</time>
                    <span>{event.event_type === 'disruption_started' &&
                      cranes.some(c => c.id === event.resource_id)
                      ? `Crane ${event.resource_id} stopped · berth ${
                          cranes.find(c => c.id === event.resource_id)?.berth_id
                        } restricted`
                      : event.message}</span>
                    <b className={disruption ? 'danger' : warning ? 'warning' : ''}>
                      {disruption ? 'Disruption' : warning ? 'Warning' : 'Operations'}
                    </b>
                  </button>
                )
              })}

              {!events.length && (
                <p className="dt-no-events">No recorded events yet.</p>
              )}
            </div>
          </section>
        </div>

        <aside className="dt-inspector">
          <div className="dt-inspector-main">
            <header className="dt-section-heading">
              <h2>Asset inspector</h2>
              <SlidersHorizontal size={15} />
            </header>

            <select
              className="dt-asset-select"
              aria-label="Select terminal asset"
              value={identity?.id ?? ''}
              onChange={e => setSelected(e.target.value)}
            >
              {assets.map(item => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>

            <motion.div
              className="dt-asset-identity"
              key={identity?.id}
              initial={{ opacity: 0.65, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.2,
                ease: [0.16, 1, 0.3, 1],
              }}
            >
              <span>{identity?.type}</span>
              <h3>{identity?.name ?? 'Select an asset'}</h3>
              <p className={failure ? 'danger' : ''}>
                {readable(asset?.status)}
              </p>
            </motion.div>

            <dl className="dt-metadata">
              {metadata.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>

            <section className="dt-propagation">
              <h3>Disruption propagation</h3>

              {activeDisruptions.map(disruption => {
                const affectedCrane = cranes.find(c => c.id === disruption.resource_id)

                const affectedVessel = vessels.find(v =>
                  v.assigned_berth_id === affectedCrane?.berth_id
                )

                return (
                  <div key={disruption.id}>
                    <article>
                      <i className="danger" />
                      <div>
                        <strong>{affectedCrane ? 'Crane ' : ''}{disruption.resource_id} unavailable</strong>
                        <p>Fault reported at {simulationTime(disruption.start_time_s).slice(0, 5)}</p>
                      </div>
                    </article>

                    {affectedCrane && (
                      <article>
                        <i className="danger" />
                        <div>
                          <strong>Berth {affectedCrane.berth_id} restricted</strong>
                          <p>
                            {affectedVessel
                              ? `${affectedVessel.name} unloading interrupted`
                              : 'Crane unavailable for new assignments'}
                          </p>
                        </div>
                      </article>
                    )}
                  </div>
                )
              })}

              {riskArrivals.slice(0, 2).map(row => (
                <article key={row.vessel.id}>
                  <i className="warning" />
                  <div>
                    <strong>{row.vessel.name} arrival at risk</strong>
                    <p>Compatible berth availability may delay unloading.</p>
                  </div>
                </article>
              ))}

              {!activeDisruptions.length && !riskArrivals.length && (
                <p className="dt-no-events">No active disruption impact detected.</p>
              )}
            </section>
          </div>

          <div className="dt-inspector-actions">
            <p>
              Compare a spare-crane reassignment against the current plan.
            </p>

            <button className="dt-primary" onClick={openPreview}>
              Preview recovery <ArrowRight size={15} />
            </button>
          </div>
        </aside>
      </div>

      <footer className="dt-footer">
        <span>Demo terminal · Simulated data · 1x = 10 simulated seconds/sec</span>
        <span>
          {replaying ? 'Simulation replay' : 'Simulation playback'} · {simulationTime(now).slice(0, 5)}
        </span>
      </footer>

      <dialog
        ref={recoveryDialog}
        className="dt-recovery-dialog"
        onCancel={closePreview}
        onClick={e => {
          if (e.target === e.currentTarget) closePreview()
        }}
      >
        <div className="dt-recovery-body">
          <header>
            <h2>Recovery preview</h2>
            <button
              className="dt-outline"
              aria-label="Close recovery preview"
              onClick={closePreview}
            >
              <X size={16} />
            </button>
          </header>

          {replaying && (
            <p>Viewing historical state. Recovery approval is only available in the live simulation.</p>
          )}

          {(frame.recovery_options ?? []).map(option => (
            <article
              className="dt-recovery-option"
              key={`${option.vessel_id}:${option.target_berth}`}
            >
              <strong>{option.vessel_name}</strong>
              <p>{option.source_berth} → {option.target_berth} · {option.crane_id}</p>
              <p>
                Estimated time saved: <b>{Math.round(option.estimated_saving_s / 60)} min</b>
              </p>
            </article>
          ))}

          {!(frame.recovery_options ?? []).length && (
            <p>No feasible recovery assignment is currently available.</p>
          )}

          {error && <p role="alert" className="danger">{error}</p>}

          <button
            className="dt-primary"
            disabled={
              loading ||
              replaying ||
              !(data.recovery_options ?? []).length
            }
            onClick={async () => {
              if (await approveRecovery(data.state.revision ?? 0)) {
                setPreview(false)
                setPlaying(true)
              }
            }}
          >
            Approve recovery plan <ArrowRight size={15} />
          </button>
        </div>
      </dialog>
    </div>
  )
}
