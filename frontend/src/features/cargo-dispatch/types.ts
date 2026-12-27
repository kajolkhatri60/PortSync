export interface CargoRow {
  id: string
  vessel_name: string
  cargo_type: string
  size_teu: number
  location: string
  mode: string
  cutoff_s: number | null
  status: string
  group: 'attention' | 'ready' | 'released' | 'pending'
  hold: string | null
  customs_cleared: boolean
  temperature_c: number | null
  inspection_requested: boolean
  release_eligible: boolean
  assigned_transport: string | null
  history: {
    id: string
    time_s: number
    message: string
    event_type: string
  }[]
}

export interface CargoWorklist {
  revision: number
  time_s: number
  rows: CargoRow[]
  rail: {
    id: string | null
    departure_s: number | null
    forecast_teu: number
    capacity_teu: number
  }
  road: {
    available_trucks: number
    total_trucks: number
    ready_cargo: number
    next_return_s: number | null
  }
}
