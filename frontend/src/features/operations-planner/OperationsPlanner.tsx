import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock3,
  Minus,
} from 'lucide-react'

import { simulationApi } from '../../services/api'
import { useSimulationStore } from '../../store/simulationStore'
import { simulationTime } from '../../app/simulationTime'

import type {
  PlannerData,
  ScheduleSlot,
} from './types'

import './OperationsPlanner.css'

const clock = (seconds: number | null | undefined) =>
  seconds == null
    ? '—'
    : simulationTime(seconds).slice(0, 5)

const minutes = (seconds: number | null | undefined) =>
  seconds == null
    ? '—'
    : `${Math.ceil(Math.max(0, seconds) / 60)} min`

const shortName = (name: string) =>
  name.replace(/^MV\s+/i, '')

function BerthSchedule({
  plan,
  slots,
  picked,
  onPick,
}: {
  plan: PlannerData
  slots: ScheduleSlot[]
  picked?: string
  onPick: (id: string) => void
}) {
  const span = Math.max(
    1,
    plan.horizon_s - plan.time_s
  )

  const position = (time: number) =>
    Math.max(
      0,
      Math.min(100, (time - plan.time_s) / span * 100)
    )

  return (
    <div className="op-schedule-grid">
      <div className="op-schedule-axis">
        <span>Berth</span>

        <div>
          {Array.from({ length: 6 }, (_, i) => (
            <time key={i}>
              {clock(plan.time_s + span * i / 5)}
            </time>
          ))}
        </div>
      </div>

      {plan.berths.map(berth => (
        <div className="op-schedule-row" key={berth.id}>
          <div className="op-berth-name">
            {berth.id} / {berth.crane_id ?? '—'}
          </div>

          <div className="op-lane">
            {Array.from({ length: 6 }, (_, i) => (
              <i
                className="op-grid-line"
                key={i}
                style={{ left: `${i * 20}%` }}
              />
            ))}

            {plan.outages
              .filter(outage => outage.berth_id === berth.id)
              .map(outage => (
                <div
                  className="op-outage"
                  key={`${outage.crane_id}:${outage.start_s}`}
                  style={{
                    left: `${position(outage.start_s)}%`,
                    width: `${
                      position(outage.end_s)
                      - position(outage.start_s)
                    }%`,
                  }}
                  title={`${outage.crane_id} unavailable until ${clock(outage.end_s)}`}
                >
                  {outage.crane_id} outage until {clock(outage.end_s)}
                </div>
              ))}

            {slots
              .filter(slot => slot.berth_id === berth.id)
              .map(slot => {
                const disrupted = plan.outages.some(outage =>
                  outage.berth_id === slot.berth_id &&
                  outage.start_s < slot.end_s &&
                  outage.end_s > slot.start_s
                )

                const selectable = plan.vessels.some(
                  vessel => vessel.id === slot.vessel_id
                )

                return (
                  <button
                    key={`${slot.vessel_id}:${slot.start_s}`}
                    type="button"
                    className={[
                      'op-slot',
                      slot.fixed ? 'fixed' : 'planned',
                      disrupted ? 'disrupted' : '',
                      slot.vessel_id === picked ? 'selected' : '',
                    ].join(' ')}
                    style={{
                      left: `${position(slot.start_s)}%`,
                      width: `${
                        Math.max(
                          0,
                          position(slot.end_s)
                          - position(slot.start_s)
                        )
                      }%`,
                    }}
                    disabled={!selectable}
                    onClick={() => onPick(slot.vessel_id)}
                    title={`${slot.vessel_name} · ${clock(slot.start_s)}–${clock(slot.end_s)}`}
                  >
                    {shortName(slot.vessel_name)}
                  </button>
                )
              })}
          </div>
        </div>
      ))}
    </div>
  )
}

export default function OperationsPlanner() {
  const {
    data,
    playing,
    loading,
    setPlaying,
    refresh,
  } = useSimulationStore()

  const wasPlaying = useRef(
    useSimulationStore.getState().playing
  )

  const [plan, setPlan] = useState<PlannerData | null>(null)
  const [vesselId, setVesselId] = useState<string>()
  const [berthId, setBerthId] = useState<string>()
  const [view, setView] = useState<'current' | 'proposed'>(
    'proposed'
  )
  const [dismissed, setDismissed] = useState(false)
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const previousPlaying = wasPlaying.current

    setPlaying(false)

    return () => {
      setPlaying(previousPlaying)
    }
  }, [setPlaying])

  const revision = data?.state.revision

  useEffect(() => {
    const controller = new AbortController()

    simulationApi.planner(vesselId, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setPlan(result)
          setError('')
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Forecast unavailable'
          )
        }
      })

    return () => controller.abort()
  }, [vesselId, revision, reload])

  if (!plan) {
    return (
      <section className="op-screen">
        <header className="op-header">
          <h1>Operations planner</h1>
          <p>Berth, equipment and inland dispatch assignments</p>
        </header>

        <div className="op-empty">
          {error || 'Calculating the current berth schedule…'}

          {error && (
            <button
              className="op-secondary"
              onClick={() => setReload(value => value + 1)}
            >
              Retry
            </button>
          )}
        </div>
      </section>
    )
  }

  const selected = plan.selected

  const chosen = plan.alternatives.find(
    alternative =>
      alternative.berth_id === (
        berthId ?? plan.recommended_berth
      )
  )

  const current = selected?.current

  const currentBerth = plan.berths.find(
    berth => berth.id === current?.berth_id
  )

  const currentWait =
    current && selected
      ? Math.max(
          0,
          current.start_s - selected.arrival_time_s
        )
      : null

  const changed = chosen?.berth_id !== current?.berth_id

  const stale =
    revision !== plan.revision ||
    (vesselId != null && vesselId !== selected?.id)

  const canApprove =
    !!selected &&
    !!chosen?.can_approve &&
    changed &&
    !dismissed &&
    !stale &&
    !playing &&
    !loading &&
    !approving

  const useProposal =
    view === 'proposed' &&
    !dismissed &&
    !!chosen?.can_approve

  const displayedSlots = useProposal
    ? chosen.slots
    : plan.current_slots

  const resources = chosen?.resources

  const activeOutage = plan.outages.find(
    outage => outage.status === 'active'
  )

  const selectVessel = (id: string) => {
    setVesselId(id)
    setBerthId(undefined)
    setDismissed(false)
    setNotice('')
    setView('proposed')
  }

  const approve = async () => {
    if (!canApprove || !selected || !chosen) return

    setApproving(true)
    setError('')

    try {
      await simulationApi.approvePlan(
        selected.id,
        chosen.berth_id,
        plan.revision,
      )

      setNotice(
        `${selected.name} · ${chosen.berth_id} approved`
      )

      setView('current')
      setDismissed(true)
      await refresh()
      setReload(value => value + 1)
    } catch {
      setError(
        'Approval could not be completed. Review the latest schedule.'
      )

      await refresh()
      setReload(value => value + 1)
    } finally {
      setApproving(false)
    }
  }

  return (
    <section className="op-screen">
      <header className="op-header">
        <div>
          <h1>Operations planner</h1>
          <p>Berth, equipment and inland dispatch assignments</p>
        </div>

        <span>Shift A · 06:00 – 14:00</span>
      </header>

      <section className={`op-alert ${activeOutage ? 'warning' : ''}`}>
        {activeOutage
          ? <AlertTriangle size={20} />
          : <Check size={20} />
        }

        <div>
          <strong>
            {activeOutage
              ? `Crane ${activeOutage.crane_id} unavailable`
              : 'Terminal allocation status'
            }

            {selected && currentWait !== null && currentWait > 0
              ? ` · ${selected.name} waiting`
              : ''}
          </strong>

          <p>
            {activeOutage
              ? `Estimated repair at ${clock(activeOutage.end_s)}. `
              : 'No active crane interruption. '}

            {selected
              ? `Current forecast for ${selected.name}: ${
                  currentWait == null
                    ? 'no available berth within 30 minutes.'
                    : `${minutes(currentWait)} waiting time.`
                }`
              : 'No upcoming vessels require review.'}
          </p>
        </div>

        <span>
          {stale
            ? 'Updating forecast'
            : activeOutage ? 'Review required' : 'Operational'}
        </span>
      </section>

      <div className="op-workspace">
        <div className="op-left">

          <section className="op-schedule">
            <header className="op-section-header">
              <h2>Berth schedule · next 30 min</h2>

              <div className="op-segments">
                <button
                  className={view === 'current' ? 'active' : ''}
                  onClick={() => setView('current')}
                  aria-pressed={view === 'current'}
                >
                  Current
                </button>

                <button
                  className={view === 'proposed' ? 'active' : ''}
                  onClick={() => {
                    setView('proposed')
                    setDismissed(false)
                  }}
                  aria-pressed={view === 'proposed'}
                  disabled={!chosen?.can_approve}
                >
                  Proposed
                </button>
              </div>
            </header>

            <BerthSchedule
              plan={plan}
              slots={displayedSlots}
              picked={selected?.id}
              onPick={selectVessel}
            />

            <div className="op-legend">
              <span><i className="fixed" /> In progress / fixed</span>
              <span><i className="planned" /> Planned</span>
              <span><i className="disrupted" /> Disrupted</span>
            </div>
          </section>

          <div className="op-vessel-strip">
            <div>
              <div className="op-vessel-title">
                <select
                  value={selected?.id ?? ''}
                  aria-label="Select vessel for allocation"
                  onChange={event => selectVessel(event.target.value)}
                  disabled={!plan.vessels.length}
                >
                  {!selected && (
                    <option value="">No vessels awaiting allocation</option>
                  )}

                  {plan.vessels.map(vessel => (
                    <option key={vessel.id} value={vessel.id}>
                      {vessel.name}
                    </option>
                  ))}
                </select>

                {selected && <strong>· {selected.moves} moves</strong>}
              </div>

              <p>
                ETA {clock(selected?.arrival_time_s)}
                {' · '}
                Berth {useProposal ? chosen.berth_id : current?.berth_id ?? '—'}
                {' · '}
                Departure {clock(useProposal ? chosen.end_s : current?.end_s)}
              </p>
            </div>

            <span className="op-plan-tag">
              {useProposal ? 'Proposed' : 'Current'}
            </span>
          </div>

          <section className="op-alternatives">
            <header className="op-section-header">
              <h2>
                Allocation alternatives
                {selected ? ` · ${selected.name}` : ''}
              </h2>
              <span>Ranked by earliest feasible start</span>
            </header>

            <div className="op-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Berth / crane</th>
                    <th>Start</th>
                    <th>Wait</th>
                    <th>Inland route</th>
                    <th>Assessment</th>
                  </tr>
                </thead>

                <tbody>
                  {plan.alternatives.map(alternative => (
                    <tr
                      key={alternative.berth_id}
                      className={
                        alternative.berth_id === chosen?.berth_id &&
                        !dismissed
                          ? 'selected'
                          : ''
                      }
                    >
                      <td>
                        <label>
                          <input
                            type="radio"
                            name="berth-alternative"
                            checked={
                              alternative.berth_id === chosen?.berth_id &&
                              !dismissed
                            }
                            disabled={!alternative.can_approve}
                            onChange={() => {
                              setBerthId(alternative.berth_id)
                              setDismissed(false)
                              setNotice('')
                              setView('proposed')
                            }}
                          />
                          {alternative.berth_id} / {alternative.crane_id ?? '—'}
                        </label>
                      </td>

                      <td>{clock(alternative.start_s)}</td>
                      <td>{minutes(alternative.wait_s)}</td>
                      <td>{alternative.route}</td>

                      <td className={
                        alternative.can_approve
                          ? 'op-feasible'
                          : 'op-unavailable'
                      }>
                        {alternative.assessment}
                      </td>
                    </tr>
                  ))}

                  {!plan.alternatives.length && (
                    <tr>
                      <td colSpan={5}>
                        No vessels awaiting an allocation decision.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="op-resources">
            <div>
              <span>Prime mover</span>
              <strong>{resources?.truck_id ?? 'Not forecast'}</strong>
              <small>
                {resources?.fuel_percent != null
                  ? `${Math.round(resources.fuel_percent)}% fuel`
                  : 'Road assignment pending'}
              </small>
            </div>

            <div>
              <span>Assigned driver</span>
              <strong>{resources?.driver_name ?? '—'}</strong>
              <small>Forecast assignment</small>
            </div>

            <div>
              <span>Warehouse / yard</span>
              <strong>{resources?.yard_name ?? '—'}</strong>
              <small>
                {resources?.yard_free_teu != null
                  ? `${resources.yard_free_teu} TEU free at transfer`
                  : 'Transfer not yet forecast'}
              </small>
            </div>

            <div>
              <span>Outbound dispatch</span>
              <strong>
                {resources?.outbound_mode
                  ? `${resources.outbound_mode} · ${clock(resources.outbound_s)}`
                  : 'Pending'}
              </strong>
              <small>No reservation until dispatch</small>
            </div>
          </section>

        </div>

        <aside className="op-proposal">
          <header className="op-section-header">
            <h2>Proposed change</h2>
            <span>
              {notice ? 'Reviewed' : dismissed ? 'Discarded' : 'Draft'}
            </span>
          </header>

          {selected && chosen && !dismissed ? (
            <>
              <section className="op-change">
                <span>{selected.name}</span>

                <h3>
                  {changed
                    ? `Move to berth ${chosen.berth_id}`
                    : `Keep berth ${chosen.berth_id}`}
                </h3>

                <p>
                  {chosen.can_approve
                    ? `Crane ${chosen.crane_id} can serve this vessel from ${clock(chosen.start_s)}. Estimated completion at ${clock(chosen.end_s)}.`
                    : chosen.assessment}
                </p>

                <div className="op-change-route">
                  <span>
                    {current?.berth_id ?? 'Unassigned'}
                    {currentBerth?.crane_id
                      ? ` / ${currentBerth.crane_id}`
                      : ''}
                  </span>

                  <ArrowRight size={14} />

                  <strong>
                    {chosen.berth_id} / {chosen.crane_id ?? '—'}
                  </strong>
                </div>
              </section>

              <section className="op-impact">
                <div className="op-impact-row heading">
                  <span>Impact</span>
                  <span>Current</span>
                  <span>Proposed</span>
                </div>

                <div className="op-impact-row">
                  <span>Vessel wait</span>
                  <span>{minutes(currentWait)}</span>
                  <strong>{minutes(chosen.wait_s)}</strong>
                </div>

                <div className="op-impact-row">
                  <span>Vessel departs</span>
                  <span>{clock(current?.end_s)}</span>
                  <strong>{clock(chosen.end_s)}</strong>
                </div>

                <div className="op-impact-row">
                  <span>Active jobs moved</span>
                  <span>{plan.current_active_jobs_moved}</span>
                  <span>{chosen.active_jobs_moved}</span>
                </div>
              </section>

              <section className="op-checks">
                <h2>Feasibility checks</h2>

                {[
                  {
                    ok: chosen.start_s != null,
                    text: 'Berth and crane available at forecast start',
                  },
                  {
                    ok: chosen.active_preserved,
                    text: 'Existing active operations preserved',
                  },
                  {
                    ok: chosen.end_s != null,
                    text: 'Compatible yard transfer and unloading complete',
                  },
                ].map(check => (
                  <div key={check.text}>
                    {check.ok
                      ? <Check size={14} />
                      : <Minus size={14} />
                    }

                    <span>{check.text}</span>
                  </div>
                ))}
              </section>
            </>
          ) : (
            <div className="op-no-proposal">
              <Clock3 size={24} />

              <h3>
                {notice
                  ? 'Allocation approved'
                  : dismissed
                    ? 'Current plan retained'
                    : 'No feasible change'}
              </h3>

              <p>
                {notice ||
                  'Select an available vessel and feasible berth to review a new allocation.'}
              </p>
            </div>
          )}

          <div className="op-actions">
            {error && (
              <p className="op-error" role="alert">{error}</p>
            )}

            {playing ? (
              <button
                className="op-primary"
                onClick={() => setPlaying(false)}
              >
                Pause & review
              </button>
            ) : (
              <button
                className="op-primary"
                disabled={!canApprove}
                onClick={() => void approve()}
              >
                {approving
                  ? 'Approving…'
                  : 'Review & approve change'}

                <ArrowRight size={15} />
              </button>
            )}

            <button
              className="op-secondary"
              disabled={approving}
              onClick={() => {
                setDismissed(true)
                setView('current')
                setNotice('')
              }}
            >
              Keep current plan
            </button>
          </div>
        </aside>
      </div>

      <footer className="op-footer">
        <span>
          Demo terminal · Simulation-based forecast · {clock(plan.time_s)}
        </span>

        <span>
          {notice ||
            (stale
              ? 'Updating forecast…'
              : playing
                ? 'Live simulation'
                : 'Review paused · Draft does not change assignments')}
        </span>
      </footer>
    </section>
  )
}
