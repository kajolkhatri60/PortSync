export type ResourceKind =
  'cranes' | 'trucks' | 'drivers' | 'yards'

export interface ResourceRow {
  id: string
  kind: ResourceKind
  subtitle: string
  assignment: string
  value: string
  percent: number | null
  readiness: string
  tone: 'normal' | 'warning' | 'danger'
  metadata: [string, string][]
}

export interface ResourceAlternative {
  id: string
  available_s: number | null
  fuel_percent: number
  driver_eligible: boolean
  assessment: string
  feasible: boolean
}

export interface ResourcePlan {
  can_refuel: boolean
  cargo_id: string | null
  recommended_id: string | null
  refuel_end_s: number
  reason: string
  alternatives: ResourceAlternative[]
}

export interface ResourceData {
  revision: number
  time_s: number
  fuel_required: number
  fuel_target: number

  metrics: Record<ResourceKind, {
    ready: number
    total: number
    note: string
  }>

  rows: ResourceRow[]
  plans: Record<string, ResourcePlan>
}
