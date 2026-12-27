from app.models.domain import ResourceStatus, TransportMode
from app.simulation.dispatch import (
    ready_cargo,
    cargo_hold_reason,
    MIN_FUEL_RESERVE,
    TRIP_FUEL_PERCENT,
    ROAD_TRAVEL_S,
    TRUCK_RETURN_S,
)


def build_worklist(state):
    vessels = {v.id: v for v in state.vessels}
    yards = {y.id: y for y in state.yards}
    drivers = {d.id: d for d in state.drivers}

    events = {}

    for event in state.events:
        events.setdefault(event.resource_id, []).append(event)

    rail = next(
        (
            t for t in sorted(
                state.trains,
                key=lambda t: t.departure_time_s,
            )
            if t.departed_at_s is None
            and t.arrived_at_s is None
            and t.status == ResourceStatus.AVAILABLE
        ),
        None,
    )

    rail_ready = ready_cargo(state, TransportMode.RAIL)
    rail_selected = set()
    rail_teu = 0

    if rail:
        for cargo in rail_ready:
            if rail_teu + cargo.size_teu <= rail.capacity_teu:
                rail_selected.add(cargo.id)
                rail_teu += cargo.size_teu

    road_ready = ready_cargo(state, TransportMode.ROAD)

    available_trucks = []

    for truck in state.trucks:
        driver = drivers.get(truck.driver_id)

        if (
            truck.status == ResourceStatus.AVAILABLE
            and truck.task_due_s is None
            and truck.fuel_percent >=
                MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
            and driver
            and driver.qualified
            and driver.status == ResourceStatus.AVAILABLE
            and driver.shift_remaining_s >=
                ROAD_TRAVEL_S + TRUCK_RETURN_S
        ):
            available_trucks.append(truck)

    returns = [
        t.task_due_s
        for t in state.trucks
        if t.location == "returning"
        and t.task_due_s is not None
        and t.task_due_s >= state.time_s
    ]

    rows = []

    for cargo in state.containers:
        vessel = vessels.get(cargo.vessel_id)

        history = sorted(
            events.get(cargo.id, []),
            key=lambda e: e.time_s,
            reverse=True,
        )

        requested = any(
            e.event_type == "cargo_release_requested"
            for e in history
        )

        inspection_requested = any(
            e.event_type == "reefer_inspection_requested"
            for e in history
        )

        hold = cargo_hold_reason(state, cargo)

        if cargo.location_type == "yard":
            yard = yards.get(cargo.location_id)
            location = yard.name if yard else cargo.location_id

        elif cargo.location_type == "vessel":
            location = (
                f"Berth {vessel.assigned_berth_id}"
                if vessel and vessel.assigned_berth_id
                else vessel.name if vessel else "On vessel"
            )

        elif cargo.location_type == "truck":
            location = cargo.location_id or "Road transit"

        elif cargo.location_type == "train":
            location = cargo.location_id or "Rail transit"

        elif cargo.location_type == "dispatched":
            location = "Inland destination"

        else:
            location = cargo.location_id or cargo.location_type

        status = "Awaiting unload"
        group = "pending"

        if cargo.location_type == "dispatched":
            status = "Delivered"
            group = "released"

        elif cargo.location_type in ("truck", "train"):
            status = "In transit"
            group = "released"

        elif hold in (
            "Temperature above limit",
            "Temperature reading unavailable",
        ):
            status = "Reefer alert"
            group = "attention"

        elif hold == "Customs hold":
            status = "Customs hold"
            group = "attention"

        elif hold == "Yard unavailable":
            status = "Yard restricted"
            group = "attention"

        elif requested and hold is None:
            status = "Release queued"
            group = "released"

        elif (
            cargo.transport_mode == TransportMode.RAIL
            and rail
            and cargo.id not in rail_selected
            and rail.departure_time_s <= state.time_s + 300
        ):
            status = "Cut-off at risk"
            group = "attention"

        elif hold is None:
            status = "Ready"
            group = "ready"

        rows.append({
            "id": cargo.id,
            "vessel_name": vessel.name if vessel else "Unknown vessel",
            "cargo_type": str(cargo.cargo_type),
            "size_teu": cargo.size_teu,
            "location": location,
            "mode": str(cargo.transport_mode),
            "cutoff_s": (
                rail.departure_time_s
                if rail
                and cargo.transport_mode == TransportMode.RAIL
                and group != "released"
                else None
            ),
            "status": status,
            "group": group,
            "hold": hold if group == "attention" else None,
            "customs_cleared": cargo.customs_cleared,
            "temperature_c": cargo.temperature_c,
            "inspection_requested": inspection_requested,
            "release_eligible": hold is None and not requested,
            "assigned_transport": (
                cargo.location_id
                if cargo.location_type in ("truck", "train")
                else None
            ),
            "history": [
                {
                    "id": e.id,
                    "time_s": e.time_s,
                    "message": e.message,
                    "event_type": e.event_type,
                }
                for e in history
            ],
        })

    priority = {
        "attention": 0,
        "ready": 1,
        "pending": 2,
        "released": 3,
    }

    rows.sort(
        key=lambda row: (
            priority[row["group"]],
            row["status"] != "Reefer alert",
            row["id"],
        )
    )

    return {
        "revision": state.revision,
        "time_s": state.time_s,
        "rows": rows,
        "rail": {
            "id": rail.id if rail else None,
            "departure_s": rail.departure_time_s if rail else None,
            "forecast_teu": rail_teu,
            "capacity_teu": rail.capacity_teu if rail else 0,
        },
        "road": {
            "available_trucks": len(available_trucks),
            "total_trucks": len(state.trucks),
            "ready_cargo": len(road_ready),
            "next_return_s": min(returns) if returns else None,
        },
    }
