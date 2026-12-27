import { create } from 'zustand'
import { simulationApi, type DashboardData } from '../services/api'

interface SimulationStore {
  data: DashboardData | null
  history: DashboardData[]
  replayClock: number | null
  setReplayClock: (time: number | null) => void
  loading: boolean
  error: string | null
  playing: boolean
  speed: number
  setPlaying: (playing: boolean) => void
  setSpeed: (speed: number) => void
  loadIncident: () => Promise<boolean>
  approveRecovery: (revision: number) => Promise<boolean>
  refresh: () => Promise<boolean>
  advance: (seconds?: number) => Promise<boolean>
  reset: () => Promise<boolean>
  disrupt: (id: string, duration?: number) => Promise<boolean>
}

export const useSimulationStore = create<SimulationStore>((set, get) => {
  async function run(action?: () => Promise<unknown>) {
    if (get().loading) return false

    set({ loading: true, error: null })

    try {
      if (action) await action()

      const data = await simulationApi.dashboard()
      const previous = get().history
      const last = previous[previous.length - 1]

      const resetHistory = last && (
        last.state.scenario_id !== data.state.scenario_id ||
        last.metrics.time_s > data.metrics.time_s ||
        (last.state.revision ?? 0) > (data.state.revision ?? 0)
      )

      const history = resetHistory ? [] : [...previous]

      if (history.length && history[history.length - 1].metrics.time_s === data.metrics.time_s) {
        history[history.length - 1] = data
      } else {
        history.push(data)
      }

      set({ data, history: history.slice(-512) })
      return true
    } catch (error) {
      set({
        playing: true,
        error: error instanceof Error
          ? error.message
          : 'Unable to connect to backend',
      })

      return false
    } finally {
      set({ loading: false })
    }
  }

  return {
    data: null,
    history: [],
    replayClock: null,
    setReplayClock: replayClock => set({ replayClock }),
    loading: false,
    error: null,
    playing: true,
    speed: 10,

    setPlaying: playing => set({ playing }),
    setSpeed: speed => set({ speed }),

    refresh: () => run(),

    advance: (seconds = 30) =>
      run(() => simulationApi.advance(seconds)),

    reset: () => {
      set({ playing: false })
      return run(simulationApi.reset)
    },

    loadIncident: () => {
      set({ playing: false })
      return run(simulationApi.loadIncident)
    },

    approveRecovery: revision =>
      run(() => simulationApi.approveRecovery(revision)),

    disrupt: (id, duration = 120) =>
      run(() => simulationApi.disrupt(id, duration)),
  }
})
