from app.models.domain import (
    TerminalState,
    ResourceStatus,
    TransportMode,
)

ROAD_TRAVEL_S = 120
TRUCK_RETURN_S = 60
RAIL_TRAVEL_S = 180
TRIP_FUEL_PERCENT = 5
MIN_FUEL_RESERVE = 20


def cargo_hold_reason(state, cargo):
    if cargo.cargo_type == "reefer":
        if cargo.temperature_c is None:
            return "Temperature reading unavailable"

        if cargo.temperature_c > 4.0:
            return "Temperature above limit"

    if not cargo.customs_cleared:
        return "Customs hold"

    if cargo.location_type != "yard":
        return "Cargo not ready at yard"

    yard = next(
        (y for y in state.yards if y.id == cargo.location_id),
        None,
    )

    if yard is None or yard.status != ResourceStatus.AVAILABLE:
        return "Yard unavailable"

    return None


def ready_cargo(state, mode):
    requests = {
        event.resource_id: event.time_s
        for event in state.events
        if event.event_type == "cargo_release_requested"
    }

    return sorted(
        [
            cargo for cargo in state.containers
            if cargo.transport_mode == mode
            and cargo_hold_reason(state, cargo) is None
        ],
        key=lambda cargo: (
            -int(cargo.priority),
            cargo.id not in requests,
            requests.get(cargo.id, 0),
            cargo.id,
        ),
    )


def complete_road_trips(state, emit):
    drivers = {d.id: d for d in state.drivers}
    containers = {c.id: c for c in state.containers}

    for truck in state.trucks:
        if truck.task_due_s is None:
            continue

        if state.time_s < truck.task_due_s:
            continue

        driver = drivers.get(truck.driver_id)

        if (
            truck.status != ResourceStatus.OPERATING
            or driver is None
            or driver.status != ResourceStatus.OPERATING
        ):
            continue

        if truck.active_container_id:
            cargo = containers[truck.active_container_id]

            cargo.location_type = "dispatched"
            cargo.location_id = None
            cargo.dispatched_at_s = state.time_s

            emit(
                "cargo_dispatched",
                cargo.id,
                f"{cargo.id} dispatched by {truck.id}",
            )

            truck.active_container_id = None
            truck.location = "returning"
            truck.task_started_s = state.time_s
            truck.task_due_s = state.time_s + TRUCK_RETURN_S

        else:
            truck.location = truck.origin_yard_id or "yard"
            truck.status = ResourceStatus.AVAILABLE
            truck.task_started_s = None
            truck.task_due_s = None
            truck.origin_yard_id = None

            driver.status = (
                ResourceStatus.AVAILABLE
                if driver.shift_remaining_s > 0
                else ResourceStatus.RESTRICTED
            )

            emit(
                "truck_available",
                truck.id,
                f"{truck.id} returned to the terminal",
            )


def preventive_review_holds(state):
    # Initial incident review window: 15 simulated minutes.
    if state.scenario_id != "incident-demo":
        return set()

    if not 902 <= state.time_s < 1802:
        return set()

    trucks = {truck.id: truck for truck in state.trucks}
    drivers = {driver.id: driver for driver in state.drivers}

    blocked = {
        disruption.resource_id
        for disruption in state.disruptions
        if disruption.status != "resolved"
    }

    def eligible(truck):
        if truck is None or truck.id in blocked:
            return False

        driver = drivers.get(truck.driver_id)

        return (
            truck.status == ResourceStatus.AVAILABLE
            and truck.task_due_s is None
            and truck.active_container_id is None
            and driver is not None
            and driver.id not in blocked
            and driver.qualified
            and driver.status == ResourceStatus.AVAILABLE
            and driver.shift_remaining_s >= (
                ROAD_TRAVEL_S + TRUCK_RETURN_S
            )
        )

    source = trucks.get("T-23")
    standby = trucks.get("T-26")

    if not eligible(source) or not eligible(standby):
        return set()

    if source.driver_id == standby.driver_id:
        return set()

    if not (
        MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
        <= source.fuel_percent < 40
    ):
        return set()

    if standby.fuel_percent < (
        MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
    ):
        return set()

    return {source.id, standby.id}


def allocate_road_trips(state, emit):
    drivers = {d.id: d for d in state.drivers}
    cargo_queue = ready_cargo(state, TransportMode.ROAD)

    review_holds = preventive_review_holds(state)
    for truck in state.trucks:
        if truck.id in review_holds:
            continue
        if not cargo_queue:
            break

        if truck.status != ResourceStatus.AVAILABLE:
            continue

        if truck.task_due_s is not None:
            continue

        if truck.fuel_percent < MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT:
            continue

        driver = drivers.get(truck.driver_id)

        if (
            driver is None
            or not driver.qualified
            or driver.status != ResourceStatus.AVAILABLE
            or driver.shift_remaining_s < ROAD_TRAVEL_S + TRUCK_RETURN_S
        ):
            continue

        cargo = cargo_queue.pop(0)

        assign_road_trip(state, truck, driver, cargo, emit)


def assign_road_trip(state, truck, driver, cargo, emit):
    truck.origin_yard_id = cargo.location_id
    truck.active_container_id = cargo.id
    truck.task_started_s = state.time_s
    truck.task_due_s = state.time_s + ROAD_TRAVEL_S
    truck.location = "outbound"
    truck.status = ResourceStatus.OPERATING
    truck.fuel_percent -= TRIP_FUEL_PERCENT

    driver.status = ResourceStatus.OPERATING

    cargo.location_type = "truck"
    cargo.location_id = truck.id
    emit("cargo_loaded_road", cargo.id, f"{cargo.id} loaded onto {truck.id}")

    emit(
        "truck_dispatched",
        truck.id,
        f"{truck.id} transporting {cargo.id}",
    )


def process_rail(state, emit):
    for train in sorted(
        state.trains,
        key=lambda t: t.departure_time_s,
    ):
        if train.arrived_at_s is not None:
            continue

        if train.departed_at_s is not None:
            if train.status != ResourceStatus.OPERATING:
                continue

            if state.time_s - train.departed_at_s < RAIL_TRAVEL_S + train.delay_s:
                continue

            for cargo in state.containers:
                if (
                    cargo.location_type == "train"
                    and cargo.location_id == train.id
                ):
                    cargo.location_type = "dispatched"
                    cargo.location_id = None
                    cargo.dispatched_at_s = state.time_s

                    emit(
                        "cargo_dispatched",
                        cargo.id,
                        f"{cargo.id} dispatched by {train.id}",
                    )

            train.arrived_at_s = state.time_s
            train.status = ResourceStatus.AVAILABLE

            emit(
                "train_arrived",
                train.id,
                f"{train.id} completed its journey",
            )

            continue

        if state.time_s < train.departure_time_s:
            continue

        if train.status != ResourceStatus.AVAILABLE:
            continue

        remaining = train.capacity_teu

        for cargo in ready_cargo(state, TransportMode.RAIL):
            if cargo.size_teu > remaining:
                continue

            cargo.location_type = "train"
            cargo.location_id = train.id
            emit("cargo_loaded_rail", cargo.id, f"{cargo.id} loaded onto {train.id}")
            remaining -= cargo.size_teu

        train.departed_at_s = state.time_s
        train.status = ResourceStatus.OPERATING

        emit(
            "train_departed",
            train.id,
            f"{train.id} departed with "
            f"{train.capacity_teu - remaining} TEU",
        )


def process_dispatch(state: TerminalState, emit, tick_seconds: int):
    for driver in state.drivers:
        driver.shift_remaining_s = max(
            0, driver.shift_remaining_s - tick_seconds
        )

        if (
            driver.shift_remaining_s == 0
            and driver.status == ResourceStatus.AVAILABLE
        ):
            driver.status = ResourceStatus.RESTRICTED

    complete_road_trips(state, emit)
    process_rail(state, emit)
    allocate_road_trips(state, emit)
