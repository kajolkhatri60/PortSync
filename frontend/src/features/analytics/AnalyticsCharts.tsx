import { formatNumber } from './utils'
import type {
  SandboxResult,
  VesselAnalytics,
} from '../simulation-recovery/types'

export function DispatchChart({
  result,
}: {
  result: SandboxResult
}) {
  const baseline =
    result.without.analytics.cargo_series

  const recovered =
    result.optimized.analytics.cargo_series

  const highest = Math.max(
    10,
    ...baseline.map(p => p.dispatched),
    ...recovered.map(p => p.dispatched),
  )

  const maximum = Math.ceil(highest / 10) * 10

  const top = 24
  const bottom = 148
  const chartHeight = bottom - top

  const y = (value: number) =>
    bottom - value / maximum * chartHeight

  const left = 36
  const groupWidth = 168
  const barWidth = 51

  return (
    <svg
      viewBox="0 0 716 176"
      className="an-dispatch-chart"
      role="img"
      aria-label="Calculated cargo dispatched at 15, 30, 45 and 60 minutes, comparing no recovery with PortSync"
    >
      <rect
        x={left + groupWidth}
        y={top}
        width={groupWidth}
        height={chartHeight}
        fill="#F0EEE8"
      />

      {[maximum, maximum / 2, 0].map(value => (
        <g key={value}>
          <line
            x1={left}
            y1={y(value)}
            x2={708}
            y2={y(value)}
            stroke="#E2E0D8"
          />

          <text
            x={26}
            y={y(value) + 4}
            textAnchor="end"
            className="an-chart-label"
          >
            {value}
          </text>
        </g>
      ))}

      {baseline.map((point, index) => {
        const optimized = recovered.find(
          item => item.minute === point.minute,
        )

        const x =
          left + index * groupWidth + 32

        return (
          <g key={point.minute}>
            <rect
              x={x}
              y={y(point.dispatched)}
              width={barWidth}
              height={bottom - y(point.dispatched)}
              fill="#A0A19D"
              rx="3"
              className="an-chart-bar"
            >
              <title>
                Without recovery: {point.dispatched}
              </title>
            </rect>

            <text
              x={x + barWidth / 2}
              y={y(point.dispatched) - 7}
              textAnchor="middle"
              className="an-chart-value an-chart-muted"
            >
              {point.dispatched}
            </text>

            {optimized && (
              <>
                <rect
                  x={x + barWidth + 5}
                  y={y(optimized.dispatched)}
                  width={barWidth}
                  height={bottom - y(optimized.dispatched)}
                  fill="#3F626E"
                  rx="3"
                  className="an-chart-bar"
                >
                  <title>
                    PortSync: {optimized.dispatched}
                  </title>
                </rect>

                <text
                  x={x + barWidth + 5 + barWidth / 2}
                  y={y(optimized.dispatched) - 7}
                  textAnchor="middle"
                  className="an-chart-value"
                >
                  {optimized.dispatched}
                </text>
              </>
            )}

            <text
              x={x + barWidth + 2}
              y={166}
              textAnchor="middle"
              className="an-chart-label"
            >
              {point.minute} min
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function VesselBar({
  label,
  vessel,
  maximum,
}: {
  label: string
  vessel: VesselAnalytics
  maximum: number
}) {
  const waiting = vessel.waiting_minutes
  const berth = vessel.berth_minutes
  const total = waiting + berth

  return (
    <div className="an-vessel-row">
      <div className="an-vessel-label">
        <strong>{label}</strong>
        <span>
          {vessel.berth
            ? `Berth ${vessel.berth}`
            : 'Not berthed'}
        </span>
      </div>

      <div className="an-vessel-track">
        <div
          className="an-vessel-guide"
          style={{ left: '50%' }}
        />

        <div
          className="an-vessel-guide"
          style={{ left: '100%' }}
        />

        <div
          className="an-vessel-stack"
          style={{
            width: `${total / maximum * 100}%`,
          }}
        >
          {waiting > 0 && (
            <div
              className="an-segment an-segment-waiting"
              style={{
                flexBasis:
                  `${waiting / total * 100}%`,
              }}
              title={`${formatNumber(waiting)} min waiting`}
            >
              {waiting / maximum >= 0.12
                ? `${formatNumber(waiting)}m`
                : ''}
            </div>
          )}

          {berth > 0 && (
            <div
              className="an-segment an-segment-berth"
              style={{
                flexBasis:
                  `${berth / total * 100}%`,
              }}
              title={`${formatNumber(berth)} min at berth`}
            >
              {berth / maximum >= 0.12
                ? `${formatNumber(berth)}m`
                : ''}
            </div>
          )}
        </div>
      </div>

      <div className="an-vessel-total">
        <strong>{formatNumber(total)} min</strong>
        <span>
          {vessel.completed ? 'total' : 'observed'}
        </span>
      </div>
    </div>
  )
}

export function VesselComparison({
  baseline,
  optimized,
}: {
  baseline: VesselAnalytics
  optimized: VesselAnalytics
}) {
  const maximum = Math.max(
    10,
    Math.ceil(
      Math.max(
        baseline.waiting_minutes
          + baseline.berth_minutes,
        optimized.waiting_minutes
          + optimized.berth_minutes,
      ) / 10,
    ) * 10,
  )

  return (
    <div className="an-vessel-chart">
      <VesselBar
        label="No recovery"
        vessel={baseline}
        maximum={maximum}
      />

      <VesselBar
        label="PortSync"
        vessel={optimized}
        maximum={maximum}
      />

      <div className="an-vessel-axis">
        <span />
        <div>
          <span>Arrival</span>
          <span>{maximum / 2} min</span>
          <span>{maximum} min</span>
        </div>
        <span />
      </div>
    </div>
  )
}

export function BerthTarget({
  value,
}: {
  value: number | null
}) {
  const maximum = Math.max(
    10,
    Math.ceil((value ?? 0) / 5) * 5,
  )

  return (
    <div
      className="an-target-chart"
      role="img"
      aria-label={
        value === null
          ? 'No completed arrivals to measure'
          : `${formatNumber(value)} minute mean berth service time. Target five to seven minutes.`
      }
    >
      <div
        className="an-target-caption"
        style={{
          left: `${6 / maximum * 100}%`,
        }}
      >
        Target range
      </div>

      <div className="an-target-track">
        <span
          className="an-target-range"
          style={{
            left: `${5 / maximum * 100}%`,
            width: `${2 / maximum * 100}%`,
          }}
        />

        {value !== null && (
          <span
            className={`an-target-marker ${
              value >= 5 && value <= 7
                ? ''
                : 'an-target-outside'
            }`}
            style={{
              left: `${value / maximum * 100}%`,
            }}
          />
        )}
      </div>

      <div className="an-target-labels">
        <span>0</span>

        <span
          className="an-target-middle"
          style={{
            left: `${6 / maximum * 100}%`,
          }}
        >
          5–7 min
        </span>

        <span>{maximum} min</span>
      </div>
    </div>
  )
}
