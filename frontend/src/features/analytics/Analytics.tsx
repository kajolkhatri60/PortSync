import { formatNumber } from './utils'
import { useEffect, useState } from 'react'
import {
  TrainFront,
  Box,
  Warehouse,
  ChevronRight,
  X,
} from 'lucide-react'

import { simulationApi } from '../../services/api'
import { useSimulationStore } from '../../store/simulationStore'

import { readScenario } from
  '../simulation-recovery/scenarioStorage'

import type {
  RecoveryConfig,
  SandboxResult,
} from '../simulation-recovery/types'

import {
  DispatchChart,
  VesselComparison,
  BerthTarget,
} from './AnalyticsCharts'

import './Analytics.css'

const DURATIONS = {
  crane: 18,
  truck: 12,
  rail: 20,
  yard: 15,
}

const PRESETS = {
  craneRail: {
    selected: ['crane', 'rail'],
    durations: DURATIONS,
    policy: 'reassign_reroute',
  },
  crane: {
    selected: ['crane'],
    durations: DURATIONS,
    policy: 'reassign_reroute',
  },
  truckYard: {
    selected: ['truck', 'yard'],
    durations: DURATIONS,
    policy: 'reassign_reroute',
  },
  all: {
    selected: [
      'crane',
      'truck',
      'rail',
      'yard',
      'priority',
    ],
    durations: DURATIONS,
    policy: 'reassign_reroute',
  },
  healthy: {
    selected: [],
    durations: DURATIONS,
    policy: 'reassign_reroute',
  },
} satisfies Record<string, RecoveryConfig>

type ScenarioKey = keyof typeof PRESETS | 'last'

function signed(value: number) {
  return value > 0
    ? `+${formatNumber(value)}`
    : formatNumber(value)
}

function scenarioEnd(seconds: number) {
  const total = 8 * 60 + 12 + seconds / 60

  return `${String(
    Math.floor(total / 60) % 24,
  ).padStart(2, '0')}:${String(
    Math.floor(total % 60),
  ).padStart(2, '0')}`
}

export default function Analytics() {
  const [lastScenario] =
    useState<RecoveryConfig | null>(readScenario)

  const [scenario, setScenario] =
    useState<ScenarioKey>(() => {
      if (
        lastScenario &&
        JSON.stringify(lastScenario) !==
        JSON.stringify(PRESETS.craneRail)
      ) {
        return 'last'
      }

      return 'craneRail'
    })

  const [result, setResult] =
    useState<SandboxResult | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [vesselId, setVesselId] = useState('')
  const [methodOpen, setMethodOpen] = useState(false)
  const [retry, setRetry] = useState(0)

  const config: RecoveryConfig =
    scenario === 'last'
      ? lastScenario ?? PRESETS.craneRail
      : PRESETS[scenario]

  useEffect(() => {
    const store = useSimulationStore.getState()
    const wasPlaying = store.playing

    store.setPlaying(false)

    return () => {
      useSimulationStore.getState().setPlaying(wasPlaying)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    simulationApi.recoverySandbox(
      config,
      controller.signal,
    )
      .then(data => {
        if (controller.signal.aborted) return

        if (
          !data.without.analytics ||
          !data.optimized.analytics
        ) {
          throw new Error(
            'Analytics response unavailable. Restart the updated backend.',
          )
        }

        setResult(data)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return

        setError(
          reason instanceof Error
            ? reason.message
            : 'Unable to calculate analytics.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [config, retry])

  useEffect(() => {
    const topbar = document.querySelector('.topbar')

    topbar?.setAttribute(
      'data-analytics-clock',
      result
        ? `Simulation results · ${scenarioEnd(result.horizon_s)}`
        : 'Simulation results',
    )

    return () => {
      topbar?.removeAttribute('data-analytics-clock')
    }
  }, [result])

  useEffect(() => {
    if (!methodOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMethodOpen(false)
      }
    }

    window.addEventListener('keydown', closeOnEscape)

    return () => {
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [methodOpen])

  function changeScenario(key: ScenarioKey) {
    setLoading(true)
    setError('')
    setResult(null)
    setVesselId('')
    setScenario(key)
  }

  function reloadScenario() {
    setLoading(true)
    setError('')
    setRetry(previous => previous + 1)
  }

  const without = result?.without.metrics
  const optimized = result?.optimized.metrics

  const beforeAnalytics = result?.without.analytics
  const afterAnalytics = result?.optimized.analytics

  const waitingSaved =
    without && optimized
      ? Math.round(
          (
            without.waiting_minutes -
            optimized.waiting_minutes
          ) * 10,
        ) / 10
      : 0

  const extraDispatch =
    without && optimized
      ? optimized.dispatched_30 -
        without.dispatched_30
      : 0

  const fewerMisses =
    without && optimized
      ? without.rail_deadline_misses -
        optimized.rail_deadline_misses
      : 0

  const vessels = afterAnalytics?.vessels.filter(
    v => !v.initially_berthed && v.arrived,
  ) ?? []

  const chosen =
    vessels.find(v => v.id === vesselId)
    ?? vessels.find(v => v.name.includes('Konkan'))
    ?? vessels[0]

  const chosenBefore =
    beforeAnalytics?.vessels.find(
      v => v.id === chosen?.id,
    )

  const vesselSaved =
    chosenBefore && chosen
      ? chosenBefore.waiting_minutes -
        chosen.waiting_minutes
      : 0

  const mean = afterAnalytics?.mean_berth_minutes ?? null

  const targetMet =
    mean !== null && mean >= 5 && mean <= 7

  const cargoTotal =
    result?.without.frames[0]?.total

  return (
    <div className="an-page">
      <header className="an-header">
        <div className="an-title">
          <h1>Analytics &amp; performance</h1>

          <p>
            Measure the effect of PortSync on the same workload
            {result && (
              <>
                {' · '}08:12–{scenarioEnd(result.horizon_s)}
                {' · '}{result.vessels_total} vessels
                {' · '}{cargoTotal} containers
              </>
            )}
          </p>

          <select
            value={scenario}
            onChange={event =>
              changeScenario(
                event.target.value as ScenarioKey,
              )
            }
            aria-label="Analysis scenario"
          >
            <option value="craneRail">
              Crane + rail disruption
            </option>

            <option value="crane">
              Crane outage
            </option>

            <option value="truckYard">
              Truck + yard disruption
            </option>

            <option value="all">
              Combined disruptions
            </option>

            <option value="healthy">
              Healthy terminal
            </option>

            {lastScenario && (
              <option value="last">
                Last recovery experiment
              </option>
            )}
          </select>
        </div>

        <div className="an-kpi">
          <span>
            {waitingSaved < 0
              ? 'Additional vessel waiting time'
              : 'Vessel waiting time avoided'}
          </span>

          <strong className={
            waitingSaved < 0 ? 'an-negative' : ''
          }>
            {result
              ? `${formatNumber(Math.abs(waitingSaved))} min`
              : '—'}
          </strong>

          <small>
            {without && optimized
              ? `${formatNumber(without.waiting_minutes)} → ${formatNumber(optimized.waiting_minutes)} vessel-minutes`
              : 'Awaiting scenario'}
          </small>
        </div>

        <div className="an-kpi">
          <span>
            {extraDispatch < 0
              ? 'Dispatch reduction by 30 min'
              : 'Extra dispatches by 30 min'}
          </span>

          <strong className={
            extraDispatch < 0 ? 'an-negative' : ''
          }>
            {result
              ? `${signed(extraDispatch)} containers`
              : '—'}
          </strong>

          <small>
            {without && optimized
              ? `${without.dispatched_30} → ${optimized.dispatched_30} dispatched`
              : 'Awaiting scenario'}
          </small>
        </div>

        <div className="an-kpi">
          <span>
            {fewerMisses < 0
              ? 'Additional rail deadline misses'
              : 'Fewer rail deadline misses'}
          </span>

          <strong className={
            fewerMisses < 0 ? 'an-negative' : ''
          }>
            {result
              ? `${Math.abs(fewerMisses)} ${
                  fewerMisses < 0 ? 'more' : 'fewer'
                }`
              : '—'}
          </strong>

          <small>
            {without && optimized
              ? `${without.rail_deadline_misses} → ${optimized.rail_deadline_misses} missed`
              : 'Awaiting scenario'}
          </small>
        </div>
      </header>

      {loading ? (
        <div className="an-state" role="status">
          <div className="an-spinner" />
          Calculating comparable scenario results…
        </div>
      ) : error ? (
        <div className="an-state" role="alert">
          <strong>Analytics calculation unavailable</strong>
          <p>{error}</p>

          <button onClick={reloadScenario}>
            Retry
          </button>
        </div>
      ) : result && without && optimized &&
          beforeAnalytics && afterAnalytics ? (
        <div className="an-workspace">
          <section className="an-panel an-cargo-panel">
            <div className="an-panel-header">
              <h2>Cargo dispatched over time</h2>

              <div className="an-legend">
                <span>
                  <i className="an-swatch-neutral" />
                  No recovery
                </span>

                <span>
                  <i className="an-swatch-teal" />
                  PortSync
                </span>
              </div>
            </div>

            <DispatchChart result={result} />

            <div className="an-insight">
              <span>
                At 30 min · {without.dispatched_30}
                {' → '}{optimized.dispatched_30}
                {' containers'}
              </span>

              <strong className={
                extraDispatch < 0 ? 'an-negative' : ''
              }>
                {signed(extraDispatch)} dispatched
              </strong>
            </div>
          </section>

          <section className="an-panel an-berth-panel">
            <div className="an-panel-header">
              <h2>Berth time target</h2>
              <span className="an-target-label">
                5–7 min
              </span>
            </div>

            <div className="an-mean">
              <strong>
                {mean === null
                  ? '—'
                  : `${formatNumber(mean)} min`}
              </strong>

              <p>
                Mean berth service time with PortSync
              </p>

              <span>
                No recovery:{' '}
                {beforeAnalytics.mean_berth_minutes === null
                  ? 'No completed arrivals'
                  : `${formatNumber(beforeAnalytics.mean_berth_minutes)} min`}
              </span>
            </div>

            <BerthTarget value={mean} />

            <div className="an-target-result">
              {mean === null
                ? 'No completed arrivals'
                : targetMet
                  ? 'Within 5–7 min target'
                  : 'Outside 5–7 min target'}
              {mean !== null && (
                <>
                  {' '}({afterAnalytics.completed_arrivals} arrivals)
                </>
              )}
            </div>

            <p className="an-explanation">
              Measures completed arrivals from berth
              assignment to completion; excludes vessels
              already berthed at the start.
              {' '}{afterAnalytics.within_target_count}
              {' of '}{afterAnalytics.completed_arrivals}
              {' completed arrivals individually meet the target.'}
            </p>
          </section>

          <section className="an-panel an-waiting-panel">
            <div className="an-panel-header">
              <h2>Where waiting time was removed</h2>

              <div className="an-waiting-controls">
                <div className="an-legend">
                  <span>
                    <i className="an-swatch-red" />
                    Waiting offshore
                  </span>

                  <span>
                    <i className="an-swatch-teal" />
                    Time at berth
                  </span>
                </div>

                <select
                  aria-label="Select vessel"
                  value={chosen?.id ?? ''}
                  onChange={event =>
                    setVesselId(event.target.value)
                  }
                >
                  {!vessels.length && (
                    <option value="">No arrivals</option>
                  )}

                  {vessels.map(vessel => (
                    <option
                      key={vessel.id}
                      value={vessel.id}
                    >
                      {vessel.name.replace(/^MV /, '')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {chosen && chosenBefore ? (
              <>
                <VesselComparison
                  baseline={chosenBefore}
                  optimized={chosen}
                />

                <div className="an-insight">
                  <span>
                    Waiting{' '}
                    {formatNumber(
                      chosenBefore.waiting_minutes,
                    )}
                    {' → '}
                    {formatNumber(chosen.waiting_minutes)}
                    {' min'}
                  </span>

                  <strong className={
                    vesselSaved < 0
                      ? 'an-negative'
                      : ''
                  }>
                    {formatNumber(Math.abs(vesselSaved))}
                    {' min '}
                    {vesselSaved < 0 ? 'added' : 'saved'}
                  </strong>
                </div>
              </>
            ) : (
              <div className="an-state">
                No vessel arrivals available for comparison.
              </div>
            )}
          </section>

          <section className="an-panel an-limits-panel">
            <div className="an-panel-header">
              <h2>Remaining limitations</h2>
            </div>

            <div className="an-limit-list">
              <div className="an-limit">
                <div className="an-limit-icon an-limit-rail">
                  <TrainFront size={20} strokeWidth={1.6} />
                </div>

                <div>
                  <strong>
                    {optimized.rail_deadline_misses}
                    {' rail deadline misses'}
                  </strong>

                  <p>
                    {optimized.rail_deadline_misses > 0
                      ? 'Some scheduled rail delivery deadlines remain unmet.'
                      : 'All modeled rail delivery deadlines were met.'}
                  </p>
                </div>
              </div>

              <div className="an-limit">
                <div className="an-limit-icon an-limit-cargo">
                  <Box size={20} strokeWidth={1.6} />
                </div>

                <div>
                  <strong>
                    {optimized.diversions}
                    {' eligible containers diverted'}
                  </strong>

                  <p>
                    {optimized.model_cost_units}
                    {' extra route cost units; road substitution is a trade-off.'}
                  </p>
                </div>
              </div>

              <div className="an-limit">
                <div className="an-limit-icon an-limit-yard">
                  <Warehouse size={20} strokeWidth={1.6} />
                </div>

                <div>
                  <strong>
                    {formatNumber(
                      afterAnalytics.peak_yard_percent,
                    )}% peak yard occupancy
                  </strong>

                  <p>
                    {formatNumber(
                      beforeAnalytics.peak_yard_percent,
                    )}% without recovery. Highest observed
                    storage pressure across all yards.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="an-state">
          No scenario results available.
        </div>
      )}

      <footer className="an-footer">
        <div>
          <span>
            Demo terminal · Calculated from the same synthetic scenario model
          </span>

          <button
            onClick={() => setMethodOpen(true)}
          >
            <ChevronRight size={12} />
            How these results were calculated
          </button>
        </div>

        <span>
          Recovery: {config.policy === 'reassign_reroute'
            ? 'reassign + reroute'
            : 'reassign only'}
        </span>
      </footer>

      {methodOpen && (
        <div
          className="an-modal-backdrop"
          onClick={() => setMethodOpen(false)}
        >
          <section
            className="an-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Analytics calculation methodology"
            onClick={event => event.stopPropagation()}
          >
            <header className="an-panel-header">
              <h2>How these results were calculated</h2>

              <button
                className="an-close"
                aria-label="Close methodology"
                onClick={() => setMethodOpen(false)}
              >
                <X size={18} />
              </button>
            </header>

            <p>
              Two 60-minute experiments use the same initial
              manifest and selected disruptions. The recovery
              experiment enables the configured recovery policy.
            </p>

            <dl>
              <dt>Vessel waiting</dt>
              <dd>
                Accumulated waiting offshore across all vessels
                in 30-second simulation intervals.
              </dd>

              <dt>Cargo dispatched</dt>
              <dd>
                Containers that have completed their delivery,
                counted at 15-minute intervals.
              </dd>

              <dt>Berth service time</dt>
              <dd>
                Time from first berth assignment to departure.
                Includes recovery-related delay. Initially
                berthed and unfinished vessels are excluded
                from the mean.
              </dd>

              <dt>Rail deadline misses</dt>
              <dd>
                Original planned rail delivery deadlines
                missed by eligible containers, including
                undelivered cargo.
              </dd>

              <dt>Yard occupancy and route costs</dt>
              <dd>
                Peak observed yard utilization. Two illustrative
                model cost units are assigned per actual
                road diversion.
              </dd>
            </dl>

            <button
              className="an-method-done"
              onClick={() => setMethodOpen(false)}
            >
              Done
            </button>
          </section>
        </div>
      )}
    </div>
  )
}
