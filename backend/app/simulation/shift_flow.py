from app.models.domain import (
    Vessel, VesselStatus, Container, CargoType,
    TransportMode, Priority, Train, Driver,
    ResourceStatus,
)

VESSEL_INTERVAL_S = 540
TRAIN_INTERVAL_S = 600
REFUEL_S = 180

VESSEL_NAMES = (
    "Mandovi",
    "Zuari",
    "Arabian Pearl",
    "Mormugao",
    "Coastal Link",
    "Sal Express",
)


def keep_shift_supplied(state, emit):
    if state.scenario_id != "incident-demo":
        return

    now = state.time_s

    future = [
        v for v in state.vessels
        if v.status == VesselStatus.APPROACHING
    ]

    next_eta = max(
        [now + 180]
        + [v.arrival_time_s for v in state.vessels]
    )

    while len(future) < 3:
        serial = 1 + sum(
            v.id.startswith("V-LIVE-")
            for v in state.vessels
        )

        vessel_id = f"V-LIVE-{serial:04d}"
        next_eta += VESSEL_INTERVAL_S

        vessel = Vessel(
            id=vessel_id,
            name=(
                f"MV {VESSEL_NAMES[(serial - 1) % len(VESSEL_NAMES)]}"
                f" {serial:02d}"
            ),
            arrival_time_s=next_eta,
            length_m=240 if serial % 4 == 0 else 180,
            draft_m=12 if serial % 4 == 0 else 9,
            status=VesselStatus.APPROACHING,
        )

        state.vessels.append(vessel)
        future.append(vessel)

        for i in range(8 + serial % 3):
            reefer = i == 0 and serial % 2 == 0

            state.containers.append(
                Container(
                    id=f"LIVE-{serial:04d}-{i:02d}",
                    vessel_id=vessel_id,
                    cargo_type=(
                        CargoType.REEFER
                        if reefer else CargoType.DRY
                    ),
                    priority=(
                        Priority.HIGH
                        if reefer else Priority.NORMAL
                    ),
                    transport_mode=(
                        TransportMode.RAIL
                        if i % 2 else TransportMode.ROAD
                    ),
                    temperature_c=3.5 if reefer else None,
                    customs_cleared=True,
                    location_type="vessel",
                    location_id=vessel_id,
                )
            )

        emit(
            "vessel_scheduled",
            vessel_id,
            f"{vessel.name} added to arrival schedule",
        )

    upcoming = [
        t for t in state.trains
        if t.departed_at_s is None
    ]

    while len(upcoming) < 2:
        serial = 1 + sum(
            t.id.startswith("R-LIVE-")
            for t in state.trains
        )

        departure = max(
            [now + 120]
            + [t.departure_time_s for t in state.trains]
        ) + TRAIN_INTERVAL_S

        train = Train(
            id=f"R-LIVE-{serial:04d}",
            departure_time_s=departure,
            capacity_teu=13,
        )

        state.trains.append(train)
        upcoming.append(train)

        emit(
            "train_scheduled",
            train.id,
            f"{train.id} scheduled for rail dispatch",
        )


def service_fleet(state, emit):
    if state.scenario_id != "incident-demo":
        return

    now = state.time_s

    disrupted = {
        d.resource_id
        for d in state.disruptions
        if d.status != "resolved"
    }

    for truck in state.trucks:
        if truck.id in disrupted:
            continue

        if truck.location == "refueling":
            if (
                truck.task_due_s is not None
                and now >= truck.task_due_s
            ):
                truck.fuel_percent = 100
                truck.location = "Truck staging area"
                truck.status = ResourceStatus.AVAILABLE
                truck.task_started_s = None
                truck.task_due_s = None

                emit(
                    "truck_refueled",
                    truck.id,
                    f"{truck.id} completed refueling",
                )

            continue

        if (
            truck.status == ResourceStatus.AVAILABLE
            and truck.task_due_s is None
            and truck.fuel_percent < 25
        ):
            truck.location = "refueling"
            truck.status = ResourceStatus.MAINTENANCE
            truck.task_started_s = now
            truck.task_due_s = now + REFUEL_S

            emit(
                "truck_refueling",
                truck.id,
                f"{truck.id} entered fuel service",
            )

            continue

        driver = next(
            (
                d for d in state.drivers
                if d.id == truck.driver_id
            ),
            None,
        )

        idle = (
            truck.status == ResourceStatus.AVAILABLE
            and truck.task_due_s is None
        )

        stranded = (
            truck.status == ResourceStatus.RESTRICTED
            and truck.task_due_s is not None
        )

        if not (idle or stranded):
            continue

        if (
            driver
            and driver.qualified
            and driver.shift_remaining_s >= 180
            and not stranded
        ):
            continue

        if driver:
            driver.status = ResourceStatus.RESTRICTED

        serial = 1 + sum(
            d.id.startswith("D-RELIEF-")
            for d in state.drivers
        )

        relief = Driver(
            id=f"D-RELIEF-{serial:04d}",
            name=f"Relief driver {serial:02d}",
            shift_remaining_s=7200,
            qualified=True,
        )

        state.drivers.append(relief)
        truck.driver_id = relief.id

        if stranded:
            truck.status = ResourceStatus.OPERATING
            relief.status = ResourceStatus.OPERATING
            truck.task_due_s = max(
                now + 30, truck.task_due_s
            )

        emit(
            "driver_reassigned",
            truck.id,
            f"{relief.name} assigned to {truck.id}",
        )
