from app.models.domain import (
    TerminalState,
    SimulationEvent,
    VesselStatus,
    ResourceStatus,
)
from app.simulation.incident import (
    create_incident_simulation,
    recovery_options,
)
from app.services.analytics import calculate_metrics


def create_digital_twin_replay():
    state = create_incident_simulation().snapshot()

    state.scenario_id = "digital-twin-replay"
    state.time_s = 1320
    state.recovery_enabled = False

    assignments = {
        "MV Delta": ("B1", 0),
        "MV Coral": ("B2", 0),
        "MV Meridian": ("B3", 480),
        "MV Eastern Star": ("B4", 1020),
    }

    for vessel in state.vessels:
        if vessel.name in assignments:
            berth_id, arrival = assignments[vessel.name]

            vessel.assigned_berth_id = berth_id
            vessel.arrival_time_s = arrival
            vessel.status = VesselStatus.UNLOADING

    for berth in state.berths:
        berth.status = ResourceStatus.OPERATING

    for crane in state.cranes:
        crane.status = (
            ResourceStatus.OUT_OF_SERVICE
            if crane.id == "C2"
            else ResourceStatus.OPERATING
        )

    coral = next(
        vessel for vessel in state.vessels
        if vessel.name == "MV Coral"
    )

    # Replay manifest: 3 planned cargo moves, 1 completed,
    # and 2 remaining when the crane is unavailable.
    cargo = [
        container for container in state.containers
        if container.vessel_id == coral.id
    ]

    if len(cargo) > 3:
        removed_ids = {container.id for container in cargo[3:]}

        state.containers = [
            container for container in state.containers
            if container.id not in removed_ids
        ]

    completed = next(
        container for container in state.containers
        if container.vessel_id == coral.id
        and container.cargo_type == "dry"
    )

    completed.location_type = "yard"
    completed.location_id = "Y-A"

    state.trains[0].id = "R-07"

    for disruption in state.disruptions:
        if disruption.resource_id == "C2":
            disruption.start_time_s = 720
            disruption.end_time_s = 1800
            disruption.status = "active"

    state.events = [
        SimulationEvent(
            id="EV-000001",
            time_s=480,
            event_type="berth_allocated",
            resource_id="V03",
            message="MV Meridian berthed at B3",
        ),
        SimulationEvent(
            id="EV-000002",
            time_s=600,
            event_type="capacity_warning",
            resource_id="Y-RL",
            message="Rail yard capacity threshold reached",
        ),
        SimulationEvent(
            id="EV-000003",
            time_s=720,
            event_type="disruption_started",
            resource_id="C2",
            message="Crane C2 stopped · berth B2 restricted",
        ),
    ]

    state.revision = 3

    state = TerminalState.model_validate(state.model_dump())

    return {
        "state": state,
        "metrics": calculate_metrics(state),
        "recovery_options": recovery_options(state),
    }
