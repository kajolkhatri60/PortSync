import { useEffect, useRef, useState } from 'react'
import { Search, Train, Truck, X } from 'lucide-react'

import { simulationApi } from '../../services/api'
import { simulationTime } from '../../app/simulationTime'
import { useSimulationStore } from '../../store/simulationStore'

import type { CargoRow, CargoWorklist } from './types'

import './CargoDispatch.css'

const clock = (seconds: number | null | undefined) =>
  seconds == null
    ? '—'
    : simulationTime(seconds).slice(0, 5)

const typeLabel = (row: CargoRow) =>
  `${row.cargo_type.charAt(0).toUpperCase()}${row.cargo_type.slice(1)} · ${row.size_teu * 20} ft`

const modeLabel = (mode: string) =>
  mode === 'rail' ? 'Rail' : 'Road'

type Filter = 'all' | 'attention' | 'ready' | 'released'

const tabs: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'attention', label: 'Attention' },
  { id: 'ready', label: 'Ready' },
  { id: 'released', label: 'Released' },
]

export default function CargoDispatch() {
  const {
    data,
    playing,
    loading,
    setPlaying,
    refresh,
  } = useSimulationStore()

  const [worklist, setWorklist] = useState<CargoWorklist | null>(null)
  const [selected, setSelected] = useState<string>()
  const [checked, setChecked] = useState<string[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [mode, setMode] = useState('all')
  const [search, setSearch] = useState('')
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  const dialog = useRef<HTMLDialogElement>(null)
  const resumeAfterReview = useRef(false)
  const reviewActive = useRef(false)

  const revision = data?.state.revision

  useEffect(() => {
    const controller = new AbortController()

    simulationApi.cargoWorklist(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setWorklist(result)
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load containers'
          )
        }
      })

    return () => controller.abort()
  }, [revision, reload])

  useEffect(() => {
    if (review) dialog.current?.showModal()
    else dialog.current?.close()
  }, [review])

  useEffect(() => {
    return () => {
      if (reviewActive.current) {
        setPlaying(resumeAfterReview.current)
      }
    }
  }, [setPlaying])

  if (!worklist) {
    return (
      <section className="cd-screen">
        <header className="cd-title">
          <h1>Cargo & dispatch</h1>
          <p>Container worklist · Traceability and outbound release</p>
        </header>

        <div className="cd-empty">
          <p>{error || 'Loading the current container inventory…'}</p>

          {error && (
            <button
              className="cd-secondary"
              onClick={() => setReload(value => value + 1)}
            >
              Retry
            </button>
          )}
        </div>
      </section>
    )
  }

  const rows = worklist.rows
  const query = search.trim().toLowerCase()

  const counts = {
    all: rows.length,
    attention: rows.filter(row => row.group === 'attention').length,
    ready: rows.filter(row => row.group === 'ready').length,
    released: rows.filter(row => row.group === 'released').length,
  }

  const visibleRows = rows.filter(row =>
    (filter === 'all' || row.group === filter) &&
    (mode === 'all' || row.mode === mode) &&
    (!query ||
      row.id.toLowerCase().includes(query) ||
      row.vessel_name.toLowerCase().includes(query))
  )

  const selectedRow =
    rows.find(row => row.id === selected) ??
    rows.find(row => row.status === 'Reefer alert') ??
    visibleRows[0]

  const selectedForRelease = rows.filter(
    row => checked.includes(row.id) && row.release_eligible
  )

  const visibleEligible = visibleRows.filter(
    row => row.release_eligible
  )

  const allChecked =
    visibleEligible.length > 0 &&
    visibleEligible.every(row => checked.includes(row.id))

  const stale =
    revision !== worklist.revision || loading

  const toggleCargo = (id: string) => {
    setChecked(previous =>
      previous.includes(id)
        ? previous.filter(value => value !== id)
        : [...previous, id]
    )
  }

  const toggleAll = () => {
    const ids = visibleEligible.map(row => row.id)

    setChecked(previous =>
      allChecked
        ? previous.filter(id => !ids.includes(id))
        : [...new Set([...previous, ...ids])]
    )
  }

  const openReview = () => {
    resumeAfterReview.current = playing
    reviewActive.current = true
    setPlaying(false)
    setReview(true)
    setError('')
  }

  const closeReview = () => {
    setReview(false)
    reviewActive.current = false
    setPlaying(resumeAfterReview.current)
  }

  const approveRelease = async () => {
    if (busy || stale || !selectedForRelease.length) return

    setBusy(true)
    setError('')

    try {
      await simulationApi.releaseCargo(
        selectedForRelease.map(row => row.id),
        worklist.revision,
      )

      setNotice(
        `${selectedForRelease.length} containers queued for dispatch`
      )

      setChecked([])
      await refresh()
      setReload(value => value + 1)
      closeReview()
    } catch {
      setError('Cargo eligibility changed. Review the updated worklist.')
      await refresh()
      setReload(value => value + 1)
    } finally {
      setBusy(false)
    }
  }

  const requestInspection = async () => {
    if (!selectedRow || busy) return

    setBusy(true)
    setError('')

    try {
      await simulationApi.requestInspection(selectedRow.id)

      setNotice(
        `Inspection requested for ${selectedRow.id}. Dispatch remains blocked.`
      )

      await refresh()
      setReload(value => value + 1)
    } catch {
      setError('Inspection could not be requested. Refresh and retry.')
    } finally {
      setBusy(false)
    }
  }

  const isReefer = selectedRow?.cargo_type === 'reefer'
  const temperature = selectedRow?.temperature_c
  const aboveLimit =
    temperature != null && temperature > 4

  return (
    <section className="cd-screen">
      <header className="cd-header">
        <div className="cd-title">
          <h1>Cargo & dispatch</h1>
          <p>
            Container worklist · Traceability and outbound release · Shift A
          </p>
        </div>

        <div className="cd-summary">
          <div className="cd-summary-label">
            <Train size={13} />
            Next rail departure
          </div>

          <div className="cd-summary-values">
            <strong>
              {worklist.rail.id
                ? `${worklist.rail.id} · ${clock(worklist.rail.departure_s)}`
                : 'No scheduled rail service'}
            </strong>

            <strong>
              {worklist.rail.forecast_teu} / {worklist.rail.capacity_teu}
            </strong>
          </div>

          <div className="cd-summary-label cd-summary-bottom">
            <span>Loading cut-off {clock(worklist.rail.departure_s)}</span>
            <span>TEU forecast</span>
          </div>
        </div>

        <div className="cd-summary">
          <div className="cd-summary-label">
            <Truck size={13} />
            Road dispatch availability
          </div>

          <div className="cd-summary-values">
            <strong>
              {worklist.road.available_trucks
                ? 'Available now'
                : worklist.road.next_return_s != null
                  ? `Return ${clock(worklist.road.next_return_s)}`
                  : 'Awaiting resources'}
            </strong>

            <strong>
              {worklist.road.available_trucks} / {worklist.road.total_trucks}
            </strong>
          </div>

          <div className="cd-summary-label cd-summary-bottom">
            <span>{worklist.road.ready_cargo} ready containers</span>
            <span>trucks eligible</span>
          </div>
        </div>
      </header>

      <div className="cd-workspace">
        <div className="cd-worklist">
          <header className="cd-worklist-header">
            <h2>Container worklist</h2>

            <div className="cd-filters">
              <label className="cd-search">
                <Search size={14} />

                <input
                  aria-label="Search containers"
                  placeholder="Container or vessel"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </label>

              <select
                aria-label="Transport mode"
                value={mode}
                onChange={event => setMode(event.target.value)}
              >
                <option value="all">All modes</option>
                <option value="road">Road</option>
                <option value="rail">Rail</option>
              </select>
            </div>
          </header>

          <div className="cd-tabs">
            <div className="cd-tab-list">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  className={filter === tab.id ? 'active' : ''}
                  aria-pressed={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                  <span>{counts[tab.id]}</span>
                </button>
              ))}
            </div>

            <span>{visibleRows.length} of {rows.length} records</span>
          </div>

          <div className="cd-table-scroll">
            <table className="cd-table">
              <colgroup>
                <col className="cd-col-check" />
                <col style={{ width: '20%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '20%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '12%' }} />
                <col />
              </colgroup>

              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all eligible visible containers"
                      checked={allChecked}
                      disabled={!visibleEligible.length}
                      onChange={toggleAll}
                    />
                  </th>
                  <th>Container</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Mode</th>
                  <th>Cut-off</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {visibleRows.map(row => (
                  <tr
                    key={row.id}
                    className={selectedRow?.id === row.id ? 'active' : ''}
                    onClick={() => setSelected(row.id)}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.id} for release`}
                        disabled={!row.release_eligible}
                        checked={
                          checked.includes(row.id) && row.release_eligible
                        }
                        onClick={event => event.stopPropagation()}
                        onChange={() => toggleCargo(row.id)}
                      />
                    </td>

                    <td>
                      <button
                        className="cd-container-id"
                        onClick={() => setSelected(row.id)}
                        title={row.id}
                      >
                        {row.id}
                      </button>
                    </td>

                    <td title={typeLabel(row)}>{typeLabel(row)}</td>
                    <td title={row.location}>{row.location}</td>
                    <td>{modeLabel(row.mode)}</td>
                    <td>{clock(row.cutoff_s)}</td>

                    <td>
                      <span className={`cd-status ${row.group}`}>
                        <i className={
                          row.status === 'Cut-off at risk' ? 'risk' : ''
                        } />
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!visibleRows.length && (
              <div className="cd-empty">
                No containers match these filters.
              </div>
            )}
          </div>

          <footer className="cd-release-bar">
            <span>{selectedForRelease.length} selected for release</span>

            <button
              className="cd-secondary"
              disabled={!selectedForRelease.length || stale}
              onClick={openReview}
            >
              Review dispatch
            </button>
          </footer>
        </div>

        <aside className="cd-inspector">
          <header className="cd-inspector-heading">
            <h2>Container details</h2>
            <span>Operational record</span>
          </header>

          {selectedRow ? (
            <>
              <div className="cd-inspector-scroll">
                <section className="cd-identity">
                  <h3>{selectedRow.id}</h3>

                  <p>
                    {typeLabel(selectedRow)} · {selectedRow.vessel_name}
                  </p>
                </section>

                {selectedRow.group === 'attention' && (
                  <div className="cd-alert">
                    <strong>
                      {isReefer && aboveLimit
                        ? 'Temperature above limit'
                        : selectedRow.status}
                    </strong>

                    <p>
                      {isReefer && aboveLimit
                        ? `${temperature?.toFixed(1)}°C exceeds the 4°C upper limit. Hold dispatch until temperature recovery.`
                        : selectedRow.hold ||
                          'Review this container before its scheduled service.'}
                    </p>
                  </div>
                )}

                <dl className="cd-metadata">
                  <div>
                    <dt>Booking</dt>
                    <dd>Not recorded</dd>
                  </div>

                  <div>
                    <dt>Location</dt>
                    <dd>{selectedRow.location}</dd>
                  </div>

                  <div>
                    <dt>Customs</dt>
                    <dd>
                      {selectedRow.customs_cleared ? 'Cleared' : 'On hold'}
                    </dd>
                  </div>

                  <div>
                    <dt>Dispatch mode</dt>
                    <dd>{modeLabel(selectedRow.mode)}</dd>
                  </div>

                  <div>
                    <dt>Loading / gate cut-off</dt>
                    <dd>{clock(selectedRow.cutoff_s)}</dd>
                  </div>

                  <div>
                    <dt>Assigned transport</dt>
                    <dd>{selectedRow.assigned_transport ?? 'Unassigned'}</dd>
                  </div>
                </dl>

                {isReefer && (
                  <section className="cd-temperature">
                    <header>
                      <h2>Reefer temperature</h2>

                      <strong className={aboveLimit ? 'danger' : ''}>
                        {temperature != null
                          ? `${temperature.toFixed(1)}°C`
                          : 'No reading'}
                      </strong>
                    </header>

                    <div className="cd-temperature-track">
                      <div
                        className={aboveLimit ? 'danger' : ''}
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, (temperature ?? 0) * 10)
                          )}%`,
                        }}
                      />
                      <i />
                    </div>

                    <div className="cd-temperature-scale">
                      <span>0°C</span>
                      <span>Limit 4°C</span>
                      <span>10°C</span>
                    </div>

                    <p>Simulated sensor reading</p>
                  </section>
                )}

                <section className="cd-history">
                  <h2>Container history</h2>

                  {!selectedRow.history.length && (
                    <p>No handling events recorded yet.</p>
                  )}

                  {selectedRow.history.map(event => (
                    <div
                      className="cd-history-event"
                      key={event.id}
                    >
                      <i />

                      <div>
                        <span>{event.message}</span>
                        <time>{clock(event.time_s)}</time>
                      </div>
                    </div>
                  ))}
                </section>
              </div>

              <div className="cd-inspector-actions">
                {error && (
                  <p className="cd-error" role="alert">{error}</p>
                )}

                {selectedRow.status === 'Reefer alert' ? (
                  <>
                    <p>
                      A follow-up does not remove the dispatch block.
                    </p>

                    <button
                      className="cd-primary"
                      disabled={selectedRow.inspection_requested || busy}
                      onClick={() => void requestInspection()}
                    >
                      {selectedRow.inspection_requested
                        ? 'Inspection requested'
                        : busy
                          ? 'Submitting…'
                          : 'Request reefer inspection'}
                    </button>
                  </>
                ) : (
                  <p>
                    {selectedRow.release_eligible
                      ? 'Select this container in the worklist to review dispatch.'
                      : selectedRow.status === 'Release queued'
                        ? 'Release queued. Awaiting eligible transport.'
                        : `Current status: ${selectedRow.status}.`}
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="cd-empty">
              Select a container to inspect its details.
            </div>
          )}
        </aside>
      </div>

      <footer className="cd-footer">
        <span>Demo terminal · {rows.length} container records</span>
        <span>{notice || 'No dispatch changes made'}</span>
      </footer>

      <dialog
        className="cd-review-dialog"
        ref={dialog}
        onCancel={event => {
          event.preventDefault()
          closeReview()
        }}
      >
        <header>
          <h2>Review dispatch</h2>

          <button
            className="cd-icon-button"
            aria-label="Close dispatch review"
            onClick={closeReview}
            disabled={busy}
          >
            <X size={16} />
          </button>
        </header>

        <p>
          {selectedForRelease.length} eligible containers will be
          prioritized within their cargo priority class.
          Transport allocation remains subject to available resources.
        </p>

        <div className="cd-review-items">
          {selectedForRelease.map(row => (
            <div key={row.id}>
              <strong>{row.id}</strong>
              <span>{modeLabel(row.mode)}</span>
            </div>
          ))}
        </div>

        {error && <p className="cd-error" role="alert">{error}</p>}

        <button
          className="cd-primary"
          disabled={busy || stale || !selectedForRelease.length}
          onClick={() => void approveRelease()}
        >
          {busy ? 'Confirming…' : 'Confirm release request'}
        </button>
      </dialog>
    </section>
  )
}
