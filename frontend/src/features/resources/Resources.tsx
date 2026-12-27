import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'

import { simulationApi } from '../../services/api'
import { simulationTime } from '../../app/simulationTime'
import { useSimulationStore } from '../../store/simulationStore'

import type {
  ResourceData,
  ResourceKind,
} from './types'

import './Resources.css'

const clock = (seconds: number | null | undefined) =>
  seconds == null
    ? '—'
    : simulationTime(seconds).slice(0, 5)

const categories: {
  id: ResourceKind
  label: string
  roster: string
  value: string
}[] = [
  {
    id: 'cranes',
    label: 'Serviceable cranes',
    roster: 'Crane roster',
    value: 'Move rate',
  },
  {
    id: 'trucks',
    label: 'Serviceable trucks',
    roster: 'Prime mover roster',
    value: 'Fuel',
  },
  {
    id: 'drivers',
    label: 'Drivers eligible',
    roster: 'Driver roster',
    value: 'Shift remaining',
  },
  {
    id: 'yards',
    label: 'Yards without warning',
    roster: 'Yard roster',
    value: 'Utilization',
  },
]

function FuelTrend({
  points,
  target,
}: {
  points: { time: number; fuel: number }[]
  target: number
}) {
  const first = points[0]
  const last = points[points.length - 1]

  if (!first || !last) {
    return <p className="rs-muted">Fuel history unavailable.</p>
  }

  const width = 350
  const span = Math.max(1, last.time - first.time)
  const x = (time: number) =>
    points.length === 1 ? width : (time - first.time) / span * width

  const y = (fuel: number) => 64 - fuel / 100 * 60

  const line = points
    .map(point => `${x(point.time)},${y(point.fuel)}`)
    .join(' ')

  return (
    <section className="rs-trend">
      <header>
        <span>Fuel trend</span>
        <strong>{last.fuel.toFixed(0)}%</strong>
      </header>

      <svg
        viewBox="0 0 366 76"
        role="img"
        aria-label="Recorded fuel readings over simulation time"
        preserveAspectRatio="none"
      >
        <line
          x1="0"
          y1={y(target)}
          x2={width}
          y2={y(target)}
          stroke="#b7b4a9"
          strokeDasharray="4 4"
        />

        <line
          x1="0"
          x2={width}
          y1="65"
          y2="65"
          stroke="#e2e0d8"
        />

        {points.length > 1 && (
          <>
            <polygon
              points={`0,65 ${line} ${width},65`}
              fill="#e4e9e6"
            />
            <polyline
              points={line}
              fill="none"
              stroke="#3f626e"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </>
        )}

        <circle
          cx={x(last.time)}
          cy={y(last.fuel)}
          r="3.4"
          fill="#3f626e"
        />

        <text
          x="364"
          y={y(target) + 3}
          textAnchor="end"
          fontSize="9"
          fill="#71717a"
        >
          {target}%
        </text>
      </svg>

      <div className="rs-trend-times">
        <span>{clock(first.time)}</span>
        <span>{clock(last.time)}</span>
      </div>

      <p>
        {points.length > 1
          ? `Dashed line: ${target}% preventive fuel target`
          : 'Collecting fuel readings as simulation advances'}
      </p>
    </section>
  )
}

export default function Resources() {
  const {
    data,
    history,
    playing,
    loading,
    refresh,
    setPlaying,
  } = useSimulationStore()

  const [resources, setResources] = useState<ResourceData | null>(null)
  const [kind, setKind] = useState<ResourceKind>('trucks')
  const [selectedId, setSelectedId] = useState<string>()
  const [replacementId, setReplacementId] = useState<string>()
  const [query, setQuery] = useState('')
  const [readiness, setReadiness] = useState('all')
  const [reviewing, setReviewing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  const restorePlayback = useRef(false)
  const reviewActive = useRef(false)

  const revision = data?.state.revision

  useEffect(() => {
    const controller = new AbortController()

    simulationApi.resourceReadiness(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setResources(result)
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(String(reason))
        }
      })

    return () => controller.abort()
  }, [revision, reload])

  useEffect(() => {
    return () => {
      if (reviewActive.current) {
        setPlaying(restorePlayback.current)
      }
    }
  }, [setPlaying])

  if (!resources) {
    return (
      <section className="rs-screen">
        <header className="rs-header">
          <h1>Resources</h1>
        </header>

        <div className="rs-empty">
          {error || 'Loading equipment readiness…'}

          {error && (
            <button
              className="rs-secondary"
              onClick={() => setReload(value => value + 1)}
            >
              Retry
            </button>
          )}
        </div>
      </section>
    )
  }

  const category = categories.find(item => item.id === kind)!

  const roster = resources.rows.filter(row => row.kind === kind)

  const selected =
    roster.find(row => row.id === selectedId) ??
    roster.find(row => resources.plans[row.id]?.can_refuel) ??
    roster.find(row => row.tone !== 'normal') ??
    roster[0]

  const plan = selected && kind === 'trucks'
    ? resources.plans[selected.id]
    : undefined

  const replacement = plan?.alternatives.find(
    item => item.id === (replacementId ?? plan.recommended_id)
  )

  const search = query.trim().toLowerCase()

  const visible = roster.filter(row =>
    (
      readiness === 'all' ||
      (readiness === 'attention' && row.tone !== 'normal') ||
      (readiness === 'normal' && row.tone === 'normal')
    ) &&
    (
      !search ||
      [row.id, row.subtitle, row.assignment, row.readiness]
        .some(value => value.toLowerCase().includes(search))
    )
  )

  const points = kind === 'trucks' && selected
    ? [
        ...history
          .filter(frame =>
            frame.metrics.time_s >= resources.time_s - 600 &&
            frame.metrics.time_s <= resources.time_s
          )
          .flatMap(frame => {
            const truck = frame.state.trucks?.find(
              item => item.id === selected.id
            )

            return truck
              ? [{ time: frame.metrics.time_s, fuel: truck.fuel_percent }]
              : []
          }),
        {
          time: resources.time_s,
          fuel: selected.percent ?? 0,
        },
      ].filter((point, index, all) =>
        all.findIndex(item => item.time === point.time) === index
      )
    : []

  const stale = revision !== resources.revision || loading

  const feasible = !!plan?.can_refuel &&
    (!plan.cargo_id || !!replacement?.feasible)

  const closeReview = () => {
    if (reviewActive.current) {
      setPlaying(restorePlayback.current)
    }

    reviewActive.current = false
    setReviewing(false)
  }

  const selectResource = (id: string) => {
    closeReview()
    setSelectedId(id)
    setReplacementId(undefined)
    setNotice('')
    setError('')
  }

  const intervene = async () => {
    if (!selected || !plan || !feasible || busy) return

    if (!reviewing) {
      restorePlayback.current = playing
      reviewActive.current = true
      setPlaying(false)
      setReviewing(true)
      setError('')
      return
    }

    if (stale) return

    setBusy(true)

    try {
      await simulationApi.interveneResource(
        selected.id,
        plan.cargo_id ? replacement?.id ?? null : null,
        resources.revision,
      )

      setNotice(
        plan.cargo_id
          ? `${replacement?.id} assigned · ${selected.id} refueling`
          : `${selected.id} sent for refueling`
      )

      await refresh()
      setReload(value => value + 1)
      closeReview()
    } catch {
      setError('Resource availability changed. Review the updated plan.')
      await refresh()
      setReload(value => value + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rs-screen">
      <header className="rs-header">
        <div>
          <h1>Resources</h1>
          <p>Fleet readiness, equipment health and shift coverage</p>
        </div>

        <span>Shift A · 06:00 – 14:00</span>
      </header>

      <div className="rs-metrics">
        {categories.map(item => {
          const metric = resources.metrics[item.id]

          return (
            <button
              key={item.id}
              className={kind === item.id ? 'active' : ''}
              aria-pressed={kind === item.id}
              onClick={() => {
                closeReview()
                setKind(item.id)
                setSelectedId(undefined)
                setReplacementId(undefined)
                setNotice('')
              }}
            >
              <span>{item.label}</span>

              <strong>
                {metric.ready}
                <small> / {metric.total}</small>
              </strong>

              <span className="rs-metric-note">{metric.note}</span>
            </button>
          )
        })}
      </div>

      <div className="rs-workspace">
        <div className="rs-left">
          <section className="rs-roster">
            <header className="rs-section-heading">
              <div>
                <h2>{category.roster}</h2>
                <span>{roster.length} assets</span>
              </div>

              <div className="rs-filters">
                <label className="rs-search">
                  <Search size={13} />
                  <input
                    aria-label="Find resource or assignment"
                    placeholder="Find resource or assignment"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                  />
                </label>

                <select
                  aria-label="Resource readiness"
                  value={readiness}
                  onChange={event => setReadiness(event.target.value)}
                >
                  <option value="all">All readiness</option>
                  <option value="attention">Needs attention</option>
                  <option value="normal">Normal</option>
                </select>
              </div>
            </header>

            <div className="rs-table-scroll">
              <table className="rs-roster-table">
                <thead>
                  <tr>
                    <th>Resource</th>
                    <th>Assignment</th>
                    <th>{category.value}</th>
                    <th>Readiness</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map(row => (
                    <tr
                      key={row.id}
                      className={selected?.id === row.id ? 'active' : ''}
                      onClick={() => selectResource(row.id)}
                    >
                      <td>
                        <button
                          className="rs-resource-name"
                          onClick={() => selectResource(row.id)}
                        >
                          {row.id}
                        </button>
                        <small>{row.subtitle}</small>
                      </td>

                      <td title={row.assignment}>
                        {row.assignment}
                      </td>

                      <td>
                        <div className="rs-value">
                          {row.value}

                          {row.percent != null && (
                            <div className="rs-mini-bar">
                              <i
                                className={row.tone}
                                style={{
                                  width: `${Math.max(
                                    0,
                                    Math.min(100, row.percent)
                                  )}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <span className={`rs-status ${row.tone}`}>
                          <i /> {row.readiness}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!visible.length && (
                <div className="rs-empty">No matching resources.</div>
              )}
            </div>

            <footer className="rs-roster-footer">
              <span>Readiness includes assignment and fuel constraints.</span>
              <span>Last update {clock(resources.time_s)}</span>
            </footer>
          </section>

          <section className="rs-alternatives">
            <header className="rs-section-heading">
              <h2>Prevent a dispatch interruption</h2>

              <span>
                {plan?.cargo_id
                  ? `Pickup · ${plan.cargo_id}`
                  : 'Resource availability'}
              </span>
            </header>

            {kind === 'trucks' && plan ? (
              <table className="rs-replacement-table">
                <thead>
                  <tr>
                    <th>Replacement</th>
                    <th>Availability</th>
                    <th>Fuel</th>
                    <th>Driver</th>
                    <th>Assessment</th>
                  </tr>
                </thead>

                <tbody>
                  {plan.alternatives.map(row => (
                    <tr
                      key={row.id}
                      className={
                        replacement?.id === row.id ? 'active' : ''
                      }
                    >
                      <td>
                        <button
                          className="rs-resource-name"
                          disabled={!row.feasible || busy}
                          onClick={() => {
                            closeReview()
                            setReplacementId(row.id)
                          }}
                        >
                          {row.id}
                        </button>
                      </td>

                      <td>
                        {row.feasible ? 'Now' : clock(row.available_s)}
                      </td>

                      <td>{row.fuel_percent}%</td>

                      <td>
                        {row.driver_eligible ? 'Eligible' : 'Unavailable'}
                      </td>

                      <td>
                        <span className={
                          `rs-status ${row.feasible ? 'normal' : 'muted'}`
                        }>
                          {row.feasible && <i />}
                          {row.assessment}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="rs-empty">
                Select a prime mover to compare fleet replacements.
              </div>
            )}

            <footer>
              Hard constraints: idle truck, fuel ≥ {resources.fuel_required}%,
              eligible driver and no unresolved disruption.
            </footer>
          </section>
        </div>

        <aside className="rs-inspector">
          <header className="rs-section-heading">
            <h2>Resource detail</h2>
            <span>{clock(resources.time_s)} reading</span>
          </header>

          {selected && (
            <>
              <div className="rs-inspector-content">
                <div className="rs-identity">
                  <h3>{selected.id}</h3>
                  <span>{selected.subtitle}</span>
                </div>

                {kind === 'trucks' && selected.percent != null &&
                  selected.percent < resources.fuel_target && (
                    <div className="rs-warning">
                      <strong>
                        {selected.percent < resources.fuel_required
                          ? 'Fuel below trip requirement'
                          : 'Preventive fuel review'}
                      </strong>

                      <p>
                        {selected.percent}% remaining.
                        Preventive target is {resources.fuel_target}%;
                        trip minimum is {resources.fuel_required}%.
                        Refuel when the truck is idle.
                      </p>
                    </div>
                  )}

                <dl className="rs-metadata">
                  {selected.metadata.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>

                {kind === 'trucks' && (
                  <FuelTrend
                    points={points}
                    target={resources.fuel_target}
                  />
                )}

                {kind === 'trucks' && plan && (
                  <>
                    <div className="rs-next-task">
                      <span>Next available pickup</span>
                      <strong>{plan.cargo_id ?? 'No pending pickup'}</strong>
                      <strong>{clock(resources.time_s)}</strong>
                    </div>

                    <section className="rs-proposal">
                      <h2>
                        {plan.cargo_id && replacement
                          ? `Swap ${selected.id} with ${replacement.id}`
                          : `Refuel ${selected.id}`}
                      </h2>

                      <p>
                        {feasible
                          ? plan.cargo_id
                            ? 'Assign the eligible standby pair and refuel this idle prime mover without moving active jobs.'
                            : 'Schedule preventive fuel service while no road pickup is pending.'
                          : plan.reason}
                      </p>

                      <dl>
                        <div>
                          <dt>Pickup start</dt>
                          <dd>
                            {feasible && plan.cargo_id
                              ? clock(resources.time_s)
                              : '—'}
                          </dd>
                        </div>

                        <div>
                          <dt>Existing jobs moved</dt>
                          <dd>{feasible ? '0' : '—'}</dd>
                        </div>

                        <div>
                          <dt>{selected.id} refuel</dt>
                          <dd>
                            {feasible
                              ? `${clock(resources.time_s)}–${clock(plan.refuel_end_s)}`
                              : '—'}
                          </dd>
                        </div>
                      </dl>
                    </section>
                  </>
                )}
              </div>

              {kind === 'trucks' && (
                <div className="rs-actions">
                  {error && (
                    <p role="alert" className="rs-error">{error}</p>
                  )}

                  <p>
                    {reviewing
                      ? 'Confirm the intervention against the paused simulation.'
                      : 'Active cargo assignments will not be interrupted.'}
                  </p>

                  <button
                    className="rs-primary"
                    disabled={!feasible || busy || (reviewing && stale)}
                    onClick={() => void intervene()}
                  >
                    {busy
                      ? 'Applying…'
                      : reviewing
                        ? 'Confirm intervention'
                        : plan?.cargo_id
                          ? (
    selected?.readiness === 'Refueling'
        ? 'Refueling in progress'
        : 'Review swap & refuel'
)
                          : 'Review refuel'}
                  </button>

                  {reviewing && (
                    <button
                      className="rs-secondary"
                      disabled={busy}
                      onClick={closeReview}
                    >
                      Cancel review
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      <footer className="rs-footer">
        <span>Demo terminal · Simulated readiness and telemetry</span>
        <span>{notice || 'No resource changes applied'}</span>
      </footer>
    </section>
  )
}
