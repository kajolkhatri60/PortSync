from collections import defaultdict

from app.simulation.dispatch import (
    cargo_hold_reason,
    ready_cargo,
    ROAD_TRAVEL_S,
    TRUCK_RETURN_S,
    MIN_FUEL_RESERVE,
    TRIP_FUEL_PERCENT,
)
from app.models.domain import ResourceStatus, TransportMode


def build_cargo_worklist(state):
    now = state.time_s

    vessels = {v.id: v for v in state.vessels}
    yards = {y.id: y for y in state.yards}
    drivers = {d.id: d for d in state.drivers}

    event_map = defaultdict(list)
    release_requests = set()
    inspections = set()

    for event in state.events:
        event_map[event.resource_id].append(event)

        if event.event_type == "cargo_release_requested":
            release_requests.add(event.resource_id)

        if event.event_type == "reefer_inspection_requested":
            inspections.add(event.resource_id)

    pending_trains = sorted(
        [
            train for train in state.trains
            if train.departed_at_s is None
            and train.status == ResourceStatus.AVAILABLE
        ],
        key=lambda train: train.departure_time_s,
    )

    next_train = pending_trains[0] if pending_trains else None

    rail_candidates = ready_cargo(state, TransportMode.RAIL)

    rail_fit = set()
    forecast_teu = 0

    if next_train:
        remaining = next_train.capacity_teu

        for cargo in rail_candidates:
            if cargo.size_teu <= remaining:
                rail_fit.add(cargo.id)
                remaining -= cargo.size_teu
                forecast_teu += cargo.size_teu

    available_trucks = []

    for truck in state.trucks:
        driver = drivers.get(truck.driver_id)

        if (
            truck.status == ResourceStatus.AVAILABLE
            and truck.task_due_s is None
            and truck.fuel_percent >= (
                MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
            )
            and driver is not None
            and driver.qualified
            and driver.status == ResourceStatus.AVAILABLE
            and driver.shift_remaining_s >= (
                ROAD_TRAVEL_S + TRUCK_RETURN_S
            )
        ):
            available_trucks.append(truck)

    expected_returns = [
        truck.task_due_s
        for truck in state.trucks
        if truck.location == "returning"
        and truck.task_due_s is not None
        and truck.status == ResourceStatus.OPERATING
    ]

    ready_road = ready_cargo(state, TransportMode.ROAD)

    rows = []

    for cargo in state.containers:
        vessel = vessels.get(cargo.vessel_id)

        hold = cargo_hold_reason(state, cargo)

        eligible = (
            hold is None
            and cargo.id not in release_requests
        )

        cutoff = (
            next_train.departure_time_s
            if next_train
            and cargo.transport_mode == TransportMode.RAIL
            and cargo.location_type not in ("truck", "train", "dispatched")
            else None
        )

        if cargo.location_type == "dispatched":
            status = "Delivered"
            group = "released"

        elif cargo.location_type in ("truck", "train"):
            status = "In transit"
            group = "released"

        elif hold in ("reefer_alert", "temperature_missing"):
            status = "Reefer alert"
            group = "attention"

        elif hold == "customs_hold":
            status = "Customs hold"
            group = "attention"

        elif hold == "yard_hold":
            status = "Yard restricted"
            group = "attention"

        elif cargo.id in release_requests:
            status = "Release queued"
            group = "released"

        elif (
            cutoff is not None
            and cutoff - now <= 300
            and cargo.id not in rail_fit
        ):
            status = "Cut-off at risk"
            group = "attention"

        elif eligible:
            status = "Ready"
            group = "ready"

        else:
            status = "Awaiting unloading"
            group = "pending"

        if cargo.location_type == "yard":
            yard = yards.get(cargo.location_id)
            location = yard.name if yard else "Container yard"

        elif cargo.location_type == "vessel":
            location = (
                f"Berth {vessel.assigned_berth_id}"
                if vessel and vessel.assigned_berth_id
                else vessel.name if vessel else "On vessel"
            )

        elif cargo.location_type == "dispatched":
            location = "Inland destination"

        else:
            location = (
                cargo.location_id
                or cargo.location_type.title()
            )

        related_events = sorted(
            event_map.get(cargo.id, []),
            key=lambda event: event.time_s,
            reverse=True,
        )

        temperature_event = next(
            (
                event for event in related_events
                if event.event_type == "cargo_temperature_alert"
            ),
            None,
        )

        rows.append({
            "id": cargo.id,
            "vessel": vessel.name if vessel else "Unknown vessel",
            "cargo_type": str(cargo.cargo_type),
            "size_ft": cargo.size_teu * 20,
            "location": location,
            "location_type": cargo.location_type,
            "mode": str(cargo.transport_mode).title(),
            "cutoff_s": cutoff,
            "status": status,
            "group": group,
            "customs_cleared": cargo.customs_cleared,
            "temperature_c": cargo.temperature_c,
            "temperature_reading_s": (
                temperature_event.time_s
                if temperature_event else None
            ),
            "release_eligible": eligible,
            "inspection_requested": cargo.id in inspections,
            "assigned_transport": (
                cargo.location_id
                if cargo.location_type in ("truck", "train")
                else None
            ),
            "history": [
                {
                    "id": event.id,
                    "time_s": event.time_s,
                    "type": event.event_type,
                    "message": event.message,
                }
                for event in related_events[:15]
            ],
        })

    ordering = {
        "attention": 0,
        "ready": 1,
        "released": 2,
        "pending": 3,
    }

    rows.sort(
        key=lambda row: (
            ordering[row["group"]],
            row["status"] != "Reefer alert",
            row["id"],
        )
    )

    return {
        "time_s": now,
        "revision": state.revision,
        "rows": rows,
        "rail": {
            "id": next_train.id if next_train else None,
            "departure_s": (
                next_train.departure_time_s
                if next_train else None
            ),
            "forecast_teu": forecast_teu,
            "capacity_teu": (
                next_train.capacity_teu
                if next_train else 0
            ),
        },
        "road": {
            "available": len(available_trucks),
            "total": len(state.trucks),
            "ready_cargo": len(ready_road),
            "next_return_s": (
                min(expected_returns)
                if expected_returns else None
            ),
        },
    }
