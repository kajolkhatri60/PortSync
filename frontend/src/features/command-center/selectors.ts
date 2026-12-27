import type { TerminalState } from '../../services/api'

export const inPort = (status: string | undefined) =>
  ['berthed', 'unloading', 'reberthing'].includes(status ?? '')

export const remainingMoves = (state: TerminalState, vesselId: string) =>
  (state.containers ?? []).filter(
    c => c.vessel_id === vesselId && c.location_type === 'vessel'
  ).length

export const yardUsed = (state: TerminalState, id: string) =>
  (state.containers ?? [])
    .filter(c => c.location_type === 'yard' && c.location_id === id)
    .reduce((sum, c) => sum + (c.size_teu ?? 1), 0)

export function forecastArrivals(state: TerminalState, now: number) {
  const vessels = state.vessels ?? []
  const berths = state.berths ?? []
  const cranes = state.cranes ?? []

  const failures = (state.disruptions ?? [])
    .filter(d => d.status === 'active')

  const releases = new Map<string, number>()

  for (const berth of berths) {
    const crane = cranes.find(c => c.berth_id === berth.id)

    const occupant = vessels.find(
      v => inPort(v.status) && v.assigned_berth_id === berth.id
    )

    const reserved = vessels.find(
      v => v.reberth_target_id === berth.id
    )

    const failure = failures.find(d => d.resource_id === crane?.id)

    if (
      !crane ||
      (crane.status === 'out_of_service' && !failure) ||
      ['maintenance', 'restricted'].includes(crane.status ?? '')
    ) {
      releases.set(berth.id, Infinity)
      continue
    }

    let release = Math.max(now, failure?.end_time_s ?? now)

    const service = (id: string) =>
      Math.ceil(remainingMoves(state, id) * 3600 / crane.moves_per_hour)

    if (occupant?.status === 'reberthing') {
      release = Math.max(release, occupant.reberth_due_s ?? now)
    } else if (occupant) {
      release += service(occupant.id)
    } else if (reserved) {
      release = Math.max(release, reserved.reberth_due_s ?? now)
        + service(reserved.id)
    } else if (berth.status !== 'available') {
      release = Infinity
    }

    releases.set(berth.id, release)
  }

  return vessels
    .filter(v =>
      v.status === 'approaching' &&
      v.arrival_time_s <= now + 1800
    )
    .sort((a, b) => a.arrival_time_s - b.arrival_time_s)
    .map(vessel => {
      const selected = berths.filter(b =>
        b.max_length_m >= vessel.length_m &&
        b.max_draft_m >= vessel.draft_m &&
        Number.isFinite(releases.get(b.id) ?? Infinity)
      ).sort((a, b) =>
        (releases.get(a.id) ?? Infinity) -
        (releases.get(b.id) ?? Infinity)
      )[0]

      const release = selected
        ? releases.get(selected.id) ?? Infinity
        : Infinity

      const crane = cranes.find(c => c.berth_id === selected?.id)

      if (selected && crane) {
        releases.set(
          selected.id,
          Math.max(release, vessel.arrival_time_s) +
          Math.ceil(
            remainingMoves(state, vessel.id) * 3600 / crane.moves_per_hour
          )
        )
      }

      return {
        vessel,
        berth: selected?.id ?? null,
        readiness: !selected
          ? 'Unassigned'
          : release <= vessel.arrival_time_s
            ? 'Planned'
            : 'At risk',
        moves: remainingMoves(state, vessel.id),
      }
    })
}
