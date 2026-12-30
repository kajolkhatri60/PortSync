<!-- PORTSYNC_HEADER_START -->

<p align="center">
  <a href="https://port-sync-black.vercel.app/">
    <img src="docs/assets/portsync-banner.svg"
         alt="PortSync — Maritime Operations Simulation"
         width="100%" />
  </a>
</p>

<p align="center">
  <strong>
    <a href="https://port-sync-black.vercel.app/">Open the live app</a>
  </strong>
  &nbsp;·&nbsp;
  <a href="#animated-demo">Watch the demo</a>
  &nbsp;·&nbsp;
  <a href="#features">Product walkthrough</a>
  &nbsp;·&nbsp;
  <a href="#system-architecture">System architecture</a>
  &nbsp;·&nbsp;
  <a href="https://portsync-backend-ssor.onrender.com/docs">API documentation</a>
</p>

> PortSync is a maritime terminal simulation and
> decision-support platform that detects operational
> disruptions, evaluates feasible recovery plans,
> and measures their impact before changes are approved.
>
> The prototype uses synthetic operational data
> and a functioning simulation backend.

<p align="center">
  <img src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/Three.js-303030?style=flat-square&logo=threedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/SimPy-3F626E?style=flat-square" />
  <img src="https://img.shields.io/badge/OR--Tools-3F626E?style=flat-square" />
  <img src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" />
  <img src="https://img.shields.io/badge/Render-20232A?style=flat-square&logo=render&logoColor=white" />
</p>

<!-- PORTSYNC_HEADER_END -->

<details>
<summary><strong>Contents</strong></summary>

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [Core Capabilities](#core-capabilities)
- [Application Preview](#application-preview)
- [Application Modules](#application-modules)
- [System Architecture](#system-architecture)
- [Simulation Engine](#simulation-engine)
- [Optimization Engine](#optimization-engine)
- [Disruption and Recovery](#disruption-and-recovery)
- [Data Architecture](#data-architecture)
- [Performance Evaluation](#performance-evaluation)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [API Reference](#api-reference)
- [Getting Started](#getting-started)
- [Demonstration Workflow](#demonstration-workflow)
- [Testing and Validation](#testing-and-validation)
- [Engineering Decisions](#engineering-decisions)
- [Current Limitations](#current-limitations)
- [Future Roadmap](#future-roadmap)

---

</details>

## Animated demo

<p align="center">
  <a href="https://port-sync-black.vercel.app/digital-twin">
    <img src="docs/screenshots/demo.gif"
         alt="PortSync animated terminal digital twin"
         width="100%" />
  </a>
</p>

Explore the interactive 3D model, moving vessels,
cargo handling and operational disruptions in the
[working Digital Twin](https://port-sync-black.vercel.app/digital-twin).

> The backend may take a moment to wake up
> after inactivity.

## Overview

Modern port terminals operate through a tightly interconnected network of vessels, berths, cranes, storage yards, prime movers, drivers and inland transport services.

A failure in one resource can propagate across multiple operations. A crane breakdown can delay vessel unloading, increase berth occupancy, affect incoming vessels and disrupt downstream cargo dispatch schedules.

PortSync provides a controlled operational environment in which these dependencies can be visualized, simulated and evaluated.

The platform is designed around three objectives:

1. **Understand** — provide visibility into terminal operations and resource dependencies.
2. **Recover** — identify feasible operational adjustments when disruptions occur.
3. **Evaluate** — quantify the difference between normal operations and recovery-enabled operations.

> PortSync is a simulation-based decision-support prototype. Its results are calculated from modeled operational inputs and constraints, rather than a connected real-world port telemetry feed.

## Problem Statement

Port terminal operations involve multiple competing objectives:

- Minimizing vessel waiting and turnaround time.
- Maintaining efficient berth and crane utilization.
- Preventing storage-yard congestion.
- Coordinating road and rail cargo dispatch.
- Ensuring equipment and driver availability.
- Recovering from unexpected operational disruptions.

Conventional monitoring dashboards can display resource status, but visualization alone does not determine how alternative operational decisions affect the wider terminal.

PortSync addresses this gap by connecting visualization with an executable simulation model and constraint-aware recovery mechanisms.

## Core Capabilities

| Capability | Description |
| --- | --- |
| Operational awareness | Consolidated terminal state and disruption monitoring |
| Interactive digital twin | 2D and 3D visualization of terminal assets |
| Discrete-event simulation | Time-based progression of terminal operations |
| Constraint-aware allocation | Feasibility checks for berth, crane, equipment and cargo assignments |
| Disruption modeling | Crane outages, truck failures, rail delays and yard restrictions |
| Recovery optimization | Alternative operational assignments and eligible dispatch diversion |
| Scenario experimentation | Isolated baseline and recovery-enabled comparisons |
| Decision support | Operator review and approval of feasible operational interventions |
| Performance analytics | Calculated waiting time, dispatch throughput and operational constraints |

---

## Application Preview

| Command Centre | Digital Twin |
| :---: | :---: |
| ![Command Centre](docs/screenshots/command-centre.png) | ![Digital Twin](docs/screenshots/digital-twin.png) |

| Operations Planner | Cargo & Dispatch |
| :---: | :---: |
| ![Operations Planner](docs/screenshots/operations-planner.png) | ![Cargo & Dispatch](docs/screenshots/cargo-dispatch.png) |

| Resources | Simulation & Recovery |
| :---: | :---: |
| ![Resources](docs/screenshots/resources.png) | ![Simulation & Recovery](docs/screenshots/simulation-recovery.png) |

| Analytics & Performance |
| :---: |
| ![Analytics & Performance](docs/screenshots/analytics.png) |

---

## Application Modules

PortSync consists of seven functional workspaces.

### 1. Command Centre

Provides a consolidated assessment of the terminal's operational status.

- Vessel arrival and berth occupancy.
- Terminal throughput and cargo dispatch.
- Operational disruption visibility.
- Recovery recommendations and affected resources.
- Upcoming vessel arrivals.
- Simulation playback controls.

### 2. Digital Twin

An interactive representation of terminal operations.

- Switching between 2D and 3D terminal views.
- Animated vessel and equipment visualization.
- Asset-level inspection and operational details.
- Disruption-aware resource coloring.
- Historical state replay and timeline navigation.
- Simulation playback, pause and speed controls.

The digital twin visualizes simulation state rather than independently inventing operational behavior.

### 3. Operations Planner

A constraint-aware berth and equipment planning workspace.

- Berth schedules and vessel assignments.
- Current versus proposed allocation plans.
- Alternative berth recommendations.
- Vessel compatibility and resource availability checks.
- Estimated waiting and departure times.
- Review and approval of feasible allocation changes.

### 4. Cargo & Dispatch

A container-level operational worklist.

- Container traceability across terminal locations.
- Road and rail transport classification.
- Customs and cargo readiness checks.
- Reefer temperature monitoring.
- Dispatch eligibility and operational exceptions.
- Container release and inspection workflows.
- Container event history.

Requesting release or inspection does not automatically bypass dispatch safety constraints.

### 5. Resources

A fleet and equipment readiness workspace.

- Crane serviceability.
- Truck availability and fuel levels.
- Driver eligibility and shift coverage.
- Yard occupancy and capacity warnings.
- Historical fuel observations.
- Feasible replacement truck evaluation.
- Operator-approved swap and refueling interventions.

Active cargo assignments are preserved during preventive resource intervention.

### 6. Simulation & Recovery

An isolated operational experimentation environment.

- Configurable disruption scenarios.
- Disruption duration configuration.
- Synchronized baseline and recovery-enabled replay.
- Healthy reference scenario.
- Berth reassignment and eligible road diversion.
- Projected performance comparisons.
- Recovery action review.

The sandbox does not modify live terminal assignments.

### 7. Analytics & Performance

A quantitative evaluation of recovery policies.

- Vessel waiting time comparison.
- Cargo dispatch throughput at 15, 30, 45 and 60 minutes.
- Mean completed-vessel berth service time.
- Vessel-specific waiting and service duration.
- Rail delivery deadline misses.
- Peak yard occupancy.
- Recovery-related operational trade-offs.

Analytics values are calculated from backend simulation results.

---

## System Architecture

PortSync separates presentation, application state, API communication, simulation and optimization into distinct layers.

```mermaid
flowchart TB
    User["Terminal Operator"]

    subgraph Frontend["Presentation Layer"]
        UI["React + TypeScript"]
        Pages["Seven Operational Workspaces"]
        Twin["2D / 3D Digital Twin"]
        Charts["Operational Analytics"]
        Store["Zustand State Store"]

        UI --> Pages
        Pages --> Twin
        Pages --> Charts
        Pages <--> Store
    end

    subgraph API["Application Layer"]
        FastAPI["FastAPI REST API"]
        Sessions["Simulation Session Management"]
        Validation["Request and State Validation"]

        FastAPI --> Sessions
        FastAPI --> Validation
    end

    subgraph Simulation["Simulation and Decision Layer"]
        SimPy["Discrete-Event Simulation"]
        Domain["Terminal Domain Model"]
        Dispatch["Cargo Dispatch"]
        Disruptions["Disruption Manager"]
        Planner["Operations Planner"]
        Optimizer["OR-Tools Recovery Optimizer"]
        Sandbox["Isolated Scenario Sandbox"]
        Metrics["Analytics Aggregation"]

        SimPy <--> Domain
        SimPy --> Dispatch
        SimPy --> Disruptions
        SimPy --> Optimizer
        Planner --> SimPy
        Sandbox --> SimPy
        Domain --> Metrics
    end

    User --> UI
    Store <-->|"REST / JSON"| FastAPI
    Sessions <--> SimPy
    FastAPI --> Planner
    FastAPI --> Sandbox
    FastAPI --> Metrics
```

### Architectural Layers

| Layer | Responsibilities |
| --- | --- |
| Presentation | User interaction, terminal visualization and analytics |
| Client state | Current terminal snapshot, playback state and recorded history |
| API | Request handling, validation and operation orchestration |
| Session management | Isolation of operational simulations between browser sessions |
| Simulation | Time progression and resource-state transitions |
| Optimization | Feasible recovery and allocation decisions |
| Analytics | Operational measurement and scenario comparison |

### Simulation Data Flow

```mermaid
sequenceDiagram
    participant U as Operator
    participant F as React Frontend
    participant A as FastAPI
    participant S as SimPy Engine
    participant O as Recovery Optimizer

    U->>F: Start or advance simulation
    F->>A: Advance simulation request
    A->>S: Advance session simulation

    S->>S: Process arrivals and disruptions
    S->>S: Update unloading and resource states

    opt Recovery policy enabled
        S->>O: Evaluate recovery candidates
        O-->>S: Feasible selected assignments
    end

    S->>S: Process berth allocation and cargo dispatch
    S-->>A: Updated terminal snapshot
    A-->>F: State and calculated metrics
    F-->>U: Updated maps, resources and KPIs
```

The frontend displays the resulting operational state. Scheduling and optimization decisions are handled by the backend.

---

## Simulation Engine

PortSync uses SimPy to model the progression of maritime terminal operations.

Simulation time is independent of real-world wall-clock time, allowing operators to pause, resume, accelerate and replay operational events.

### Operational Lifecycle

```mermaid
flowchart LR
    A["Vessel approaching"] --> B["Vessel waiting"]
    B --> C["Compatible berth allocated"]
    C --> D["Crane unloading"]
    D --> E["Cargo transferred to yard"]
    D --> F["Vessel departure"]
    E --> G{"Dispatch eligible?"}
    G -->|No| H["Operational hold"]
    H --> G
    G -->|Yes| I{"Transport mode"}
    I -->|Road| J["Truck dispatch"]
    I -->|Rail| K["Train dispatch"]
    J --> L["Delivery completed"]
    K --> L
```

### Simulation Responsibilities

The engine models:

- Scheduled vessel arrivals.
- Offshore waiting queues.
- Berth and crane allocation.
- Container unloading.
- Storage-yard occupancy.
- Road and rail dispatch.
- Equipment availability.
- Driver shift progression.
- Fuel consumption and refueling.
- Disruption activation and resolution.
- Recovery-related operational changes.

The current model advances terminal operations in 30-second simulated intervals.

### Simulation Modes

| Mode | Purpose |
| --- | --- |
| Operational session | Interactive terminal operations and operator interventions |
| Historical replay | Inspect recorded terminal state |
| Healthy reference | Evaluate operations without selected disruptions |
| Disrupted baseline | Evaluate disruptions under the original operational policy |
| Recovery-enabled sandbox | Evaluate recovery and optimization under equivalent conditions |

---

## Optimization Engine

PortSync combines operational feasibility checks, counterfactual simulation and Google OR-Tools CP-SAT optimization.

The objective is to improve operational decisions without permitting incompatible or unavailable resource assignments.

### Optimization Pipeline

```mermaid
flowchart LR
    A["Detect disruption"] --> B["Identify affected operations"]
    B --> C["Generate candidate assignments"]
    C --> D["Check constraints"]
    D --> E["Evaluate feasible alternatives"]
    E --> F["Optimize recovery selection"]
    F --> G["Review or execute policy"]
    G --> H["Update simulated operations"]
    H --> I["Measure impact"]
```

### Hard Operational Constraints

| Resource | Constraints considered |
| --- | --- |
| Berths | Maximum vessel length, maximum draft and availability |
| Cranes | Berth compatibility, equipment availability and operating state |
| Trucks | Fuel reserve, assignment state and operational readiness |
| Drivers | Qualification, availability and remaining shift duration |
| Storage yards | Capacity, cargo compatibility and operational restrictions |
| Containers | Customs clearance, location and applicable cargo holds |
| Rail services | Scheduled departure and transport capacity |

### Berth Recovery Optimization

The recovery optimizer generates candidate vessel-to-berth assignments and filters incompatible alternatives.

For feasible candidates, the CP-SAT model can select recovery assignments according to their estimated benefit and vessel priority.

An illustrative representation of the recovery objective is:

```text
Maximize:

    Σ (assignment selected × estimated time saved × vessel priority)
```

Subject to constraints such as:

```text
Each affected vessel receives at most one recovery assignment.
Each available replacement berth is assigned at most once.
Incompatible and unavailable resource assignments are excluded.
```

This formulation represents the modeled recovery-selection objective. The complete terminal scheduling problem is not claimed to be globally optimized.

### Counterfactual Planning

The operations planner can evaluate alternative assignments through isolated simulation copies.

This allows proposed plans to be assessed without directly modifying the current terminal state.

### Road Diversion

Under supported recovery policies, eligible rail cargo can be diverted to road transport when feasible.

Diversion respects modeled cargo compatibility, truck readiness, driver qualifications and fuel constraints.

The trade-off is represented through illustrative model cost units, not actual transportation prices.

---

## Disruption and Recovery

PortSync models operational failures as events that affect shared terminal resources.

| Disruption | Operational impact | Recovery consideration |
| --- | --- | --- |
| Crane outage | Interrupted vessel unloading | Compatible berth reassignment |
| Truck outage | Reduced road dispatch capacity | Available vehicle and driver alternatives |
| Rail delay | Delayed cargo movement | Eligible road diversion |
| Yard congestion | Reduced storage availability | Compatible storage and dispatch alternatives |
| Priority vessel | Changed arrival or allocation demand | Revised constraint-aware planning |

### Disruption Propagation

```mermaid
flowchart TD
    A["Crane outage"] --> B["Unloading interrupted"]
    B --> C["Vessel occupies berth longer"]
    C --> D["Incoming vessel waiting"]
    B --> E["Cargo transfer delayed"]
    E --> F["Dispatch deadline risk"]

    D --> G["Evaluate recovery alternatives"]
    F --> G

    G --> H["Compatible berth reassignment"]
    G --> I["Eligible dispatch diversion"]
    H --> J["Measure recovered operations"]
    I --> J
```

### Isolated Scenario Comparison

Recovery experiments use equivalent starting manifests and disruption configurations.

```mermaid
flowchart TB
    A["Shared initial terminal manifest"]

    A --> B["Healthy reference"]
    A --> C["Disrupted baseline"]
    A --> D["Recovery-enabled scenario"]

    B --> E["Execute simulation"]
    C --> F["Execute without recovery policy"]
    D --> G["Execute with recovery policy"]

    E --> H["Compare measured outcomes"]
    F --> H
    G --> H

    H --> I["Analytics and performance report"]
```

This enables meaningful comparison under the modeled assumptions without relying on manually entered improvement statistics.

---

## Data Architecture

The backend uses structured domain models to represent terminal entities and their relationships.

### Core Entities

| Entity | Represents |
| --- | --- |
| Vessel | Arrival schedule, physical requirements, priority and operational state |
| Berth | Vessel compatibility and occupancy |
| Crane | Unloading capability, assigned berth and equipment status |
| Container | Cargo type, transport mode, location and dispatch state |
| Yard | Storage capacity and cargo compatibility |
| Truck | Fuel, assigned driver, cargo and operational status |
| Driver | Qualification, availability and remaining shift |
| Train | Departure schedule, cargo capacity and movement status |
| Disruption | Affected resource, timing and failure state |
| Simulation Event | Recorded operational state transition |
| Terminal State | Aggregated simulation snapshot |

### Entity Relationships

```mermaid
erDiagram
    VESSEL o|--o{ CONTAINER : carries
    VESSEL o|--o| BERTH : occupies
    BERTH ||--o{ CRANE : accommodates
    DRIVER o|--o| TRUCK : operates
    YARD o|--o{ CONTAINER : stores
    TRUCK o|--o| CONTAINER : transports
    TRAIN o|--o{ CONTAINER : carries
    TERMINAL_STATE ||--o{ VESSEL : contains
    TERMINAL_STATE ||--o{ DISRUPTION : tracks
    TERMINAL_STATE ||--o{ SIMULATION_EVENT : records
```

This is a conceptual domain relationship diagram, not a relational database schema.

### State Management

- Backend simulation state is the source of truth for operational behavior.
- Pydantic provides structured data models and validation.
- The frontend uses Zustand for operational state and recorded snapshots.
- Browser session identifiers isolate operational simulation sessions.
- Counterfactual experiments operate on separate simulation instances.
- The current implementation maintains operational state in memory.

---

## Performance Evaluation

PortSync evaluates modeled recovery performance using calculated simulation outcomes.

| Metric | Calculation |
| --- | --- |
| Vessel waiting time | Accumulated offshore waiting across vessels |
| Waiting time avoided | Baseline waiting minus recovery-enabled waiting |
| Dispatch throughput | Containers completing delivery within a time interval |
| Additional dispatches | Recovery throughput minus baseline throughput |
| Berth service time | Time from first berth assignment to departure |
| Rail deadline misses | Original modeled delivery deadlines not met |
| Peak yard occupancy | Maximum observed storage utilization |
| Recovery diversions | Number of eligible containers actually diverted |
| Model cost | Illustrative cost associated with road diversion |

The evaluation compares outcomes over a common 60-minute experimental horizon.

Performance depends on the scenario, vessel manifest, resource availability, disruption duration and recovery policy. A recovery policy is not assumed to improve every metric in every scenario.

---

## Technology Stack

### Frontend

| Technology | Purpose |
| --- | --- |
| React | Component-based application development |
| TypeScript | Typed frontend models and application logic |
| Vite | Development server and production build |
| Tailwind CSS | Styling utilities |
| Framer Motion | Interface and operational animation |
| Three.js | Interactive 3D terminal scene |
| Zustand | Client-side state management |
| React Router | Application navigation |
| Lucide | Interface icons |
| SVG | Custom operational charts and schematics |

### Backend

| Technology | Purpose |
| --- | --- |
| Python 3.12 | Backend implementation |
| FastAPI | REST API and application endpoints |
| Pydantic | Domain models and request validation |
| SimPy | Discrete-event simulation |
| Google OR-Tools | Constraint programming and recovery assignment |
| Uvicorn | ASGI application server |
| Pytest | Backend automated testing |

---

## Repository Structure

```text
PortSync/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   └── simulation.py
│   │   ├── core/
│   │   │   └── __init__.py
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── domain.py
│   │   ├── optimization/
│   │   │   ├── __init__.py
│   │   │   └── recovery.py
│   │   ├── realtime/
│   │   │   └── __init__.py
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── analytics.py
│   │   │   ├── cargo.py
│   │   │   ├── cargo_worklist.py
│   │   │   ├── comparison.py
│   │   │   ├── planner.py
│   │   │   ├── recovery_sandbox.py
│   │   │   └── resource_readiness.py
│   │   ├── simulation/
│   │   │   ├── __init__.py
│   │   │   ├── digital_twin_replay.py
│   │   │   ├── dispatch.py
│   │   │   ├── disruptions.py
│   │   │   ├── engine.py
│   │   │   ├── incident.py
│   │   │   ├── seed.py
│   │   │   └── shift_flow.py
│   │   ├── __init__.py
│   │   └── main.py
│   ├── data/
│   │   └── .gitkeep
│   ├── tests/
│   │   ├── .gitkeep
│   │   └── test_simulation.py
│   └── requirements.txt
├── docs/
│   ├── screenshots/
│   │   ├── analytics.png
│   │   ├── cargo-dispatch.png
│   │   ├── command-centre.png
│   │   ├── digital-twin.png
│   │   ├── operations-planner.png
│   │   ├── resources.png
│   │   └── simulation-recovery.png
│   ├── .gitkeep
│   └── openapi.json
├── frontend/
│   ├── public/
│   │   ├── favicon.svg
│   │   └── icons.svg
│   ├── src/
│   │   ├── app/
│   │   │   ├── .gitkeep
│   │   │   └── simulationTime.ts
│   │   ├── assets/
│   │   │   ├── hero.png
│   │   │   ├── react.svg
│   │   │   └── vite.svg
│   │   ├── components/
│   │   │   └── .gitkeep
│   │   ├── features/
│   │   │   ├── analytics/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── Analytics.css
│   │   │   │   ├── Analytics.tsx
│   │   │   │   ├── AnalyticsCharts.tsx
│   │   │   │   └── utils.ts
│   │   │   ├── cargo-dispatch/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── CargoDispatch.css
│   │   │   │   ├── CargoDispatch.tsx
│   │   │   │   └── types.ts
│   │   │   ├── command-center/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── CommandCentre.css
│   │   │   │   ├── CommandCentre.tsx
│   │   │   │   ├── selectors.ts
│   │   │   │   └── TerminalOverview.tsx
│   │   │   ├── digital-twin/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── DigitalTwin.css
│   │   │   │   ├── DigitalTwin.tsx
│   │   │   │   ├── terminalScene.ts
│   │   │   │   └── TerminalViewport.tsx
│   │   │   ├── operations-planner/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── OperationsPlanner.css
│   │   │   │   ├── OperationsPlanner.tsx
│   │   │   │   └── types.ts
│   │   │   ├── resources/
│   │   │   │   ├── .gitkeep
│   │   │   │   ├── Resources.css
│   │   │   │   ├── Resources.tsx
│   │   │   │   └── types.ts
│   │   │   └── simulation-recovery/
│   │   │       ├── .gitkeep
│   │   │       ├── RecoveryMap.tsx
│   │   │       ├── scenarioStorage.ts
│   │   │       ├── SimulationRecovery.css
│   │   │       ├── SimulationRecovery.tsx
│   │   │       └── types.ts
│   │   ├── hooks/
│   │   │   └── .gitkeep
│   │   ├── layouts/
│   │   │   ├── .gitkeep
│   │   │   └── AppLayout.tsx
│   │   ├── services/
│   │   │   ├── .gitkeep
│   │   │   └── api.ts
│   │   ├── store/
│   │   │   ├── .gitkeep
│   │   │   └── simulationStore.ts
│   │   ├── types/
│   │   │   ├── .gitkeep
│   │   │   └── api.generated.ts
│   │   ├── App.css
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── .gitignore
│   ├── eslint.config.js
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   ├── README.md
│   ├── tsconfig.app.json
│   ├── tsconfig.json
│   ├── tsconfig.node.json
│   └── vite.config.ts
├── .gitignore
└── README.md
```

The frontend follows a feature-based architecture, with operational modules separated by responsibility. Shared API communication and simulation state are centralized.

The backend separates domain definitions, simulation mechanics, application services and optimization logic.

---

## API Reference

The backend exposes REST endpoints under `/api/simulation`.

### Operational State

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Service health |
| GET | `/api/simulation/state` | Current terminal snapshot |
| GET | `/api/simulation/dashboard` | Terminal state and dashboard metrics |
| GET | `/api/simulation/metrics` | Operational performance metrics |
| POST | `/api/simulation/advance` | Advance simulation time |
| POST | `/api/simulation/reset` | Reset session simulation |
| POST | `/api/simulation/incident-demo` | Initialize incident demonstration |
| POST | `/api/simulation/disruptions` | Schedule operational disruption |

### Planning and Recovery

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/simulation/planner` | Retrieve operational planning alternatives |
| POST | `/api/simulation/planner/approve` | Approve a feasible berth plan |
| POST | `/api/simulation/recovery/approve` | Approve operational recovery |
| POST | `/api/simulation/compare` | Compare configured scenarios |
| POST | `/api/simulation/recovery-sandbox` | Execute isolated recovery experiments |

### Cargo and Resource Management

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/simulation/cargo-worklist` | Retrieve container-level operational records |
| POST | `/api/simulation/cargo-worklist/release` | Request eligible cargo release |
| POST | `/api/simulation/cargo-worklist/inspection` | Record inspection request |
| GET | `/api/simulation/resource-readiness` | Evaluate resource availability and readiness |
| POST | `/api/simulation/resource-readiness/intervene` | Execute feasible resource intervention |

Interactive API documentation is available when the backend is running:

- Swagger UI: http://127.0.0.1:8000/docs
- OpenAPI schema: http://127.0.0.1:8000/openapi.json

The generated OpenAPI schema is the authoritative reference for request and response contracts.

### Example: Run a Recovery Experiment

```bash
curl -X POST http://127.0.0.1:8000/api/simulation/recovery-sandbox \
  -H "Content-Type: application/json" \
  -d '{
    "selected": ["crane", "rail"],
    "durations": {
      "crane": 18,
      "rail": 20
    },
    "policy": "reassign_reroute"
  }'
```

The response contains baseline and optimized simulation frames, performance metrics, recovery actions and analytical measurements.

### Session Isolation

Operational API requests use an `X-Simulation-Session` identifier to maintain separate simulation states.

The session identifier provides simulation isolation, not user authentication.

---

## Getting Started

### Prerequisites

- Python 3.12
- Node.js compatible with the project's frontend dependencies
- npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/kajolkhatri60/PortSync.git

cd PortSync
```

### 2. Set Up the Backend

```bash
cd backend

python3.12 -m venv .venv

source .venv/bin/activate

python -m pip install -r requirements.txt
```

Start the development server:

```bash
python -m uvicorn app.main:app --reload
```

The backend runs by default at:

```text
http://127.0.0.1:8000
```

### 3. Set Up the Frontend

Open another terminal window:

```bash
cd PortSync/frontend

npm ci

npm run dev
```

Open the application:

```text
http://localhost:5173
```

The frontend development proxy forwards API requests to the local FastAPI server.

### Application Routes

| Route | Workspace |
| --- | --- |
| `/` | Command Centre |
| `/digital-twin` | Digital Twin |
| `/planner` | Operations Planner |
| `/cargo` | Cargo & Dispatch |
| `/resources` | Resources |
| `/recovery` | Simulation & Recovery |
| `/analytics` | Analytics & Performance |

---

## Demonstration Workflow

A recommended demonstration sequence is:

1. Open Command Centre and inspect the current terminal state.
2. Navigate to the Digital Twin to observe vessel and equipment operations.
3. Examine a crane disruption and its effect on berth availability.
4. Use Operations Planner to evaluate a feasible alternate allocation.
5. Inspect cargo readiness, fuel constraints and available equipment.
6. Run a combined disruption experiment in Simulation & Recovery.
7. Compare synchronized baseline and recovery-enabled operation.
8. Open Analytics & Performance to evaluate measured outcomes.

This demonstrates the complete relationship between operational visibility, constraint checking, recovery decisions and measurable results.

---

## Testing and Validation

### Frontend Production Build

```bash
cd frontend

npm run build
```

### Frontend Static Analysis

```bash
npm run lint
```

### Backend Syntax Validation

```bash
cd backend

.venv/bin/python -m compileall -q app
```

### Backend Tests

```bash
.venv/bin/python -m pytest -v
```

The project's smoke-test coverage is intended to verify:

- Terminal initialization.
- Simulation time progression.
- Synchronized scenario comparison.
- Container throughput consistency.
- Analytics data consistency.

Additional unit, integration and end-to-end testing is required before operational deployment.

---

## Engineering Decisions

### Backend-Driven Simulation

Operational values are derived from the simulation model rather than maintained as separate static dashboard datasets.

### Separation of Visualization and Decision Logic

The frontend renders operational state, while resource allocation and feasibility decisions remain within backend services.

### Constraint-Aware Recovery

Recovery decisions must satisfy modeled operational constraints before being selected or applied.

### Human-in-the-Loop Intervention

Supported operational changes can be presented for operator review rather than silently modifying assignments through the interface.

### Session-Level Isolation

Separate browser sessions maintain independent operational simulation state.

### Controlled Counterfactual Experiments

Recovery experiments run independently of the operational session, enabling comparison without modifying live assignments.

### Transparent Evaluation

Performance improvements and remaining limitations are calculated from scenario outcomes. The platform does not guarantee that optimization improves every metric.

---

## Current Limitations

PortSync is a functional simulation and decision-support prototype.

Its current scope includes the following limitations:

- Terminal manifests and disruption scenarios use synthetic operational inputs.
- No connected AIS, terminal operating system or industrial telemetry feed.
- Simulation intervals and physical movement are simplified representations of actual port operations.
- Operational state is stored in memory and is not durably persisted across backend restarts.
- Session isolation does not provide production authentication or role-based access control.
- Recovery optimization is limited to the modeled objectives, resources and feasibility constraints.
- Illustrative recovery cost units do not represent verified financial costs.
- Historical replay depends on available recorded simulation snapshots.
- Production-scale load, security and operational validation remain necessary.

The prototype is intended for controlled experimentation and decision-support demonstrations, not autonomous control of real maritime infrastructure.

---

## Future Roadmap

- Persistent terminal state and historical scenario storage.
- Integration with authorized AIS and terminal operating system feeds.
- More detailed berth, crane and yard capacity models.
- Expanded handling of disruption uncertainty.
- Multi-terminal and multi-shift simulation.
- Additional transport scheduling constraints.
- Authentication, authorization and audit controls.
- Real-time event streaming.
- Expanded automated and end-to-end testing.
- Containerized deployment and operational observability.

---

## Project Summary

PortSync connects three capabilities within a single operational platform:

```text
Operational visibility → Feasible recovery decisions → Measured performance
```

The platform demonstrates how digital twins, discrete-event simulation and mathematical optimization can work together to support more informed maritime terminal operations.

