export interface ScheduleSlot {
  vessel_id: string
  vessel_name: string
  berth_id: string
  start_s: number
  end_s: number
  fixed: boolean
}

export interface PlannerJob {
  berth_id: string
  start_s: number
  end_s: number | null
}

export interface PlannerResources {
  truck_id: string | null
  fuel_percent: number | null
  driver_name: string | null
  yard_name: string | null
  yard_free_teu: number | null
  outbound_s: number | null
  outbound_mode: string | null
}

export interface PlannerAlternative {
  berth_id: string
  crane_id: string | null
  start_s: number | null
  end_s: number | null
  wait_s: number | null
  route: string
  assessment: string
  can_approve: boolean
  active_preserved: boolean
  active_jobs_moved: number
  slots: ScheduleSlot[]
  resources: PlannerResources | null
}

export interface PlannerData {
  revision: number
  time_s: number
  horizon_s: number

  berths: {
    id: string
    crane_id: string | null
  }[]

  vessels: {
    id: string
    name: string
    arrival_time_s: number
  }[]

  selected: {
    id: string
    name: string
    arrival_time_s: number
    moves: number
    route: string
    current: PlannerJob | null
    approved_berth: string | null
  } | null

  outages: {
    crane_id: string
    berth_id: string
    start_s: number
    end_s: number
    status: string
  }[]

  current_slots: ScheduleSlot[]
  current_active_jobs_moved: number
  alternatives: PlannerAlternative[]
  recommended_berth: string | null
}
