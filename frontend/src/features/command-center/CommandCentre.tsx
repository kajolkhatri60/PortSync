import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight, ChevronRight, CircleCheck,
  Clock3, FlaskConical, X,
} from 'lucide-react'

import { useSimulationStore } from '../../store/simulationStore'
import type { DashboardData, RecoveryOption } from '../../services/api'
import { simulationTime } from '../../app/simulationTime'
import { forecastArrivals, inPort, yardUsed } from './selectors'
import TerminalOverview from './TerminalOverview'
import './CommandCentre.css'

type DialogKind = 'simulation' | 'recovery'

const minutes = (seconds: number) =>
  `${(seconds / 60).toFixed(seconds % 60 ? 1 : 0)} min`

function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()

    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="cc-dialog"
      aria-labelledby="cc-dialog-title"
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="cc-dialog-body">
        <header>
          <h2 id="cc-dialog-title">{title}</h2>
          <button
            className="cc-icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

function RecoveryValues({ option }: { option: RecoveryOption }) {
  return (
    <div className="cc-recovery-values">
      <div>
        <span>Without recovery:</span>
        <strong>{minutes(option.repair_wait_s)}</strong>
      </div>
      <div>
        <span>Proposed delay:</span>
        <strong>{minutes(option.transfer_s)}</strong>
      </div>
    </div>
  )
}

function CommandDialog({
  kind,
  data,
  close,
}: {
  kind: DialogKind
  data: DashboardData
  close: () => void
}) {
  const { state } = data

  const {
    loading, error, loadIncident,
    disrupt, approveRecovery, refresh,
  } = useSimulationStore()

  const [resource, setResource] = useState('')
  const [duration, setDuration] = useState(600)

  const options = data.recovery_options ?? []

  const candidates = [
    ...(state.cranes ?? []),
    ...(state.trucks ?? []),
    ...(state.trains ?? []),
  ].filter(r =>
    ['available', 'operating'].includes(r.status ?? '') &&
    !(state.disruptions ?? []).some(
      d => d.resource_id === r.id && d.status !== 'resolved'
    )
  )

  return (
    <Modal
      title={kind === 'simulation' ? 'Simulation controls' : 'Recovery options'}
      onClose={close}
    >
      {kind === 'simulation' ? (
        <>
          <p className="cc-dialog-copy">
            Load a prepared incident or inject a disruption into the current terminal.
          </p>

          <button
            className="cc-demo-button"
            disabled={loading}
            onClick={async () => {
              if (
                (state.time_s ?? 0) > 0 &&
                !window.confirm('Replace the current simulation?')
              ) return

              if (await loadIncident()) close()
            }}
          >
            <FlaskConical size={19} />

            <div>
              <strong>Load incident demo</strong>
              <span>Review a prepared terminal disruption.</span>
            </div>

            <ChevronRight size={16} />
          </button>

          <div className="cc-form-divider">Inject a disruption</div>

          <label className="cc-field">
            Equipment
            <select
              value={resource}
              onChange={e => setResource(e.target.value)}
            >
              <option value="">Select equipment</option>

              {candidates.map(r => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.status}
                </option>
              ))}
            </select>
          </label>

          <label className="cc-field">
            Disruption duration
            <select
              value={duration}
              onChange={e => setDuration(Number(e.target.value))}
            >
              {[120, 300, 600, 900].map(v => (
                <option key={v} value={v}>{minutes(v)}</option>
              ))}
            </select>
          </label>

          <p className="cc-dialog-copy">
            Resume the simulation to process the scheduled disruption.
          </p>

          {error && <div role="alert" className="cc-dialog-error">{error}</div>}

          <button
            className="cc-primary"
            disabled={loading || !resource}
            onClick={async () => {
              if (await disrupt(resource, duration)) close()
            }}
          >
            Inject disruption <ArrowRight size={16} />
          </button>
        </>
      ) : options.length ? (
        <>
          <p className="cc-dialog-copy">
            These feasible transfers are calculated from the current terminal state.
            Approving recovery allows the optimizer to choose compatible assignments.
          </p>

          <div className="cc-recovery-list">
            {options.map(option => (
              <article
                className="cc-recovery-option"
                key={`${option.vessel_id}:${option.target_berth}`}
              >
                <strong>{option.vessel_name}</strong>
                <p>
                  {option.source_berth} → {option.target_berth} · Crane {option.crane_id}
                </p>

                <RecoveryValues option={option} />

                <span className="cc-saving">
                  Estimated saving: {minutes(option.estimated_saving_s)}
                </span>
              </article>
            ))}
          </div>

          {error && (
            <div role="alert" className="cc-dialog-error">
              {error}
              <button onClick={() => void refresh()}>Refresh options</button>
            </div>
          )}

          <button
            className="cc-primary"
            disabled={loading}
            onClick={async () => {
              if (await approveRecovery(state.revision ?? 0)) close()
            }}
          >
            Approve recovery plan <ArrowRight size={16} />
          </button>
        </>
      ) : (
        <div className="cc-empty">
          <CircleCheck size={26} />
          <strong>No feasible recovery assignment</strong>
          <p>
            Resources may be operating normally, or suitable replacement
            equipment is unavailable.
          </p>
          <button className="cc-secondary" onClick={close}>Return to command centre</button>
        </div>
      )}
    </Modal>
  )
}

export default function CommandCentre() {
  const { data, loading, error, refresh, setPlaying } = useSimulationStore()

  const [selected, setSelected] = useState('')
  const [dialog, setDialog] = useState<DialogKind | null>(null)

  const resumeAfterDialog = useRef(true)

  useEffect(() => {
    setPlaying(true)
  }, [setPlaying])


  if (!data) {
    return (
      <div className="cc-loading">
        {error ? (
          <>
            <strong>Terminal connection interrupted</strong>
            <p>{error}</p>
            <button
              className="cc-secondary"
              disabled={loading}
              onClick={() => void refresh()}
            >
              Reconnect
            </button>
          </>
        ) : (
          <div className="cc-skeleton" aria-label="Loading terminal" role="status">
            <div /><div /><div />
          </div>
        )}
      </div>
    )
  }

  const { state, metrics } = data
  const now = metrics.time_s

  const vessels = state.vessels ?? []
  const berths = state.berths ?? []
  const cranes = state.cranes ?? []
  const disruptions = state.disruptions ?? []

  const active = disruptions.filter(d => d.status === 'active')

  const scheduled = disruptions.filter(
    d => d.status !== 'active' && d.status !== 'resolved'
  )

  const occupied = vessels.filter(v => inPort(v.status))

  const restricted = berths.filter(b =>
    occupied.some(v => v.assigned_berth_id === b.id) &&
    cranes.some(c => c.berth_id === b.id && c.status === 'out_of_service')
  )

  const chosen = berths.some(b => b.id === selected)
    ? selected
    : restricted[0]?.id ?? berths[0]?.id ?? ''

  const yardRisks = (state.yards ?? [])
    .map(y => ({
      ...y,
      percent: yardUsed(state, y.id) / y.capacity_teu * 100,
    }))
    .filter(y => y.percent >= 80)

  const arrivals = forecastArrivals(state, now)
  const proposal = (data.recovery_options ?? [])[0]
  const transferring = vessels.find(v => v.status === 'reberthing')

  const events = state.events ?? []
  const lastEvent = events[events.length - 1]

  const hour = Number(simulationTime(now).slice(0, 2))

  const shift = hour >= 6 && hour < 14
    ? 'A · 06:00–14:00'
    : hour >= 14 && hour < 22
      ? 'B · 14:00–22:00'
      : 'C · 22:00–06:00'

  const open = (kind: DialogKind) => {
    resumeAfterDialog.current =
      useSimulationStore.getState().playing

    setPlaying(false)
    setDialog(kind)
  }

  const closeDialog = () => {
    setDialog(null)
    setPlaying(resumeAfterDialog.current)
  }

  return (
    <div className="cc-screen">
      <div className="cc-title-row">
        <div>
          <h1>Command centre</h1>
          <p>Terminal operations · Shift overview</p>
        </div>

        <span className="cc-shift">Shift {shift}</span>
      </div>

      <section className="cc-kpis" aria-label="Operational metrics">
        <div>
          <strong>{occupied.length + metrics.vessels_waiting}</strong>
          <span>Vessels in port</span>
          <small>
            {occupied.length} berthed · {metrics.vessels_waiting} waiting
          </small>
        </div>

        <div>
          <strong>{metrics.berths_occupied} / {metrics.berths_total}</strong>
          <span>Berths occupied</span>
          <small>{restricted.length} occupied berths restricted</small>
        </div>

        <div>
          <strong>
            {metrics.avg_berth_elapsed_s == null
              ? '—'
              : `${(metrics.avg_berth_elapsed_s / 60).toFixed(1)} min`}
          </strong>
          <span>Mean berth time</span>
          <small>Target · 5–7 min</small>
        </div>

        <div>
          <strong>{metrics.containers_dispatched} / {metrics.containers_total}</strong>
          <span>Containers dispatched</span>
          <small>{metrics.containers_pending} pending</small>
        </div>
      </section>

      <div className="cc-grid">

        <TerminalOverview
          state={state}
          selected={chosen}
          onSelect={setSelected}
        />

        <section className="cc-pane cc-action" aria-label="Action queue">
          <header className="cc-pane-heading">
            <h2>Action queue</h2>
            <span className={active.length ? 'cc-urgent-count' : ''}>
              {active.length} urgent
            </span>
          </header>

          <div className="cc-action-list">
            {active.map(d => {
              const crane = cranes.find(c => c.id === d.resource_id)

              return (
                <article key={d.id} className="cc-issue immediate">
                  <div className="cc-issue-label">
                    <i className="cc-dot restricted" />
                    Immediate · {simulationTime(d.start_time_s).slice(0, 5)}
                  </div>

                  <button
                    className="cc-issue-title"
                    onClick={() => {
                      if (crane) setSelected(crane.berth_id)
                      open('recovery')
                    }}
                  >
                    <strong>{crane ? 'Crane ' : ''}{d.resource_id} stopped</strong>
                    <ChevronRight size={15} />
                  </button>

                  <p>
                    {crane ? `Berth ${crane.berth_id} restricted. ` : ''}
                    {crane
                      ? 'Vessel schedules may be affected.'
                      : `Estimated restoration in ${minutes(Math.max(0, d.end_time_s - now))}.`}
                  </p>
                </article>
              )
            })}

            {scheduled.map(d => (
              <article className="cc-issue" key={d.id}>
                <div className="cc-issue-label">
                  <Clock3 size={14} /> Scheduled disruption
                </div>
                <strong>{d.resource_id} disruption queued</strong>
                <p>Resume simulation to process the failure.</p>
              </article>
            ))}

            {yardRisks.map(y => (
              <article className="cc-issue warning" key={y.id}>
                <div className="cc-issue-label">
                  <i className="cc-dot risk" /> Capacity risk
                </div>
                <strong>{y.name} nearing capacity</strong>
                <p>
                  Outbound backlog could block incoming containers.
                </p>
              </article>
            ))}

            {!active.length && !scheduled.length && !yardRisks.length && (
              <div className="cc-normal">
                <CircleCheck size={19} />
                <div>
                  <strong>No immediate exceptions</strong>
                  <p>Terminal resources are being monitored.</p>
                </div>
              </div>
            )}
          </div>

          <div className="cc-response">
            <div className="cc-overline">Proposed response</div>

            <h3>
              {proposal
                ? `Transfer ${proposal.vessel_name} to ${proposal.target_berth}`
                : transferring
                  ? `${transferring.name} transferring to ${transferring.reberth_target_id}`
                  : active.length
                    ? 'Monitor resource restoration'
                    : 'No recovery required'}
            </h3>

            {proposal ? (
              <RecoveryValues option={proposal} />
            ) : (
              <p className="cc-response-note">
                {transferring
                  ? `Expected completion at ${simulationTime(transferring.reberth_due_s ?? now)}.`
                  : active.length
                    ? 'No alternative berth is currently feasible.'
                    : 'Use Simulation to test an operational disruption.'}
              </p>
            )}

            <div className="cc-action-buttons">
              <button
                type="button"
                className="cc-secondary"
                aria-haspopup="dialog"
                onClick={() => open('simulation')}
              >
                <FlaskConical size={13} />
                Simulation
              </button>

              <button
                type="button"
                className="cc-primary"
                aria-haspopup="dialog"
                onClick={() => open('recovery')}
              >
                Recovery options
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </section>

        <section className="cc-pane cc-arrivals" aria-label="Expected arrivals">
          <header className="cc-pane-heading">
            <h2>Expected arrivals</h2>
            <span>Next 30 min</span>
          </header>

          <div className="cc-arrivals-list">
            {arrivals.map(row => (
              <article className="cc-arrival" key={row.vessel.id}>
                <div className="cc-arrival-title">
                  <strong>{row.vessel.name}</strong>
                  <time>{simulationTime(row.vessel.arrival_time_s).slice(0, 5)}</time>
                </div>

                <div className="cc-arrival-meta">
                  {row.moves} moves · Berth {row.berth ?? '—'} ·{' '}
                  <span className={row.readiness === 'Planned' ? 'cc-planned' : 'cc-at-risk'}>
                    {row.readiness}
                  </span>
                </div>
              </article>
            ))}

            {!arrivals.length && (
              <div className="cc-empty">
                <Clock3 size={22} />
                <strong>No upcoming arrivals</strong>
                <p>No vessels are scheduled in the next 30 minutes.</p>
              </div>
            )}
          </div>

          <p className="cc-arrivals-note">
            Suggested berths subject to live availability.
          </p>
        </section>
      </div>

      <footer className="cc-footer">
        <span>Demo terminal · Illustrative simulation state</span>
        <span>
          Last event {lastEvent ? simulationTime(lastEvent.time_s) : '—'}
        </span>
      </footer>

      {dialog && (
        <CommandDialog
          key={dialog}
          kind={dialog}
          data={data}
          close={closeDialog}
        />
      )}
    </div>
  )
}
