import { AnimatePresence, motion } from 'framer-motion'
import type {
  SandboxFrame,
  SandboxVessel,
} from './types'

function shortName(name: string) {
  return name
    .replace(/^MV /, '')
    .replace('Ocean Relay', 'Ocean')
    .replace('Coastal Trader', 'Coastal')
    .replace('Eastern Star', 'Eastern')
    .replace('Goan Horizon', 'Goan')
}

function Ship({
  vessel,
  waiting = false,
  blocked = false,
}: {
  vessel: SandboxVessel
  waiting?: boolean
  blocked?: boolean
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.2 }}
      className={`sr-ship ${
        waiting || blocked ? 'sr-ship-blocked' : ''
      }`}
      title={vessel.name}
    >
      <span className="sr-hull">
        <i /><i /><i /><i />
      </span>
      <span>{shortName(vessel.name)}</span>
    </motion.div>
  )
}

export default function RecoveryMap({
  frame,
}: {
  frame: SandboxFrame
}) {
  const cells = 20

  const filled = Math.round(
    cells * Math.min(
      1,
      frame.yard_used / Math.max(1, frame.yard_capacity),
    ),
  )

  return (
    <div className="sr-terminal-map">
      <div className="sr-land">
        <div className="sr-yard-block">
          <div className="sr-yard-heading">
            <span>YARD</span>
            <span>
              {frame.yard_used} / {frame.yard_capacity}
            </span>
          </div>

          <div className="sr-yard-grid">
            {Array.from({ length: cells }, (_, index) => (
              <motion.span
                key={index}
                animate={{
                  backgroundColor:
                    index < filled
                      ? '#8B9AA4'
                      : '#E9E8E4',
                }}
                transition={{ duration: 0.2 }}
              />
            ))}
          </div>
        </div>

        <div className="sr-routes">
          <span className={
            frame.rail_status === 'DELAYED'
              ? 'sr-route-alert'
              : ''
          }>
            RAIL {frame.rail_status}
          </span>
          <span className={
            frame.road_status === 'BLOCKED'
              ? 'sr-route-alert'
              : ''
          }>
            ROAD {frame.road_status}
          </span>
        </div>
      </div>

      <div className="sr-road">

      </div>

      <div className="sr-berth-row">
        {frame.berths.map(berth => (
          <div
            key={berth.id}
            className="sr-berth"
          >
            <span>{berth.id}</span>
            <span
              className={`sr-crane ${
                berth.blocked
                  ? 'sr-crane-blocked'
                  : ''
              }`}
              title={
                berth.blocked
                  ? `${berth.crane} unavailable`
                  : `${berth.crane} operational`
              }
            >
              {berth.crane}
            </span>
          </div>
        ))}
      </div>

      <div className="sr-water">
        <div className="sr-docked">
          {frame.berths.map(berth => (
            <div
              key={berth.id}
              className="sr-slip"
            >
              <AnimatePresence mode="popLayout">
                {berth.vessel && (
                  <Ship
                    key={berth.vessel.id}
                    vessel={berth.vessel}
                    blocked={berth.blocked}
                  />
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>

        <div className="sr-channel">
          {frame.waiting.length > 0 ? (
            <>
              <span className="sr-wait-count">
                {frame.waiting.length} WAITING
              </span>
              <div className="sr-wait-ships">
                <AnimatePresence mode="popLayout">
                  {frame.waiting.map(vessel => (
                    <Ship
                      key={vessel.id}
                      vessel={vessel}
                      waiting
                    />
                  ))}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <span className="sr-channel-clear">
              CHANNEL CLEAR
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
