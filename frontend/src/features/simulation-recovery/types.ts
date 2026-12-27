export type DisruptionKind =
  | 'crane'
  | 'truck'
  | 'rail'
  | 'yard'
  | 'priority'

export type RecoveryPolicy =
  | 'reassign'
  | 'reassign_reroute'

export type RecoveryConfig = {
  selected: DisruptionKind[]
  durations: Record<string, number>
  policy: RecoveryPolicy
}

export interface SandboxVessel {
  id: string
  name: string
}

export interface SandboxBerth {
  id: string
  crane: string
  blocked: boolean
  vessel: SandboxVessel | null
}

export interface SandboxFrame {
  time_s: number
  berths: SandboxBerth[]
  waiting: SandboxVessel[]
  yard_used: number
  yard_capacity: number
  rail_status: string
  road_status: string
  dispatched: number
  total: number
  action: string | null
}

export interface SandboxMetrics {
  waiting_minutes: number
  dispatched_30: number
  rail_deadline_misses: number
  diversions: number
  model_cost_units: number
}

export interface SandboxVariant {
  analytics: VariantAnalytics
  frames: SandboxFrame[]
  metrics: SandboxMetrics
  actions: {
    time_s: number
    message: string
  }[]
}

export interface SandboxResult {
  step_s: number
  horizon_s: number
  vessels_total: number
  deadline_count: number
  healthy: SandboxMetrics
  without: SandboxVariant
  optimized: SandboxVariant
}


export interface VesselAnalytics {
  id: string
  name: string
  berth: string | null
  waiting_minutes: number
  berth_minutes: number
  initially_berthed: boolean
  completed: boolean
  arrived: boolean
}

export interface VariantAnalytics {
  cargo_series: {
    minute: number
    dispatched: number
  }[]
  vessels: VesselAnalytics[]
  peak_yard_percent: number
  completed_arrivals: number
  within_target_count: number
  mean_berth_minutes: number | null
}
