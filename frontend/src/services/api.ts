import type { RecoveryConfig, SandboxResult } from '../features/simulation-recovery/types'
import type { ResourceData } from '../features/resources/types'
import type { CargoWorklist } from '../features/cargo-dispatch/types'
import type { PlannerData } from '../features/operations-planner/types'
import type { components } from '../types/api.generated'

export type TerminalState =
  components['schemas']['TerminalState']

export interface TerminalMetrics {
  time_s: number
  vessels_total: number
  vessels_departed: number
  vessels_waiting: number
  avg_berth_elapsed_s: number | null
  avg_waiting_s: number | null
  completed_within_7_min: number
  berths_total: number
  berths_occupied: number
  berths_reserved: number
  containers_total: number
  containers_dispatched: number
  containers_pending: number
  dispatched_teu: number
  road_dispatched: number
  rail_dispatched: number
  trucks_available: number
  active_disruptions: number
}

export interface RecoveryOption {
  vessel_id: string
  vessel_name: string
  source_berth: string
  target_berth: string
  crane_id: string
  repair_wait_s: number
  transfer_s: number
  estimated_saving_s: number
}

export interface DashboardData {
  recovery_options?: RecoveryOption[]
  state: TerminalState
  metrics: TerminalMetrics
}

const BASE_URL = '/api/simulation'

const SESSION_STORAGE_KEY = 'portsync-simulation-session'

function createSessionId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0'),
  ).join('')
}

function getSimulationSession(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_STORAGE_KEY)

    if (existing && /^[a-f0-9]{32}$/.test(existing)) {
      return existing
    }

    const session = createSessionId()

    sessionStorage.setItem(SESSION_STORAGE_KEY, session)

    return session
  } catch {
    return createSessionId()
  }
}

const SIMULATION_SESSION_ID = getSimulationSession()


async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Simulation-Session': SIMULATION_SESSION_ID,
      ...options?.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`Backend request failed: ${response.status}`)
  }

  return response.json() as Promise<T>
}

export const simulationApi = {

  recoverySandbox: (
    config: RecoveryConfig,
    signal?: AbortSignal,
  ) =>
    request<SandboxResult>('/recovery-sandbox', {
      method: 'POST',
      body: JSON.stringify(config),
      signal,
    }),



  resourceReadiness: (signal?: AbortSignal) =>
    request<ResourceData>('/resource-readiness', { signal }),

  interveneResource: (
    truckId: string,
    replacementId: string | null,
    revision: number,
  ) =>
    request<TerminalState>('/resource-readiness/intervene', {
      method: 'POST',
      body: JSON.stringify({
        truck_id: truckId,
        replacement_id: replacementId,
        expected_revision: revision,
      }),
    }),


  cargoWorklist: (signal?: AbortSignal) =>
    request<CargoWorklist>('/cargo-worklist', { signal }),

  releaseCargo: (containerIds: string[], revision: number) =>
    request<TerminalState>('/cargo-worklist/release', {
      method: 'POST',
      body: JSON.stringify({
        container_ids: containerIds,
        expected_revision: revision,
      }),
    }),

  requestInspection: (containerId: string) =>
    request<TerminalState>('/cargo-worklist/inspection', {
      method: 'POST',
      body: JSON.stringify({
        container_id: containerId,
      }),
    }),


  planner: (vesselId?: string, signal?: AbortSignal) =>
    request<PlannerData>(
      '/planner' + (
        vesselId
          ? '?vessel_id=' + encodeURIComponent(vesselId)
          : ''
      ),
      { signal },
    ),

  approvePlan: (
    vesselId: string,
    berthId: string,
    revision: number,
  ) =>
    request<TerminalState>('/planner/approve', {
      method: 'POST',
      body: JSON.stringify({
        vessel_id: vesselId,
        berth_id: berthId,
        expected_revision: revision,
      }),
    }),

  loadIncident: () =>
    request<TerminalState>('/incident-demo', {
      method: 'POST',
    }),

  approveRecovery: (revision: number) =>
    request<TerminalState>('/recovery/approve', {
      method: 'POST',
      body: JSON.stringify({ expected_revision: revision }),
    }),

  dashboard: () => request<DashboardData>('/dashboard'),

  advance: (seconds = 30) =>
    request<TerminalState>('/advance', {
      method: 'POST',
      body: JSON.stringify({ seconds }),
    }),

  reset: () =>
    request<TerminalState>('/reset', {
      method: 'POST',
    }),

  disrupt: (resourceId: string, duration = 120) =>
    request<TerminalState>('/disruptions', {
      method: 'POST',
      body: JSON.stringify({
        resource_id: resourceId,
        duration_s: duration,
      }),
    }),
}
