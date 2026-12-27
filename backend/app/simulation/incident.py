from app.models.domain import (
    Vessel, Container, VesselStatus, ResourceStatus,
    CargoType, TransportMode, Disruption,
)
from app.simulation.engine import TerminalSimulation
from app.optimization.recovery import build_candidates, TRANSFER_S


def create_incident_simulation():
    sim = TerminalSimulation()
    state = sim.state

    state.scenario_id = "incident-demo"
    state.recovery_enabled = False

    # Two vessels waiting for a berth.
    for vessel in state.vessels[-2:]:
        vessel.arrival_time_s = 0
        vessel.status = VesselStatus.WAITING

    # Cargo remaining from the previous shift.
    previous = Vessel(
        id="V-PREVIOUS",
        name="MV Previous Shift",
        arrival_time_s=0,
        length_m=180,
        draft_m=9,
        status=VesselStatus.DEPARTED,
    )

    state.vessels.append(previous)

    # Command centre yard capacities
    capacities = {
        "Y-A": 25,
        "Y-B": 19,
        "Y-R": 20,
        "Y-RL": 19,
    }

    for yard in state.yards:
        if yard.id in capacities:
            yard.capacity_teu = capacities[yard.id]

    initial_utilization = {
        "Y-A": 0.48,
        "Y-B": 0.63,
        "Y-R": 0.35,
        "Y-RL": 0.84,
    }

    for yard in state.yards:
        quantity = round(
            yard.capacity_teu *
            initial_utilization.get(yard.id, 0)
        )

        for index in range(quantity):
            state.containers.append(
                Container(
                    id=f"PRE-{yard.id}-{index:03d}",
                    vessel_id=previous.id,
                    cargo_type=(
                        CargoType.REEFER
                        if yard.supports_reefer
                        else CargoType.DRY
                    ),
                    transport_mode=(
                        TransportMode.RAIL
                        if yard.id == "Y-RL"
                        else TransportMode.ROAD
                    ),
                    customs_cleared=True,
                    temperature_c=(
                        3.5 if yard.supports_reefer else None
                    ),
                    location_type="yard",
                    location_id=yard.id,
                )
            )

    crane = next(c for c in state.cranes if c.berth_id == "B2")

    state.disruptions.append(
        Disruption(
            id="DIS-0001",
            resource_id=crane.id,
            start_time_s=0,
            end_time_s=600,
            status="active",
            previous_status=crane.status,
        )
    )

    crane.status = ResourceStatus.OUT_OF_SERVICE

    sim.emit(
        "disruption_started",
        crane.id,
        f"{crane.id} stopped at berth B2",
    )

    state.revision += 1

    # Command Centre starts at 08:15:02.
    state.time_s = 902

    arrival_schedule = {
        "MV Eastern Star": 1020,
        "MV Konkan": 1320,
        "MV Ocean Relay": 1920,
    }

    for vessel in state.vessels:
        if vessel.name in arrival_schedule:
            vessel.arrival_time_s = arrival_schedule[vessel.name]
        elif vessel.status == VesselStatus.UNLOADING:
            vessel.arrival_time_s = 720
        elif vessel.status == VesselStatus.WAITING:
            vessel.arrival_time_s = 840

    # Preserve future train departures.
    for train in state.trains:
        train.departure_time_s += state.time_s

    # C2 failure began at 08:12, with eight minutes remaining.
    for disruption in state.disruptions:
        disruption.start_time_s = 720
        disruption.end_time_s = state.time_s + 480

    for event in state.events:
        if event.event_type == "disruption_started":
            event.time_s = 720

    for vessel in state.vessels:
        if (
            vessel.status == VesselStatus.UNLOADING
            and vessel.assigned_berth_id
        ):
            sim.emit(
                "berth_allocated",
                vessel.id,
                f"{vessel.name} allocated to {vessel.assigned_berth_id}",
            )

            state.events[-1].time_s = vessel.arrival_time_s

    reefer = next(
        (
            cargo for cargo in state.containers
            if cargo.cargo_type == CargoType.REEFER
            and cargo.location_type == "yard"
        ),
        None,
    )

    if reefer:
        reefer.temperature_c = 5.8

        sim.emit(
            "cargo_temperature_alert",
            reefer.id,
            "Temperature alert: 5.8°C exceeds 4°C limit",
        )

    customs_hold = next(
        (
            cargo for cargo in state.containers
            if cargo.cargo_type == CargoType.DRY
            and cargo.location_type == "yard"
        ),
        None,
    )

    if customs_hold:
        customs_hold.customs_cleared = False

        sim.emit(
            "cargo_customs_hold",
            customs_hold.id,
            "Customs clearance pending",
        )

    state.events.sort(key=lambda event: event.time_s)

    # Resources preventive fuel scenario
    for truck in state.trucks:
        if truck.id == "T-23":
            truck.fuel_percent = 32
        elif truck.id == "T-26":
            truck.fuel_percent = 82

    # Synchronize the SimPy clock with the initialized terminal state.
    initialized = TerminalSimulation(initial_state=sim.snapshot())

    konkan = next(
        (
            vessel for vessel in initialized.state.vessels
            if vessel.name == "MV Konkan"
            and vessel.status in (
                VesselStatus.APPROACHING,
                VesselStatus.WAITING,
            )
        ),
        None,
    )

    berth_b2 = next(
        (
            berth for berth in initialized.state.berths
            if berth.id == "B2"
        ),
        None,
    )

    if (
        konkan
        and berth_b2
        and konkan.length_m <= berth_b2.max_length_m
        and konkan.draft_m <= berth_b2.max_draft_m
    ):
        initialized.planned_berths[konkan.id] = "B2"

    return initialized


def recovery_options(state):
    options = []

    for vessel, berth, crane, saving in build_candidates(state):
        source = next(
            c for c in state.cranes
            if c.berth_id == vessel.assigned_berth_id
        )

        failure = next(
            d for d in state.disruptions
            if d.resource_id == source.id and d.status == "active"
        )

        options.append({
            "vessel_id": vessel.id,
            "vessel_name": vessel.name,
            "source_berth": vessel.assigned_berth_id,
            "target_berth": berth.id,
            "crane_id": crane.id,
            "repair_wait_s": max(
                0, failure.end_time_s - state.time_s
            ),
            "transfer_s": TRANSFER_S,
            "estimated_saving_s": saving,
        })

    return sorted(
        options,
        key=lambda item: item["estimated_saving_s"],
        reverse=True,
    )
