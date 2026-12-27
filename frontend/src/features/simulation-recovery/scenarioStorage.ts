import type {
  DisruptionKind,
  RecoveryConfig,
} from './types'

const KEY = 'portsync.last-recovery-experiment'

const kinds: DisruptionKind[] = [
  'crane',
  'truck',
  'rail',
  'yard',
  'priority',
]

export function rememberScenario(config: RecoveryConfig) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(config))
  } catch {
    // Storage may be unavailable in restricted environments.
  }
}

export function readScenario(): RecoveryConfig | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null

    const config = JSON.parse(raw) as RecoveryConfig

    if (
      !Array.isArray(config.selected)
      || !config.selected.every(k => kinds.includes(k))
      || !config.durations
      || !['reassign', 'reassign_reroute'].includes(
        config.policy,
      )
    ) {
      return null
    }

    return config
  } catch {
    return null
  }
}
