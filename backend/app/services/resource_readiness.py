from app.models.domain import ResourceStatus, TransportMode
from app.simulation.dispatch import (
    ready_cargo,
    MIN_FUEL_RESERVE,
    TRIP_FUEL_PERCENT,
    ROAD_TRAVEL_S,
    TRUCK_RETURN_S,
    assign_road_trip,
)
from app.simulation.shift_flow import REFUEL_S

FUEL_REQUIRED = MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
FUEL_TARGET = 40
SHIFT_REQUIRED = ROAD_TRAVEL_S + TRUCK_RETURN_S


def driver_eligible(driver):
    return bool(
        driver
        and driver.qualified
        and driver.status == ResourceStatus.AVAILABLE
        and driver.shift_remaining_s >= SHIFT_REQUIRED
    )


def pending_disruption(state, resource_id):
    return any(
        d.resource_id == resource_id
        and d.status != "resolved"
        for d in state.disruptions
    )


def idle_truck(state, truck):
    return (
        truck.status == ResourceStatus.AVAILABLE
        and truck.task_due_s is None
        and truck.active_container_id is None
        and not pending_disruption(state, truck.id)
    )


def replacement_eligible(state, truck):
    driver = next(
        (d for d in state.drivers if d.id == truck.driver_id),
        None,
    )

    return (
        idle_truck(state, truck)
        and truck.fuel_percent >= FUEL_REQUIRED
        and driver_eligible(driver)
    )


def resource_view(state):
    drivers = {d.id: d for d in state.drivers}
    yards = {y.id: y for y in state.yards}

    road_queue = ready_cargo(state, TransportMode.ROAD)
    next_cargo = road_queue[0] if road_queue else None

    rows = []
    plans = {}

    serviceable_cranes = 0
    serviceable_trucks = 0
    eligible_drivers = 0
    safe_yards = 0
    fuel_warnings = 0

    for crane in state.cranes:
        serviceable = crane.status in (
            ResourceStatus.AVAILABLE,
            ResourceStatus.OPERATING,
            ResourceStatus.RESERVED,
        )

        serviceable_cranes += int(serviceable)

        rows.append({
            "id": crane.id,
            "kind": "cranes",
            "subtitle": "Quay crane",
            "assignment": f"Berth {crane.berth_id}",
            "value": f"{crane.moves_per_hour:g} moves/h",
            "percent": None,
            "readiness": str(crane.status).replace("_", " ").title(),
            "tone": "normal" if serviceable else "danger",
            "metadata": [
                ["Assigned berth", crane.berth_id],
                ["Move rate", f"{crane.moves_per_hour:g} moves/h"],
                ["Vibration", f"{crane.vibration_mm_s:g} mm/s"],
                [
                    "Temperature",
                    f"{crane.temperature_c:g}°C"
                    if crane.temperature_c is not None else "—"
                ],
            ],
        })

    for truck in state.trucks:
        driver = drivers.get(truck.driver_id)

        serviceable = (
            truck.status in (
                ResourceStatus.AVAILABLE,
                ResourceStatus.OPERATING,
                ResourceStatus.RESERVED,
            )
            and truck.fuel_percent >= FUEL_REQUIRED
        )

        serviceable_trucks += int(serviceable)
        fuel_warnings += int(truck.fuel_percent < FUEL_TARGET)

        readiness = str(truck.status).replace("_", " ").title()
        tone = "normal"

        if truck.status == ResourceStatus.OUT_OF_SERVICE:
            readiness = "Out of service"
            tone = "danger"

        elif truck.location == "refueling":
            readiness = "Refueling"
            tone = "warning"

        elif truck.fuel_percent < FUEL_REQUIRED:
            readiness = "Insufficient fuel"
            tone = "danger"

        elif truck.status == ResourceStatus.OPERATING:
            readiness = "Operating"
            tone = "warning" if truck.fuel_percent < FUEL_TARGET else "normal"

        elif truck.fuel_percent < FUEL_TARGET:
            readiness = "Fuel review"
            tone = "warning"

        elif truck.status == ResourceStatus.AVAILABLE:
            if not driver_eligible(driver):
                readiness = "Driver unavailable"
                tone = "warning"

        elif not serviceable:
            tone = "warning"

        origin = yards.get(truck.origin_yard_id)

        if truck.active_container_id:
            assignment = (
                f"{origin.name if origin else 'Terminal'} → Inland"
                f" · {truck.active_container_id}"
            )
        elif truck.location == "returning":
            assignment = "Returning to terminal"
        elif truck.location == "refueling":
            assignment = "Fuel service"
        else:
            assignment = f"Standby · {truck.location}"

        rows.append({
            "id": truck.id,
            "kind": "trucks",
            "subtitle": f"Prime mover · {truck.driver_id or 'Unassigned'}",
            "assignment": assignment,
            "value": f"{truck.fuel_percent:g}%",
            "percent": truck.fuel_percent,
            "readiness": readiness,
            "tone": tone,
            "metadata": [
                [
                    "Driver",
                    f"{driver.name} · {driver.id}"
                    if driver else "Unassigned"
                ],
                ["Location", truck.location.replace("_", " ").title()],
                ["Fuel required", f"{FUEL_REQUIRED}%"],
                ["Current fuel", f"{truck.fuel_percent:g}%"],
            ],
        })

        can_refuel = (
            state.scenario_id == "incident-demo"
            and idle_truck(state, truck)
            and truck.fuel_percent < FUEL_TARGET
        )

        alternatives = []

        for other in state.trucks:
            if other.id == truck.id:
                continue

            other_driver = drivers.get(other.driver_id)

            eligible = (
                replacement_eligible(state, other)
                and other.driver_id != truck.driver_id
            )

            if eligible:
                assessment = "Feasible"
            elif pending_disruption(state, other.id):
                assessment = "Disruption"
            elif other.active_container_id or other.task_due_s is not None:
                assessment = "Assigned / busy"
            elif other.fuel_percent < FUEL_REQUIRED:
                assessment = "Insufficient fuel"
            elif not driver_eligible(other_driver):
                assessment = "Driver unavailable"
            else:
                assessment = "Unavailable"

            alternatives.append({
                "id": other.id,
                "available_s": (
                    state.time_s if eligible
                    else other.task_due_s
                ),
                "fuel_percent": other.fuel_percent,
                "driver_eligible": driver_eligible(other_driver),
                "assessment": assessment,
                "feasible": eligible,
            })

        alternatives.sort(
            key=lambda row: (
                not row["feasible"],
                -row["fuel_percent"],
                row["id"],
            )
        )

        recommended = next(
            (row for row in alternatives if row["feasible"]),
            None,
        )

        plans[truck.id] = {
            "can_refuel": can_refuel,
            "cargo_id": next_cargo.id if next_cargo else None,
            "recommended_id": (
                recommended["id"]
                if recommended and next_cargo else None
            ),
            "refuel_end_s": state.time_s + REFUEL_S,
            "reason": (
                "Preventive fuel service available"
                if can_refuel
                else "Resource must be idle and below the fuel target"
            ),
            "alternatives": alternatives,
        }

    for driver in state.drivers:
        eligible = (
            driver.qualified
            and driver.shift_remaining_s >= SHIFT_REQUIRED
            and driver.status in (
                ResourceStatus.AVAILABLE,
                ResourceStatus.OPERATING,
            )
        )

        eligible_drivers += int(eligible)

        truck = next(
            (t for t in state.trucks if t.driver_id == driver.id),
            None,
        )

        rows.append({
            "id": driver.id,
            "kind": "drivers",
            "subtitle": driver.name,
            "assignment": truck.id if truck else "Unassigned",
            "value": f"{driver.shift_remaining_s // 60} min",
            "percent": None,
            "readiness": (
                str(driver.status).replace("_", " ").title()
                if eligible else "Shift / eligibility limit"
            ),
            "tone": "normal" if eligible else "warning",
            "metadata": [
                ["Driver", driver.name],
                ["Assigned truck", truck.id if truck else "—"],
                ["Qualified", "Yes" if driver.qualified else "No"],
                ["Shift remaining", f"{driver.shift_remaining_s // 60} min"],
            ],
        })

    for yard in state.yards:
        used = sum(
            c.size_teu for c in state.containers
            if c.location_type == "yard"
            and c.location_id == yard.id
        )

        percent = used / yard.capacity_teu * 100

        safe = (
            percent < 80
            and yard.status == ResourceStatus.AVAILABLE
        )

        safe_yards += int(safe)

        rows.append({
            "id": yard.id,
            "kind": "yards",
            "subtitle": yard.name,
            "assignment": f"{used} / {yard.capacity_teu} TEU",
            "value": f"{percent:.0f}%",
            "percent": percent,
            "readiness": (
                "Unavailable"
                if yard.status != ResourceStatus.AVAILABLE
                else "Available" if safe else "Capacity warning"
            ),
            "tone": "normal" if safe else "warning",
            "metadata": [
                ["Warehouse / yard", yard.name],
                ["Capacity", f"{yard.capacity_teu} TEU"],
                ["Occupied", f"{used} TEU"],
                ["Free capacity", f"{max(0, yard.capacity_teu - used)} TEU"],
            ],
        })

    return {
        "revision": state.revision,
        "time_s": state.time_s,
        "fuel_required": FUEL_REQUIRED,
        "fuel_target": FUEL_TARGET,
        "metrics": {
            "cranes": {
                "ready": serviceable_cranes,
                "total": len(state.cranes),
                "note": f"{len(state.cranes) - serviceable_cranes} unavailable",
            },
            "trucks": {
                "ready": serviceable_trucks,
                "total": len(state.trucks),
                "note": f"{fuel_warnings} fuel reviews",
            },
            "drivers": {
                "ready": eligible_drivers,
                "total": len(state.drivers),
                "note": f"{len(state.drivers) - eligible_drivers} eligibility limits",
            },
            "yards": {
                "ready": safe_yards,
                "total": len(state.yards),
                "note": f"{len(state.yards) - safe_yards} capacity / status warnings",
            },
        },
        "rows": rows,
        "plans": plans,
    }


def perform_intervention(engine, truck_id, replacement_id):
    state = engine.state

    truck = next(
        (t for t in state.trucks if t.id == truck_id),
        None,
    )

    if (
        truck is None
        or state.scenario_id != "incident-demo"
        or not idle_truck(state, truck)
        or truck.fuel_percent >= FUEL_TARGET
    ):
        raise ValueError("Selected truck is not eligible for preventive refueling")

    queue = ready_cargo(state, TransportMode.ROAD)

    if queue:
        replacement = next(
            (t for t in state.trucks if t.id == replacement_id),
            None,
        )

        if (
            replacement is None
            or replacement.id == truck.id
            or replacement.driver_id == truck.driver_id
            or not replacement_eligible(state, replacement)
        ):
            raise ValueError("No eligible replacement for the pending pickup")

        driver = next(
            d for d in state.drivers
            if d.id == replacement.driver_id
        )

        cargo = queue[0]

        assign_road_trip(
            state,
            replacement,
            driver,
            cargo,
            engine.emit,
        )

        engine.emit(
            "truck_replacement_approved",
            truck.id,
            f"{replacement.id} assigned to {cargo.id}; {truck.id} sent for refueling",
        )

    elif replacement_id:
        raise ValueError("Pickup queue changed; review the intervention again")

    truck.location = "refueling"
    truck.status = ResourceStatus.MAINTENANCE
    truck.task_started_s = state.time_s
    truck.task_due_s = state.time_s + REFUEL_S

    engine.emit(
        "truck_refueling",
        truck.id,
        f"{truck.id} entered approved preventive fuel service",
    )

    state.revision += 1

    return engine.snapshot()
