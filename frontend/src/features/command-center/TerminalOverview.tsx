import { useState } from 'react'
import type { TerminalState } from '../../services/api'
import { simulationTime } from '../../app/simulationTime'
import { inPort, remainingMoves, yardUsed } from './selectors'

interface Props {
  state: TerminalState
  selected: string
  onSelect: (id: string) => void
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

const readable = (status?: string) =>
  (status ?? 'unknown').replaceAll('_', ' ')

export default function TerminalOverview({
  state,
  selected,
  onSelect,
}: Props) {
  const [hover, setHover] = useState<{
    name: string
    detail: string
  } | null>(null)

  const berths = state.berths ?? []
  const vessels = state.vessels ?? []
  const cranes = state.cranes ?? []
  const yards = state.yards ?? []
  const trucks = state.trucks ?? []
  const trains = state.trains ?? []
  const now = state.time_s ?? 0

  const berthX = (id?: string | null) =>
    18 + Math.max(0, berths.findIndex(b => b.id === id)) * 154

  const active = vessels.filter(v => inPort(v.status))

  const departures = new Map(
    (state.events ?? [])
      .filter(e =>
        e.event_type === 'vessel_departed' &&
        now - e.time_s < 90
      )
      .map(e => [e.resource_id, e] as const)
  )

  const channel = vessels.filter(v =>
    v.status === 'waiting' ||
    (
      v.status === 'approaching' &&
      v.arrival_time_s - now <= 180
    )
  )

  const movingVessels = vessels.filter(v =>
    inPort(v.status) ||
    channel.includes(v) ||
    (
      v.status === 'departed' &&
      departures.has(v.id)
    )
  )

  const chosen = berths.find(b => b.id === selected) ?? berths[0]
  const chosenCrane = cranes.find(c => c.berth_id === chosen?.id)

  const chosenVessel = active.find(
    v => v.assigned_berth_id === chosen?.id
  )

  const selectedFailure = chosenCrane?.status === 'out_of_service'

  const departingTrain = trains.find(
    t => t.departed_at_s != null && t.arrived_at_s == null
  )

  const nextTrain = trains.find(t => t.departed_at_s == null)
  const rail = departingTrain ?? nextTrain

  return (
    <section className="cc-pane cc-terminal">
      <header className="cc-pane-heading">
        <h2>Terminal layout</h2>
        <span>Plan view · {simulationTime(now).slice(0, 5)}</span>
      </header>

      <div className="cc-map-wrap">
        <svg
          className="cc-map"
          viewBox="0 0 640 400"
          aria-label="Interactive terminal layout"
        >
          <defs>
            <pattern
              id="water-grid"
              width="20"
              height="20"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M20 0H0V20"
                fill="none"
                stroke="#E2E0D8"
                strokeWidth=".5"
                opacity=".6"
              />
            </pattern>
          </defs>

          <rect width="640" height="400" fill="#F8F7F4" />

          <rect width="640" height="172" fill="#E2E6EC" />
          <rect width="640" height="172" fill="url(#water-grid)" />

          <text x="17" y="24" className="cc-map-caption">
            APPROACH CHANNEL
          </text>

          <text x="622" y="23" textAnchor="middle" className="cc-map-caption">
            N
          </text>

          <path
            d="M622 46V29M617 35L622 29L627 35"
            fill="none"
            stroke="#52525B"
          />

          {berths.map(berth => {
            const x = berthX(berth.id)
            const crane = cranes.find(c => c.berth_id === berth.id)

            const vessel = active.find(
              v => v.assigned_berth_id === berth.id
            )

            const reservation = vessels.find(
              v => v.reberth_target_id === berth.id
            )

            const failed = crane?.status === 'out_of_service'

            const name = `Berth ${berth.id} · ${vessel?.name ?? reservation?.name ?? 'Vacant'}`

            const detail = `${crane?.id ?? 'No crane'} · ${readable(crane?.status)}${
              vessel ? ` · ${remainingMoves(state, vessel.id)} moves remaining` : ''
            }`

            const show = () => setHover({ name, detail })

            return (
              <g
                key={berth.id}
                className={`cc-berth ${failed ? 'failed' : ''} ${
                  chosen?.id === berth.id ? 'selected' : ''
                }`}
                role="button"
                tabIndex={0}
                aria-label={`${name}, ${detail}`}
                aria-pressed={chosen?.id === berth.id}
                onClick={() => onSelect(berth.id)}
                onMouseEnter={show}
                onMouseLeave={() => setHover(null)}
                onFocus={show}
                onBlur={() => setHover(null)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect(berth.id)
                  }
                }}
              >
                <rect
                  x={x} y="44" width="138" height="160"
                  rx="4" className="cc-slip"
                />

                <text
                  x={x + 69}
                  y="59"
                  textAnchor="middle"
                  className="cc-ship-label"
                >
                  {(vessel?.name ?? reservation?.name ?? 'VACANT')
                    .replace('MV ', '')
                    .toUpperCase()
                    .slice(0, 16)}
                </text>

                <rect
                  x={x + 5} y="68" width="128" height="70"
                  rx="3" className="cc-slip-water"
                />

                {!vessel && (
                  <path
                    d={`M${x + 32} 103H${x + 107}`}
                    stroke="#CBCBC5"
                    strokeDasharray="6 5"
                  />
                )}

                <path
                  d={`M${x + 69} 138V158`}
                  className="cc-crane-line"
                />

                {vessel && crane?.status === 'operating' && (
                  <circle
                    r="2.5"
                    fill="#3F626E"
                    className="cc-moving"
                    style={{
                      transform: `translate(${
                        x + 69
                      }px, ${
                        143 + (remainingMoves(state, vessel.id) % 2) * 9
                      }px)`,
                    }}
                    pointerEvents="none"
                  />
                )}

                {failed && (
                  <path
                    d={`M${x + 61} 143l16 12m0 -12l-16 12`}
                    stroke="#B84A39"
                    strokeWidth="2"
                    fill="none"
                  />
                )}

                <rect
                  x={x + 43} y="151" width="52" height="28"
                  rx="3" className="cc-berth-tag"
                />

                <text
                  x={x + 69} y="170"
                  textAnchor="middle" className="cc-berth-text"
                >
                  {berth.id}
                </text>

                <rect
                  x={x + 45} y="183" width="48" height="19"
                  rx="2" className="cc-crane-tag"
                />

                <text
                  x={x + 69} y="197"
                  textAnchor="middle" className="cc-crane-text"
                >
                  {crane?.id ?? '—'}
                </text>
              </g>
            )
          })}

          <path
            d="M0 167H640"
            stroke="#A3A6A1"
            strokeWidth="1.5"
            pointerEvents="none"
          />

          {movingVessels.map(vessel => {
            const source = berthX(vessel.assigned_berth_id)

            const target = berthX(
              vessel.reberth_target_id ?? vessel.assigned_berth_id
            )

            const progress = vessel.status === 'reberthing'
              ? clamp(1 - ((vessel.reberth_due_s ?? now) - now) / 90)
              : 0

            let x = source + 16 + (target - source) * progress
            let y = 83 - Math.sin(progress * Math.PI) * 28
            let scale = 1

            if (
              vessel.status === 'waiting' ||
              vessel.status === 'approaching'
            ) {
              const index = channel.indexOf(vessel)
              const laneX = 20 + (index % 6) * 96

              const arrivalProgress =
                vessel.status === 'waiting'
                  ? 1
                  : clamp(
                      1 - (vessel.arrival_time_s - now) / 180
                    )

              x = laneX + 55 * (1 - arrivalProgress)
              y = 29
              scale = 0.35
            } else if (vessel.status === 'departed') {
              const departure = departures.get(vessel.id)

              const oldBerth = departure?.message
                .match(/departed from (B\d+)/)?.[1]

              const elapsed = clamp(
                (now - (departure?.time_s ?? now) + 30) / 90
              )

              x = berthX(oldBerth) + 16 +
                elapsed * (640 - berthX(oldBerth))

              y = 83 - elapsed * 54
              scale = 1 - elapsed * 0.65
            }

            const failed = cranes.some(c =>
              c.berth_id === vessel.assigned_berth_id &&
              c.status === 'out_of_service'
            )

            const moves = Math.min(5, remainingMoves(state, vessel.id))

            return (
              <g
                key={vessel.id}
                className={`cc-moving ${failed ? 'cc-ship-failed' : ''}`}
                style={{
                  transform: `translate(${x}px, ${y}px) scale(${scale})`,
                }}
                pointerEvents={inPort(vessel.status) ? 'none' : 'auto'}
                onMouseEnter={() => {
                  if (!inPort(vessel.status)) {
                    setHover({
                      name: vessel.name,
                      detail: readable(vessel.status),
                    })
                  }
                }}
                onMouseLeave={() => setHover(null)}
              >
                <path
                  d="M0 0H91L108 20L91 40H0Z"
                  className="cc-hull"
                />

                <rect
                  x="5" y="5" width="12" height="30"
                  rx="1.5" fill="#f8faf9"
                />

                {Array.from({ length: moves }, (_, i) => (
                  <rect
                    key={i}
                    x={23 + i * 13}
                    y="5"
                    width="10"
                    height="30"
                    rx="1"
                    className="cc-ship-container"
                  />
                ))}
              </g>
            )
          })}

          <rect y="212" width="640" height="28" fill="#D5DAE2" />

          <path
            d="M0 224H640"
            stroke="#ffffff"
            strokeDasharray="9 7"
          />

          <text x="12" y="237" className="cc-small-map">
            QUAY ACCESS ROAD
          </text>

          {trucks.filter(t =>
            t.task_due_s != null &&
            ['outbound', 'returning'].includes(t.location)
          ).map((truck, i) => {
            const returning = truck.location === 'returning'

            const start = truck.task_started_s ?? now
            const end = truck.task_due_s ?? now
            const progress = clamp((now - start) / Math.max(1, end - start))

            const x = 18 + (returning ? 1 - progress : progress) * 590

            return (
              <g
                key={truck.id}
                className="cc-moving"
                style={{
                  transform: `translate(${x}px, ${214 + (i % 2) * 13}px)`,
                }}
                onMouseEnter={() => setHover({
                  name: truck.id,
                  detail: `${readable(truck.status)} · ${truck.fuel_percent}% fuel`,
                })}
                onMouseLeave={() => setHover(null)}
              >
                <rect
                  width="18" height="9" rx="1.5"
                  fill={truck.status === 'out_of_service' ? '#B84A39' : '#3F626E'}
                />
                <rect
                  x="18" width="6" height="9" rx="1"
                  fill="#A0B3B5"
                />
              </g>
            )
          })}

          {yards.map((yard, i) => {
            const x = 18 + i * 154
            const used = yardUsed(state, yard.id)
            const percent = used / yard.capacity_teu * 100
            const cells = Math.round(clamp(percent / 100) * 15)
            const risky = percent >= 80

            const show = () => setHover({
              name: yard.name,
              detail: `${used}/${yard.capacity_teu} TEU · ${Math.round(percent)}% occupied`,
            })

            return (
              <g
                key={yard.id}
                tabIndex={0}
                role="img"
                aria-label={`${yard.name}, ${Math.round(percent)}% occupied`}
                onMouseEnter={show}
                onMouseLeave={() => setHover(null)}
                onFocus={show}
                onBlur={() => setHover(null)}
              >
                <text
                  x={x + 69}
                  y="258"
                  textAnchor="middle"
                  className="cc-yard-label"
                >
                  {yard.name.toUpperCase() === 'REEFER YARD' ? 'REEFER' : yard.name.toUpperCase()}
                </text>

                <rect
                  x={x + 3} y="268" width="132" height="67"
                  rx="3" fill="#F8F7F4" stroke="#B5BFCB"
                />

                {Array.from({ length: 15 }, (_, j) => (
                  <rect
                    key={j}
                    x={x + 9 + (j % 5) * 24}
                    y={274 + Math.floor(j / 5) * 19}
                    width="21"
                    height="16"
                    rx="1.5"
                    className="cc-yard-cell"
                    fill={
                      j < cells
                        ? risky ? '#B79A67' : '#8299A6'
                        : '#E5E7E6'
                    }
                  />
                ))}

                <text
                  x={x + 69}
                  y="350"
                  textAnchor="middle"
                  fill={risky ? '#A16207' : '#52525B'}
                  className="cc-yard-percent"
                >
                  {Math.round(percent)}%
                </text>
              </g>
            )
          })}

          <rect y="360" width="640" height="40" fill="#F8F7F4" />

          {Array.from({ length: 50 }, (_, i) => (
            <path
              key={i}
              d={`M${i * 13} 362V379`}
              stroke="#B5BFCB"
            />
          ))}

          <path
            d="M0 366H640M0 375H640"
            stroke="#9EA7A5"
          />

          {rail && (
            <g
              key={rail.id}
              className="cc-moving"
              style={{
                transform: `translate(${
                  departingTrain
                    ? 332 + 310 * clamp(
                        (
                          now -
                          (departingTrain.departed_at_s ?? now) -
                          (departingTrain.delay_s ?? 0)
                        ) / 180
                      )
                    : 332
                }px, 359px)`,
              }}
              onMouseEnter={() => setHover({
                name: rail.id,
                detail: `${rail.capacity_teu} TEU · ${
                  rail.departed_at_s == null ? 'Scheduled' : 'In transit'
                }`,
              })}
              onMouseLeave={() => setHover(null)}
            >
              {Array.from({ length: 5 }, (_, i) => (
                <rect
                  key={i}
                  x={i * 41}
                  width="37"
                  height="20"
                  rx="2"
                  fill="#D0DAD9"
                  stroke="#849B9F"
                />
              ))}
            </g>
          )}

          <text x="12" y="393" className="cc-small-map">
            RAIL DISPATCH
          </text>
        </svg>

        {hover && (
          <div className="cc-map-tooltip" role="tooltip">
            <strong>{hover.name}</strong>
            <span>{hover.detail}</span>
          </div>
        )}
      </div>

      <div className="cc-map-legend">
        <span><i className="cc-dot working" />Working</span>
        <span><i className="cc-dot restricted" />Restricted</span>
        <span><i className="cc-dot available" />Available</span>
        <span><i className="cc-dot risk" />Capacity risk</span>
      </div>

      <div className="cc-berth-detail" key={chosen?.id}>
        <div>
          <strong>
            Berth {chosen?.id ?? '—'} · {chosenVessel?.name ?? 'Vacant'}
          </strong>

          <p>
            Crane {chosenCrane?.id ?? '—'} {readable(chosenCrane?.status)}
            {chosenVessel && ` · ${remainingMoves(state, chosenVessel.id)} moves remaining`}
          </p>
        </div>

        <span className={`cc-berth-status ${selectedFailure ? 'danger' : ''}`}>
          <i className={`cc-dot ${selectedFailure ? 'restricted' : 'working'}`} />
          {selectedFailure ? 'Restricted' : readable(chosen?.status)}
        </span>
      </div>
    </section>
  )
}
