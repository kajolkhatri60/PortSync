import { useEffect, useRef, useState } from 'react'
import { Plus, Minus, RotateCcw, Maximize, Layers } from 'lucide-react'
import { motion } from 'framer-motion'

import type { TerminalState } from '../../services/api'
import { remainingMoves, yardUsed } from '../command-center/selectors'
import {
  createTerminalScene,
  type ViewMode,
  type SceneLayers,
} from './terminalScene'

interface Props {
  state: TerminalState
  playing: boolean
  replaying: boolean
  speed: number
  selected: string
  onSelect: (id: string) => void
}

export default function TerminalViewport({
  state,
  playing,
  replaying,
  speed,
  onSelect,
}: Props) {
  const host = useRef<HTMLDivElement>(null)

  const runtime = useRef<ReturnType<typeof createTerminalScene> | null>(null)

  const selectRef = useRef(onSelect)

  const [mode, setMode] = useState<ViewMode>('3D')
  const [hover, setHover] = useState<string | null>(null)

  const [point, setPoint] = useState({
    x: 0,
    y: 0,
    flipX: false,
    flipY: false,
  })
  const [showLayers, setShowLayers] = useState(false)
  const [renderError, setRenderError] = useState(false)

  const [layers, setLayers] = useState<SceneLayers>({
    labels: true,
    cargo: true,
    traffic: true,
    routes: true,
  })

  useEffect(() => {
    selectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!host.current) return

    try {
      const scene = createTerminalScene(
        host.current,
        id => selectRef.current(id),
        setHover,
      )

      runtime.current = scene

      return () => {
        scene.dispose()
        runtime.current = null
      }
    } catch {
      const timer = window.setTimeout(() => {
        setRenderError(true)
      }, 0)

      return () => window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    runtime.current?.sync(state, layers, playing, speed, replaying)
  }, [state, layers, playing, speed, replaying])

  useEffect(() => {
    runtime.current?.setView(mode)
  }, [mode])

  const hoveredAsset = [
    ...(state.vessels ?? []),
    ...(state.cranes ?? []),
    ...(state.berths ?? []),
    ...(state.yards ?? []),
    ...(state.trucks ?? []),
    ...(state.trains ?? []),
  ].find(asset => asset.id === hover)

  const vessel = state.vessels?.find(v => v.id === hover)
  const crane = state.cranes?.find(c => c.id === hover)
  const berth = state.berths?.find(b => b.id === hover)
  const yard = state.yards?.find(y => y.id === hover)
  const truck = state.trucks?.find(t => t.id === hover)
  const train = state.trains?.find(t => t.id === hover)

  const time = (seconds: number) =>
    new Date((28800 + seconds) * 1000)
      .toISOString().slice(11, 16)

  const details: [string, string][] = vessel ? [
    ['Berth', vessel.assigned_berth_id ?? 'Unassigned'],
    ['Remaining moves', String(remainingMoves(state, vessel.id))],
    ['ETA / arrival', time(vessel.arrival_time_s)],
  ] : crane ? [
    ['Assigned berth', crane.berth_id],
    ['Moves per hour', String(crane.moves_per_hour)],
  ] : berth ? [
    ['Current vessel', state.vessels?.find(v =>
      v.assigned_berth_id === berth.id &&
      v.status !== 'departed'
    )?.name ?? 'Vacant'],
  ] : yard ? [
    ['Occupancy', `${yardUsed(state, yard.id)} / ${yard.capacity_teu} TEU`],
  ] : truck ? [
    ['Fuel', `${truck.fuel_percent}%`],
    ['Location', truck.location],
  ] : train ? [
    ['Departure', time(train.departure_time_s)],
    ['Capacity', `${train.capacity_teu} TEU`],
  ] : []

  return (
    <section className="dt-model">
      <header className="dt-section-heading">
        <h2>Terminal model</h2>

        <div className="dt-view-actions">
          <div className="dt-segments" aria-label="Terminal viewing mode">
            {(['2D', '3D'] as const).map(value => (
              <button
                key={value}
                className={value === mode ? 'active' : ''}
                aria-pressed={value === mode}
                onClick={() => setMode(value)}
              >
                {value}
              </button>
            ))}
          </div>

          <div className="dt-layer-wrapper">
            <button
              className="dt-outline"
              aria-expanded={showLayers}
              onClick={() => setShowLayers(!showLayers)}
            >
              <Layers size={13} /> Layers
            </button>

            {showLayers && (
              <motion.div
                className="dt-layer-menu"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
              >
                {(Object.keys(layers) as (keyof SceneLayers)[]).map(key => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={e => setLayers(previous => ({
                        ...previous,
                        [key]: e.target.checked,
                      }))}
                    />
                    {key === 'cargo' ? 'Container stacks'
                      : key === 'traffic' ? 'Road and rail traffic'
                      : key === 'routes' ? 'Planned routes'
                      : 'Hover information'}
                  </label>
                ))}
              </motion.div>
            )}
          </div>
        </div>
      </header>

      <div
        className="dt-viewport"
        onPointerMoveCapture={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          const x = event.clientX - rect.left
          const y = event.clientY - rect.top

          setPoint({
            x,
            y,
            flipX: x > rect.width / 2,
            flipY: y > rect.height / 2,
          })
        }}
        onPointerLeave={() => {
          setHover(null)
        }}
      >
        <div ref={host} className="dt-canvas" />

        <div className="dt-view-label">
          {mode} · {mode === '3D' ? 'Orthographic' : 'Plan view'}
        </div>

        <div className="dt-map-controls">
          <button title="Zoom in" aria-label="Zoom in"
            onClick={() => runtime.current?.zoom(1.15)}>
            <Plus size={15} />
          </button>

          <button title="Zoom out" aria-label="Zoom out"
            onClick={() => runtime.current?.zoom(0.87)}>
            <Minus size={15} />
          </button>

          <button title="Reset rotation" aria-label="Reset rotation"
            onClick={() => runtime.current?.reset()}>
            <RotateCcw size={14} />
          </button>

          <button title="Fit terminal" aria-label="Fit terminal"
            onClick={() => runtime.current?.fit()}>
            <Maximize size={14} />
          </button>
        </div>

        {layers.labels && hoveredAsset && (
          <div
            className="dt-hover-info"
            role="tooltip"
            style={{
              left: point.x + (point.flipX ? -12 : 12),
              top: point.y + (point.flipY ? -12 : 12),
              right: 'auto',
              bottom: 'auto',
              transform: `translate(${point.flipX ? '-100%' : '0'}, ${point.flipY ? '-100%' : '0'})`,
              pointerEvents: 'none',
              width: 'max-content',
              maxWidth: 220,
              zIndex: 10,
            }}
          >
            <strong>
              {'name' in hoveredAsset
                ? String(hoveredAsset.name)
                : hoveredAsset.id}
            </strong>

            <span>
              {hoveredAsset.id} · {(hoveredAsset.status ?? '').replaceAll('_', ' ')}
            </span>

            {details.map(([key, value]) => (
              <div key={key} style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                marginTop: 4,
                fontSize: 12,
              }}>
                <span>{key}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        )}

        {renderError && (
          <div className="dt-render-error">
            <strong>3D rendering unavailable</strong>
            <p>Enable WebGL or hardware acceleration in your browser.</p>
          </div>
        )}
      </div>

      <div className="dt-legend">
        {[
          ['Operating', '#3F626E'],
          ['Available', '#A1A1AA'],
          ['Restricted', '#B84A39'],
          ['At risk', '#A16207'],
          ['Planned route', '#64748B'],
        ].map(([label, color]) => (
          <span key={label}>
            <i style={{ background: color }} /> {label}
          </span>
        ))}
      </div>
    </section>
  )
}
