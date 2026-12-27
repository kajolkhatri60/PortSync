import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import CommandCentre from './features/command-center/CommandCentre'
import DigitalTwin from './features/digital-twin/DigitalTwin'
import OperationsPlanner from './features/operations-planner/OperationsPlanner'

import CargoDispatch from './features/cargo-dispatch/CargoDispatch'
import Resources from './features/resources/Resources'
import SimulationRecovery from './features/simulation-recovery/SimulationRecovery'
import Analytics from './features/analytics/Analytics'
import './App.css'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<CommandCentre />} />
          <Route path="digital-twin" element={<DigitalTwin />} />
          <Route path="planner" element={<OperationsPlanner />} />
          <Route path="cargo" element={<CargoDispatch />} />
          <Route path="resources" element={<Resources />} />
          <Route path="recovery" element={<SimulationRecovery />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
